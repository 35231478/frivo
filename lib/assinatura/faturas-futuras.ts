/**
 * A fatura gerada com antecedência sai com o preço da data dela. O Asaas gera a fatura até 40 dias antes do vencimento,
 * com o valor que a assinatura tem no dia. Quando o desconto do cupom termina ou um reajuste já avisado começa entre a
 * geração e o vencimento, ela nasceria com o preço de antes, e a empresa veria (e poderia pagar) o valor errado até 7 dias
 * antes da mudança. O cron diário acerta só essas faturas; o valor da assinatura no Asaas continua mudando 7 dias antes
 * (fim-do-desconto e reajuste-servidor), para a fatura anterior não sair com o preço novo. Fatura paga nunca muda.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { gatewayAsaas } from "@/lib/assinatura/asaas";
import { BILLING_TYPE, type FormaPagamento } from "@/lib/assinatura/regras";
import { termosDaAssinatura } from "@/lib/assinatura/cupons-servidor";
import { valorCheioEm, valorEm } from "@/lib/assinatura/valor-da-fatura";

type Assinatura = NonNullable<Awaited<ReturnType<typeof prisma.assinaturaFrivo.findUnique>>>;

/** Acerta as faturas a vencer desta assinatura com vencimento a partir de `desde`. Devolve quantas mudaram. */
export async function acertarFaturasAPartirDe(a: Assinatura, desde: Date): Promise<number> {
  const gw = gatewayAsaas();
  if (!gw || !a.asaasAssinaturaId) return 0;
  const faturas = await prisma.cobrancaFrivo.findMany({ where: { assinaturaId: a.id, situacao: "PENDENTE", vencimento: { gte: desde } } });
  if (!faturas.length) return 0;
  const termos = await termosDaAssinatura(prisma, a);
  let acertadas = 0;
  for (const c of faturas) {
    const vencimento = chaveDiaCivil(c.vencimento), valorCentavos = valorEm(a, termos, vencimento), valorCheioCentavos = valorCheioEm(a, vencimento);
    if (valorCentavos <= 0 || c.valorCentavos === valorCentavos) continue;
    await gw.mudarValorDaCobranca(c.asaasCobrancaId, { valorCentavos, vencimento, billingType: BILLING_TYPE[(c.forma ?? a.formaPagamento ?? "PIX") as FormaPagamento] });
    // Paga enquanto isso: o aviso do pagamento manda, e a fatura fica como foi paga
    acertadas += (await prisma.cobrancaFrivo.updateMany({ where: { id: c.id, situacao: "PENDENTE" }, data: { valorCentavos, valorCheioCentavos } })).count;
  }
  return acertadas;
}

/** O cron diário, no fim da rotina dos reajustes (./reajuste-servidor), depois dos avisos. */
export async function acertarFaturasFuturas(agora: Date = new Date()) {
  const hoje = hojeDiaCivil(agora);
  const lista = await prisma.assinaturaFrivo.findMany({ where: {
    asaasAssinaturaId: { not: null }, situacao: { notIn: ["ISENTA", "CANCELADA"] },
    OR: [{ descontoAte: { gt: hoje }, descontoEncerradoEm: null }, { reajusteEm: { gt: hoje }, reajusteAvisadoEm: { not: null }, reajusteAplicadoEm: null }],
  } });
  let faturasAcertadas = 0, falhasFaturas = 0;
  for (const linha of lista) {
    // O reajuste só entra na fatura depois do aviso à empresa
    const a = linha.reajusteAvisadoEm ? linha : { ...linha, reajusteEm: null, reajusteCentavos: null };
    const datas = [a.descontoEncerradoEm ? null : a.descontoAte, a.reajusteAplicadoEm ? null : a.reajusteEm].filter((d): d is Date => !!d && d > hoje);
    if (!datas.length) continue;
    try { faturasAcertadas += await acertarFaturasAPartirDe(a, new Date(Math.min(...datas.map(Number)))); }
    catch (e) {
      falhasFaturas++;
      console.error("[assinatura] acerto da fatura futura falhou", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { faturasAcertadas, falhasFaturas };
}
