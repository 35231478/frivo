/**
 * O fim do desconto do cupom (cron diário). O desconto vale nas faturas que vencem antes de `descontoAte`; 7 dias antes
 * dessa data, o Frivo avisa os administradores (e-mail e a faixa do topo) e devolve a assinatura do Asaas ao preço cheio.
 * As faturas já geradas que vencem a partir de `descontoAte` passam ao preço cheio; a última com desconto fica como está.
 *
 * Duas execuções ao mesmo tempo não avisam duas vezes nem atualizam duas vezes: cada passo é marcado antes (descontoAvisadoEm,
 * descontoEncerradoEm). Se o Asaas recusar, a marca volta e a próxima execução tenta de novo.
 */
import { prisma } from "@/lib/prisma";
import { baseUrl } from "@/lib/email";
import { escaparHtml } from "@/lib/email-templates";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { gatewayAsaas } from "@/lib/assinatura/asaas";
import { BILLING_TYPE, dataBR, reais, type FormaPagamento } from "@/lib/assinatura/regras";
import { somarDias } from "@/lib/assinatura/cupons";
import { registrarEvento } from "@/lib/assinatura/cupons-servidor";
import { soCorreioForaDoAr } from "@/lib/email-provedor";
import { enviarEmailDoFrivo, type EnviarEmail } from "@/lib/assinatura/avisos-teste";

/** Quantos dias antes da 1ª fatura com o preço cheio saem o aviso e a volta ao preço cheio. */
export const AVISO_FIM_DO_DESCONTO_DIAS = 7;

export function emailDoFimDoDesconto(empresa: string, codigo: string, ultimoDia: string, primeiraCheia: string, valorCheio: number, link: string) {
  const assunto = `Frivo: o desconto do cupom ${codigo} termina em ${dataBR(ultimoDia)}`;
  const html = [
    `<p>O desconto do cupom ${escaparHtml(codigo)} da ${escaparHtml(empresa)} no Frivo vale até ${dataBR(ultimoDia)}.</p>`,
    `<p>A fatura que vence em ${dataBR(primeiraCheia)} vem com o valor cheio do plano: ${reais(valorCheio)} por mês.</p>`,
    link ? `<p><a href="${escaparHtml(link)}">Abrir Plano e faturamento</a></p>` : "",
  ].join("");
  return { assunto, html };
}

export async function avisarFimDoDesconto(agora: Date = new Date(), enviar: EnviarEmail = enviarEmailDoFrivo) {
  const gw = gatewayAsaas();
  if (!gw) return { descontosAvisados: 0, descontosEncerrados: 0, falhasDesconto: 0 };
  const limite = hojeDiaCivil(agora, AVISO_FIM_DO_DESCONTO_DIAS);
  const lista = await prisma.assinaturaFrivo.findMany({
    where: {
      descontoAte: { not: null, lte: limite },
      // O aviso que não saiu (correio fora do ar) é mandado mesmo depois da volta ao preço cheio, até a 1ª fatura
      OR: [{ descontoEncerradoEm: null }, { descontoAvisadoEm: null, descontoAte: { gt: hojeDiaCivil(agora) } }],
      asaasAssinaturaId: { not: null }, situacao: { not: "ISENTA" },
    },
    include: { empresa: { select: { nome: true, nomeFantasia: true } }, plano: { select: { nome: true } }, cupom: { select: { codigo: true } } },
  });
  const link = baseUrl() ? `${baseUrl()}/configuracoes/assinatura` : "";
  let avisados = 0, encerrados = 0, falhas = 0;
  for (const a of lista) {
    const primeiraCheia = chaveDiaCivil(a.descontoAte!);
    const valorCheio = a.valorCheioCentavos ?? a.valorCentavos ?? 0;
    const codigo = a.cupom?.codigo ?? "do Frivo";

    // 1) O aviso, uma vez
    const marcouAviso = await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, descontoAvisadoEm: null }, data: { descontoAvisadoEm: agora } });
    if (marcouAviso.count) {
      const admins = await prisma.usuario.findMany({ where: { empresaId: a.empresaId, ativo: true, role: "ADMIN" }, select: { email: true } });
      const { assunto, html } = emailDoFimDoDesconto(a.empresa.nomeFantasia || a.empresa.nome, codigo, somarDias(primeiraCheia, -1), primeiraCheia, valorCheio, link);
      const envios = [];
      for (const { email } of admins) envios.push(await enviar(a.empresaId, email, assunto, html));
      // O correio fora do ar: a marca volta, e a rotina do dia seguinte avisa
      // sem-empresa: rotina do Frivo; a assinatura é a que acabou de ser marcada acima
      if (soCorreioForaDoAr(envios)) await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, descontoAvisadoEm: agora }, data: { descontoAvisadoEm: null } });
      else avisados++;
    }

    // 2) A volta ao preço cheio no Asaas
    const marcou = await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, descontoEncerradoEm: null }, data: { descontoEncerradoEm: agora } });
    if (!marcou.count) continue;
    try {
      if (a.valorCentavos !== valorCheio && valorCheio > 0) {
        const forma = (a.formaPagamento as FormaPagamento | null) ?? "PIX";
        const pendentes = await prisma.cobrancaFrivo.findMany({
          where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] }, vencimento: { gte: a.descontoAte! } },
          select: { id: true, asaasCobrancaId: true, vencimento: true, forma: true },
        });
        await gw.encerrarDesconto(
          a.asaasAssinaturaId!,
          { valorCentavos: valorCheio, billingType: BILLING_TYPE[forma], descricao: `Frivo - plano ${a.plano?.nome ?? ""}`.trim() },
          pendentes.map((c) => ({ id: c.asaasCobrancaId, vencimento: chaveDiaCivil(c.vencimento), billingType: BILLING_TYPE[(c.forma as FormaPagamento | null) ?? forma] })),
        );
        if (pendentes.length) await prisma.cobrancaFrivo.updateMany({ where: { id: { in: pendentes.map((c) => c.id) } }, data: { valorCentavos: valorCheio } });
        await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { valorCentavos: valorCheio } });
      }
      await registrarEvento(prisma, a.empresaId, "DESCONTO_FIM", `Desconto do cupom ${codigo} encerrado: ${reais(valorCheio)} por mês a partir da fatura de ${dataBR(primeiraCheia)}.`);
      encerrados++;
    } catch (e) {
      falhas++;
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { descontoEncerradoEm: null } }).catch(() => undefined);
      console.error("[assinatura] fim do desconto falhou", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { descontosAvisados: avisados, descontosEncerrados: encerrados, falhasDesconto: falhas };
}

/** A faixa do topo nos 7 dias antes da 1ª fatura com o preço cheio (null = sem faixa). */
export function textoDoFimDoDesconto(fim: { data: string; valorCentavos: number | null } | null, agora: Date = new Date()): string | null {
  if (!fim || fim.valorCentavos === null) return null;
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const limite = chaveDiaCivil(hojeDiaCivil(agora, AVISO_FIM_DO_DESCONTO_DIAS));
  if (fim.data <= hoje || fim.data > limite) return null;
  return `O desconto do cupom termina: a fatura de ${dataBR(fim.data)} vem com o valor cheio, ${reais(fim.valorCentavos)}.`;
}
