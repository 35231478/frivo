/**
 * Reajuste do preço de uma assinatura (servidor). As regras puras estão em ./reajuste.
 *
 * O dono agenda o valor novo e a data da 1ª fatura com ele (hoje + 30 em diante, depois do preço garantido e do desconto).
 * O cron diário manda o aviso por e-mail 30 dias antes e muda o valor no Asaas 7 dias antes, só nas faturas que vencem a
 * partir da data. Cada passo é marcado antes (reajusteAvisadoEm, reajusteAplicadoEm): dois crons ao mesmo tempo não avisam
 * nem mudam duas vezes. A fatura já gerada para a data muda no dia do aviso (./faturas-futuras). Se o Asaas recusar, a marca
 * volta e a próxima execução tenta de novo. Nada apaga dado.
 */
import { prisma } from "@/lib/prisma";
import { baseUrl } from "@/lib/email";
import { chaveDiaCivil, diaCivilDeChave, hojeDiaCivil } from "@/lib/fuso";
import { ErroAssinatura } from "@/lib/assinatura/erro";
import { ErroAsaas, gatewayAsaas } from "@/lib/assinatura/asaas";
import { BILLING_TYPE, centavosDoTexto, dataBR, reais, type FormaPagamento } from "@/lib/assinatura/regras";
import { VALOR_MINIMO_FATURA_CENTAVOS, temDescontoNaFatura, valorComDesconto } from "@/lib/assinatura/cupons";
import { registrarEvento, termosDaAssinatura } from "@/lib/assinatura/cupons-servidor";
import { soCorreioForaDoAr } from "@/lib/email-provedor";
import { enviarEmailDoFrivo, type EnviarEmail } from "@/lib/assinatura/avisos-teste";
import { escaparHtml } from "@/lib/email-templates";
import { acertarFaturasAPartirDe, acertarFaturasFuturas } from "@/lib/assinatura/faturas-futuras";
import { APLICA_REAJUSTE_DIAS, AVISO_REAJUSTE_DIAS, motivoDaDataDoReajuste } from "@/lib/assinatura/reajuste";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const link = () => (baseUrl() ? `${baseUrl()}/configuracoes/assinatura` : "");

export function emailDoReajuste(empresa: string, valorAtual: number, valorNovo: number, data: string, link: string) {
  const assunto = `Frivo: novo valor da assinatura a partir de ${dataBR(data)}`;
  const html = [
    `<p>O valor da assinatura do Frivo da ${escaparHtml(empresa)} passa de ${reais(valorAtual)} para ${reais(valorNovo)} por mês.</p>`,
    `<p>Vale nas faturas que vencem a partir de ${dataBR(data)}. As faturas anteriores não mudam.</p>`,
    link ? `<p><a href="${escaparHtml(link)}">Abrir Plano e faturamento</a></p>` : "",
  ].join("");
  return { assunto, html };
}

export function emailDoReajusteCancelado(empresa: string, valorAtual: number, data: string, link: string) {
  const assunto = `Frivo: reajuste de ${dataBR(data)} cancelado`;
  const html = [
    `<p>O reajuste da assinatura do Frivo da ${escaparHtml(empresa)} marcado para ${dataBR(data)} foi cancelado.</p>`,
    `<p>O valor continua ${reais(valorAtual)} por mês.</p>`,
    link ? `<p><a href="${escaparHtml(link)}">Abrir Plano e faturamento</a></p>` : "",
  ].join("");
  return { assunto, html };
}

async function paraOsAdministradores(empresaId: string, enviar: EnviarEmail, assunto: string, html: string) {
  const admins = await prisma.usuario.findMany({ where: { empresaId, ativo: true, role: "ADMIN" }, select: { email: true } });
  const envios = [];
  for (const { email } of admins) envios.push(await enviar(empresaId, email, assunto, html));
  return envios;
}

type Assinatura = NonNullable<Awaited<ReturnType<typeof prisma.assinaturaFrivo.findUnique>>>;

/** O que o Asaas passa a cobrar: o valor novo, com o desconto do cupom quando ele ainda vale (desconto sem prazo). */
async function valorCobrado(a: Assinatura, novo: number, data: string) {
  const termos = await termosDaAssinatura(prisma, a);
  const vale = !!termos && (!termos.planoId || termos.planoId === a.planoId) && temDescontoNaFatura(termos)
    && !a.descontoEncerradoEm && (!a.descontoAte || chaveDiaCivil(a.descontoAte) > data);
  return vale ? valorComDesconto(novo, termos!) : novo;
}

