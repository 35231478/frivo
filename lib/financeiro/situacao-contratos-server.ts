/**
 * A Situação dos contratos no servidor (regras em situacao-contratos.ts): as contas a receber da empresa com
 * vencimento no período (as mesmas parcelas da Relação), o contrato de cada uma e os contratos citados. Sem período
 * na URL, o ano de hoje. Permissão do Contas a receber.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chaveDiaCivil } from "@/lib/fuso";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";
import { parcelasPorData } from "@/lib/financeiro/relacao-contas-server";
import { montarSituacaoContratos, situacaoContratoDaUrl, type CobrancaContrato } from "@/lib/financeiro/situacao-contratos";

/** Sem nada na URL, o ano de hoje (como a Margem) */
export function periodoDoAno(sp: Record<string, string | undefined>, agora: Date) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => nomeExibido(c);

export async function situacaoContratosDaEmpresa(empresaId: string, sp: Record<string, string | undefined>, agora = new Date()) {
  const periodo = periodoDoAno(sp, agora);
  const parcelas = await parcelasPorData(empresaId, { dias: periodo.dias, filtro: "vencimento", lados: ["receber"] });
  // O contrato de cada conta: o dela, o da fatura dela; a parcela, o do lançamento (que guarda a origem)
  const origens = parcelas.length ? await prisma.contaReceber.findMany({
    where: { empresaId, id: { in: parcelas.map((p) => p.id) } },
    select: {
      id: true, status: true, valor: true, valorRecebido: true, contratoId: true, medicao: { select: { contratoId: true } },
      lancamento: { select: { contratoId: true, medicao: { select: { contratoId: true } } } },
    },
  }) : [];
  const daConta = new Map(origens.map((c) => [c.id, {
    contratoId: c.contratoId ?? c.medicao?.contratoId ?? c.lancamento?.contratoId ?? c.lancamento?.medicao?.contratoId ?? null,
    prevista: c.status === "PREVISTO",
    // Caçada FC3-6: o saldo que foi para a renegociação (a conta nova não aponta para o contrato)
    renegociado: c.status === "RENEGOCIADO" ? Math.max(0, Math.round((Number(c.valor) - Number(c.valorRecebido)) * 100)) : 0,
  }]));
  const cobrancas: CobrancaContrato[] = parcelas.flatMap((parcela) => {
    const o = daConta.get(parcela.id);
    return o?.contratoId ? [{ parcela, contratoId: o.contratoId, prevista: o.prevista, renegociado: o.renegociado }] : [];
  });
  const ids = [...new Set(cobrancas.map((c) => c.contratoId))];
  const contratos = ids.length ? await prisma.contrato.findMany({
    where: { empresaId, id: { in: ids } },
    select: { id: true, numero: true, status: true, valorMensal: true, periodicidade: true, intervaloMeses: true, dataInicio: true, dataFim: true, vendedor: { select: { nome: true } }, cliente: { select: { nome: true, nomeFantasia: true } } },
  }) : [];
  // A última baixa de cada contrato, em qualquer período
  const doContrato = { OR: [{ contratoId: { in: ids } }, { medicao: { contratoId: { in: ids } } }, { lancamento: { OR: [{ contratoId: { in: ids } }, { medicao: { contratoId: { in: ids } } }] } }] };
  const pagas = ids.length ? await prisma.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, AND: [doContrato, { OR: [{ dataRecebimento: { not: null } }, { recebimentos: { some: { estornadoEm: null } } }] }] },
    select: {
      dataRecebimento: true, contratoId: true, medicao: { select: { contratoId: true } }, lancamento: { select: { contratoId: true, medicao: { select: { contratoId: true } } } },
      recebimentos: { where: { estornadoEm: null }, select: { data: true }, orderBy: { data: "desc" }, take: 1 },
    },
  }) : [];
  const ultimo = new Map<string, string>();
  for (const c of pagas) {
    const id = c.contratoId ?? c.medicao?.contratoId ?? c.lancamento?.contratoId ?? c.lancamento?.medicao?.contratoId;
    const data = c.recebimentos[0]?.data ?? c.dataRecebimento;
    if (!id || !data) continue;
    const dia = chaveDiaCivil(data);
    if (dia > (ultimo.get(id) ?? "")) ultimo.set(id, dia);
  }
  const situacao = situacaoContratoDaUrl(sp.situacao);
  const s = montarSituacaoContratos({
    cobrancas, hoje: hojeBR(agora), situacao,
    contratos: contratos.map((c) => ({ id: c.id, numero: c.numero, status: c.status, cliente: nomeCliente(c.cliente), valorMensal: c.valorMensal == null ? null : Number(c.valorMensal),
      vendedor: c.vendedor?.nome ?? null, recorrencia: rotuloPeriodicidade(c), inicio: chaveDiaCivil(c.dataInicio),
      termino: c.dataFim ? chaveDiaCivil(c.dataFim) : null, ultimoPagamento: ultimo.get(c.id) ?? null })),
  });
  return { ...s, periodo: periodoTela(periodo) };
}
