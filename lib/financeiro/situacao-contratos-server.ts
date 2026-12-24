/**
 * A Situação dos contratos no servidor (regras em situacao-contratos.ts): as contas a receber da empresa com
 * vencimento no período (as mesmas parcelas da Relação), o contrato de cada uma e os contratos citados. Sem período
 * na URL, o ano de hoje. Permissão do Contas a receber.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chaveDiaCivil, periodoDiaCivil } from "@/lib/fuso";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";
import { parcelasDaPosicao } from "@/lib/financeiro/relacao-contas-server";
import { montarSituacaoContratos, situacaoContratoDaUrl, type CobrancaContrato } from "@/lib/financeiro/situacao-contratos";

/** Sem nada na URL, o ano de hoje (como a Margem) */
export function periodoDoAno(sp: Record<string, string | undefined>, agora: Date) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

/** O contrato da conta: o dela, o da fatura, ou o do lançamento de que ela é parcela */
const JUNTAR_CONTRATO = Prisma.sql`
  LEFT JOIN medicoes m ON m.id = c.medicao_id
  LEFT JOIN contas_receber l ON l.id = c.lancamento_id
  LEFT JOIN medicoes lm ON lm.id = l.medicao_id`;
const CONTRATO_DA_CONTA = Prisma.sql`coalesce(c.contrato_id, m.contrato_id, l.contrato_id, lm.contrato_id)`;

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => nomeExibido(c);

export async function situacaoContratosDaEmpresa(empresaId: string, sp: Record<string, string | undefined>, agora = new Date()) {
  const periodo = periodoDoAno(sp, agora);
  const faixa = periodo.dias ? periodoDiaCivil(periodo.dias.de, periodo.dias.ate) : null;
  const [parcelas, origens] = await Promise.all([
    parcelasDaPosicao(empresaId, periodo.dias, "receber"),
    // O contrato de cada conta: o dela, o da fatura dela; a parcela, o do lançamento (que guarda a origem)
    prisma.$queryRaw<{ id: string; contratoId: string; status: string; saldo: number }[]>`
      SELECT c.id, ${CONTRATO_DA_CONTA} AS "contratoId", c.status::text AS status, (c.valor - c.valor_recebido)::float8 AS saldo
        FROM contas_receber c ${JUNTAR_CONTRATO}
       WHERE c.empresa_id = ${empresaId} AND ${CONTRATO_DA_CONTA} IS NOT NULL
         ${faixa?.gte ? Prisma.sql`AND c.data_vencimento >= ${faixa.gte}` : Prisma.empty} ${faixa?.lt ? Prisma.sql`AND c.data_vencimento < ${faixa.lt}` : Prisma.empty}`,
  ]);
  const daConta = new Map(origens.map((c) => [c.id, {
    contratoId: c.contratoId,
    prevista: c.status === "PREVISTO",
    // Caçada FC3-6: o saldo que foi para a renegociação (a conta nova não aponta para o contrato)
    renegociado: c.status === "RENEGOCIADO" ? Math.max(0, Math.round(c.saldo * 100)) : 0,
  }]));
  const cobrancas: CobrancaContrato[] = parcelas.flatMap((parcela) => {
    const o = daConta.get(parcela.id);
    return o ? [{ parcela, ...o }] : [];
  });
  const ids = [...new Set(cobrancas.map((c) => c.contratoId))];
  const contratos = ids.length ? await prisma.contrato.findMany({
    where: { empresaId, id: { in: ids } },
    select: { id: true, numero: true, status: true, valorMensal: true, periodicidade: true, intervaloMeses: true, dataInicio: true, dataFim: true, vendedor: { select: { nome: true } }, cliente: { select: { nome: true, nomeFantasia: true } } },
  }) : [];
  // A última baixa de cada contrato, em qualquer período (sem baixa gravada, a data de recebimento da conta)
  const pagas = ids.length ? await prisma.$queryRaw<{ id: string; data: Date }[]>`
    SELECT ${CONTRATO_DA_CONTA} AS id, max(coalesce(b.data, c.data_recebimento)) AS data
      FROM contas_receber c ${JUNTAR_CONTRATO}
      LEFT JOIN (
        SELECT conta_receber_id, max(data) AS data FROM conta_receber_recebimentos
         WHERE empresa_id = ${empresaId} AND estornado_em IS NULL GROUP BY conta_receber_id
      ) b ON b.conta_receber_id = c.id
     WHERE c.empresa_id = ${empresaId} AND c.excluida_em IS NULL AND ${CONTRATO_DA_CONTA} IS NOT NULL AND coalesce(b.data, c.data_recebimento) IS NOT NULL
     GROUP BY 1` : [];
  const ultimo = new Map(pagas.map((p) => [p.id, chaveDiaCivil(p.data)]));
  const situacao = situacaoContratoDaUrl(sp.situacao);
  const s = montarSituacaoContratos({
    cobrancas, hoje: hojeBR(agora), situacao,
    contratos: contratos.map((c) => ({ id: c.id, numero: c.numero, status: c.status, cliente: nomeCliente(c.cliente), valorMensal: c.valorMensal == null ? null : Number(c.valorMensal),
      vendedor: c.vendedor?.nome ?? null, recorrencia: rotuloPeriodicidade(c), inicio: chaveDiaCivil(c.dataInicio),
      termino: c.dataFim ? chaveDiaCivil(c.dataFim) : null, ultimoPagamento: ultimo.get(c.id) ?? null })),
  });
  return { ...s, periodo: periodoTela(periodo) };
}