/** Manda o aviso do reajuste uma vez (marca antes de mandar). */
async function avisar(a: Assinatura & { empresa: { nome: string; nomeFantasia: string | null } }, agora: Date, enviar: EnviarEmail) {
  const marcou = await prisma.assinaturaFrivo.updateMany({
    where: { id: a.id, reajusteAvisadoEm: null, reajusteAplicadoEm: null, reajusteEm: a.reajusteEm, reajusteCentavos: a.reajusteCentavos },
    data: { reajusteAvisadoEm: agora },
  });
  if (!marcou.count) return false;
  const data = chaveDiaCivil(a.reajusteEm!);
  const { assunto, html } = emailDoReajuste(a.empresa.nomeFantasia || a.empresa.nome, a.valorCentavos ?? 0, await valorCobrado(a, a.reajusteCentavos!, data), data, link());
  // O correio fora do ar: a marca volta, e a rotina do dia seguinte avisa
  if (soCorreioForaDoAr(await paraOsAdministradores(a.empresaId, enviar, assunto, html))) {
    await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, reajusteAvisadoEm: agora, reajusteAplicadoEm: null }, data: { reajusteAvisadoEm: null } });
    return false;
  }
  return true;
}

/** O dono agenda o reajuste: valor novo (preço cheio) e a data da 1ª fatura com ele. */
export async function agendarReajuste(
  empresaId: string, corpo: { valor?: unknown; data?: unknown }, agora: Date = new Date(), autorNome: string | null = null,
  enviar: EnviarEmail = enviarEmailDoFrivo,
) {
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, include: { empresa: { select: { nome: true, nomeFantasia: true } } } });
  if (!a || a.situacao === "ISENTA") throw new ErroAssinatura(a ? "A empresa é isenta: não há preço a reajustar." : "A empresa ainda não tem assinatura.", 409);
  if (!a.asaasAssinaturaId || !a.formaPagamento) throw new ErroAssinatura("A empresa ainda não assinou: o valor sai do plano na hora de assinar.", 409);
  if (a.reajusteEm && !a.reajusteAplicadoEm) throw new ErroAssinatura(`Já há um reajuste marcado para ${dataBR(chaveDiaCivil(a.reajusteEm))}. Cancele antes.`, 409);
  const termos = await termosDaAssinatura(prisma, a);
  if (termos?.tipoDesconto === "PRECO_GARANTIDO" && !a.precoGarantidoAte) throw new ErroAssinatura(`O cupom ${termos.codigo} garante o preço sem prazo.`, 409);

  const valor = centavosDoTexto(corpo.valor);
  if (valor === null || Number.isNaN(valor) || valor < VALOR_MINIMO_FATURA_CENTAVOS) throw new ErroAssinatura(`Informe o valor novo, a partir de ${reais(VALOR_MINIMO_FATURA_CENTAVOS)}.`, 400);
  const atual = a.valorCheioCentavos ?? a.valorCentavos;
  if (valor === atual) throw new ErroAssinatura(`O valor já é ${reais(valor)}.`, 409);
  const data = typeof corpo.data === "string" && ISO.test(corpo.data) && diaCivilDeChave(corpo.data) ? corpo.data : null;
  if (!data) throw new ErroAssinatura("Informe a data da 1ª fatura com o valor novo.", 400);
  const hoje = chaveDiaCivil(hojeDiaCivil(agora));
  const descontoAte = a.descontoAte && !a.descontoEncerradoEm ? chaveDiaCivil(a.descontoAte) : null;
  const motivo = motivoDaDataDoReajuste(data, hoje, a.precoGarantidoAte ? chaveDiaCivil(a.precoGarantidoAte) : null, descontoAte);
  if (motivo) throw new ErroAssinatura(motivo, 409);

  const marcado = await prisma.assinaturaFrivo.update({
    where: { id: a.id },
    data: { reajusteCentavos: valor, reajusteEm: diaCivilDeChave(data), reajusteAvisadoEm: null, reajusteAplicadoEm: null },
    include: { empresa: { select: { nome: true, nomeFantasia: true } } },
  });
  await registrarEvento(prisma, empresaId, "REAJUSTE", `Reajuste marcado: ${reais(valor)} por mês nas faturas a partir de ${dataBR(data)} (era ${reais(atual)}).`, autorNome);
  // Na data mínima o aviso já está no prazo: sai agora
  if (data <= chaveDiaCivil(hojeDiaCivil(agora, AVISO_REAJUSTE_DIAS))) await avisar(marcado, agora, enviar);
}

/** O dono cancela o reajuste marcado (antes de o valor mudar no Asaas). Avisado, o cliente recebe o cancelamento. */
export async function cancelarReajuste(empresaId: string, autorNome: string | null = null, enviar: EnviarEmail = enviarEmailDoFrivo) {
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, include: { empresa: { select: { nome: true, nomeFantasia: true } } } });
  if (!a?.reajusteEm || a.reajusteAplicadoEm) throw new ErroAssinatura("Não há reajuste marcado.", 409);
  const tirou = await prisma.assinaturaFrivo.updateMany({
    where: { id: a.id, reajusteAplicadoEm: null, reajusteEm: a.reajusteEm },
    data: { reajusteCentavos: null, reajusteEm: null, reajusteAvisadoEm: null },
  });
  if (!tirou.count) throw new ErroAssinatura("O valor novo já foi para o Asaas: marque outro reajuste para voltar.", 409);
  // A fatura já gerada com o valor novo volta ao de antes; se o Asaas recusar, o reajuste fica marcado e o dono tenta de novo
  try { await acertarFaturasAPartirDe({ ...a, reajusteCentavos: null, reajusteEm: null, reajusteAvisadoEm: null }, a.reajusteEm); }
  catch (e) {
    await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, reajusteEm: null }, data: { reajusteCentavos: a.reajusteCentavos, reajusteEm: a.reajusteEm, reajusteAvisadoEm: a.reajusteAvisadoEm } });
    throw e instanceof ErroAsaas ? new ErroAssinatura(e.message, e.status) : e;
  }
  const data = chaveDiaCivil(a.reajusteEm);
  await registrarEvento(prisma, empresaId, "REAJUSTE", `Reajuste de ${dataBR(data)} cancelado: o valor continua ${reais(a.valorCentavos)}.`, autorNome);
  if (a.reajusteAvisadoEm) {
    const { assunto, html } = emailDoReajusteCancelado(a.empresa.nomeFantasia || a.empresa.nome, a.valorCentavos ?? 0, data, link());
    await paraOsAdministradores(empresaId, enviar, assunto, html);
  }
}

/**
 * O cron diário: avisa 30 dias antes e muda o valor no Asaas 7 dias antes. No fim, depois dos avisos, a fatura já gerada para
 * depois de uma mudança (reajuste avisado ou fim do desconto do cupom) passa ao preço da data dela.
 */
export async function reajustesDoDia(agora: Date = new Date(), enviar: EnviarEmail = enviarEmailDoFrivo) {
  const gw = gatewayAsaas();
  if (!gw) return { reajustesAvisados: 0, reajustesAplicados: 0, falhasReajuste: 0, faturasAcertadas: 0, falhasFaturas: 0 };
  const base = { reajusteEm: { not: null }, reajusteCentavos: { not: null }, reajusteAplicadoEm: null, asaasAssinaturaId: { not: null }, situacao: { not: "ISENTA" } };
  const include = { empresa: { select: { nome: true, nomeFantasia: true } }, plano: { select: { nome: true } } } as const;

  let avisados = 0, aplicados = 0, falhas = 0;
  const paraAvisar = await prisma.assinaturaFrivo.findMany({ where: { ...base, reajusteAvisadoEm: null, reajusteEm: { lte: hojeDiaCivil(agora, AVISO_REAJUSTE_DIAS) } }, include });
  for (const a of paraAvisar) if (await avisar(a, agora, enviar)) avisados++;

  const paraAplicar = await prisma.assinaturaFrivo.findMany({ where: { ...base, reajusteEm: { lte: hojeDiaCivil(agora, APLICA_REAJUSTE_DIAS) } }, include });
  for (const a of paraAplicar) {
    const marcou = await prisma.assinaturaFrivo.updateMany({ where: { id: a.id, reajusteAplicadoEm: null, reajusteEm: a.reajusteEm }, data: { reajusteAplicadoEm: agora } });
    if (!marcou.count) continue;
    const data = chaveDiaCivil(a.reajusteEm!);
    const novo = a.reajusteCentavos!;
    try {
      const cobrado = await valorCobrado(a, novo, data);
      const forma = (a.formaPagamento as FormaPagamento | null) ?? "PIX";
      const pendentes = await prisma.cobrancaFrivo.findMany({
        where: { assinaturaId: a.id, situacao: { in: ["PENDENTE", "VENCIDA"] }, vencimento: { gte: a.reajusteEm! } },
        select: { id: true, asaasCobrancaId: true, vencimento: true, forma: true },
      });
      // A mesma troca de valor do fim do desconto: a assinatura e só as faturas que vencem a partir da data
      await gw.encerrarDesconto(
        a.asaasAssinaturaId!,
        { valorCentavos: cobrado, billingType: BILLING_TYPE[forma], descricao: `Frivo - plano ${a.plano?.nome ?? ""}`.trim() },
        pendentes.map((c) => ({ id: c.asaasCobrancaId, vencimento: chaveDiaCivil(c.vencimento), billingType: BILLING_TYPE[(c.forma as FormaPagamento | null) ?? forma] })),
      );
      if (pendentes.length) await prisma.cobrancaFrivo.updateMany({ where: { id: { in: pendentes.map((c) => c.id) } }, data: { valorCentavos: cobrado, valorCheioCentavos: novo } });
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { valorCentavos: cobrado, valorCheioCentavos: novo } });
      await registrarEvento(prisma, a.empresaId, "REAJUSTE", `Reajuste aplicado: ${reais(cobrado)} por mês a partir da fatura de ${dataBR(data)}.`);
      aplicados++;
    } catch (e) {
      falhas++;
      await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { reajusteAplicadoEm: null } }).catch(() => undefined);
      console.error("[assinatura] reajuste falhou", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { reajustesAvisados: avisados, reajustesAplicados: aplicados, falhasReajuste: falhas, ...(await acertarFaturasFuturas(agora)) };
}
