/**
 * A situação de cada venda dos relatórios de vendas (vendas-relatorios-server.ts): o recebido, o em aberto, o vencido e
 * a perda da conta; a parcelada soma as parcelas; a renegociada (a conta ou uma parcela) segue a conta nova até o fim,
 * também quando a conta nova é renegociada de novo. As canceladas e excluídas não contam.
 */
import { prisma } from "@/lib/prisma";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { contaDeFatura } from "@/lib/financeiro-status";
import { chaveDiaCivil } from "@/lib/fuso";
import { repartir, type ValoresSituacao } from "@/lib/financeiro/vendas-detalhe";

const cent = (v: number) => Math.round(v * 100);

export const SITUACAO_DA_CONTA = {
  id: true, valor: true, valorRecebido: true, valorPerda: true, status: true, dataVencimento: true, renegociadaEmId: true,
  medicaoId: true, lancamento: { select: { medicaoId: true } },
  recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, tarifa: true } },
} as const;
export type ContaSituacao = {
  id: string; valor: unknown; valorRecebido: unknown; valorPerda: unknown; status: string; dataVencimento: Date | null; renegociadaEmId: string | null;
  medicaoId: string | null; lancamento: { medicaoId: string | null } | null;
  recebimentos: { valor: unknown; jurosMulta: unknown; desconto: unknown; tarifa: unknown }[];
};

/** O recebido, o em aberto, o vencido e a perda de uma conta (centavos; as mesmas regras da Relação de contas) */
function situacaoDaConta(c: ContaSituacao, hoje: string) {
  const recebido = c.recebimentos.length ? c.recebimentos.reduce((s, r) => s + cent(dinheiroDoRecebimento(r)), 0) : cent(recebidoDaConta(c));
  const aberto = cent(saldoDaConta(c));
  const venc = c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null;
  const atrasada = !!venc && venc < hoje && aberto > 0;
  const previsao = c.status === "PREVISTO" && !contaDeFatura(c);
  return {
    recebido, aberto, vencido: atrasada ? aberto : 0, perda: c.status === "PERDA" ? cent(Number(c.valorPerda ?? 0)) : 0,
    // A previsão de contrato ainda não é cobrança: não entra na média de dias em atraso (a de fatura entra)
    diasAtraso: atrasada && !previsao ? diasEntre(venc, hoje) : 0, parcelasAtraso: atrasada && !previsao ? 1 : 0,
  };
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
type Situacao = ReturnType<typeof situacaoDaConta>;
const zero = (): Situacao => ({ recebido: 0, aberto: 0, vencido: 0, perda: 0, diasAtraso: 0, parcelasAtraso: 0 });
const somar = (t: Situacao, v: Situacao) => { for (const k of Object.keys(t) as (keyof Situacao)[]) t[k] += v[k]; };

export async function situacoesDasVendas(empresaId: string, contas: ContaSituacao[], hoje: string, db: Db = prisma): Promise<Map<string, ValoresSituacao>> {
  const VALENDO = { empresaId, excluidaEm: null, status: { not: "CANCELADO" as const } };
  const novas = new Map<string, ContaSituacao>();
  const parcelasDe = new Map<string, ContaSituacao[]>();
  // Um nível por vez: as parcelas das parceladas e as contas novas das renegociadas, até não aparecer mais nenhuma
  for (let nivel = contas; nivel.length;) {
    const lancamentos = nivel.filter((c) => c.status === "PARCELADO" && !parcelasDe.has(c.id)).map((c) => c.id);
    for (const id of lancamentos) parcelasDe.set(id, []);
    const buscar = [...new Set(nivel.flatMap((c) => (c.status === "RENEGOCIADO" && c.renegociadaEmId && !novas.has(c.renegociadaEmId) ? [c.renegociadaEmId] : [])))];
    const [parcelas, lidas] = await Promise.all([
      lancamentos.length ? db.contaReceber.findMany({ where: { ...VALENDO, lancamentoId: { in: lancamentos } }, select: { ...SITUACAO_DA_CONTA, lancamentoId: true } }) : [],
      buscar.length ? db.contaReceber.findMany({ where: { ...VALENDO, id: { in: buscar } }, select: SITUACAO_DA_CONTA }) : [],
    ]);
    for (const p of parcelas) parcelasDe.get(p.lancamentoId!)!.push(p);
    for (const n of lidas) novas.set(n.id, n);
    nivel = [...parcelas, ...lidas];
  }

  // Todas as contas que cada renegociação juntou, também as de fora do período: cada uma fica só com a parte dela
  const antigasDe = new Map<string, { id: string; saldo: number }[]>();
  if (novas.size) {
    const antigas = await db.contaReceber.findMany({
      where: { ...VALENDO, status: "RENEGOCIADO", renegociadaEmId: { in: [...novas.keys()] } },
      select: { id: true, valor: true, valorRecebido: true, renegociadaEmId: true }, orderBy: [{ numero: "asc" }, { id: "asc" }],
    });
    // O que foi renegociado é o saldo: a parte já recebida da conta antiga continua nela
    for (const a of antigas) {
      const lista = antigasDe.get(a.renegociadaEmId!) ?? [];
      antigasDe.set(a.renegociadaEmId!, [...lista, { id: a.id, saldo: cent(Number(a.valor)) - cent(Number(a.valorRecebido ?? 0)) }]);
    }
  }

  const totais = new Map<string, Situacao>();
  const atrasoContado = new Set<string>();
  const totalDaNova = (nova: ContaSituacao): Situacao => {
    const pronto = totais.get(nova.id);
    if (pronto) return pronto;
    const t = totalDe(nova);
    totais.set(nova.id, t);
    return t;
  };
  const parteNaNova = (c: ContaSituacao, nova: ContaSituacao): Situacao => {
    const t = totalDaNova(nova);
    const antigas = antigasDe.get(nova.id) ?? [];
    const i = antigas.findIndex((a) => a.id === c.id);
    if (i < 0) return zero();
    const pesos = antigas.map((a) => a.saldo);
    const [recebido, aberto, vencido, perda] = [t.recebido, t.aberto, t.vencido, t.perda].map((x) => repartir(x, pesos)[i]);
    // O atraso não se divide em dinheiro: fica na primeira venda, para a parcela contar uma vez na média
    const primeira = !atrasoContado.has(nova.id);
    atrasoContado.add(nova.id);
    return { recebido, aberto, vencido, perda, diasAtraso: primeira ? t.diasAtraso : 0, parcelasAtraso: primeira ? t.parcelasAtraso : 0 };
  };
  function totalDe(c: ContaSituacao): Situacao {
    const t = zero();
    if (c.status === "PARCELADO") { for (const p of parcelasDe.get(c.id) ?? []) somar(t, totalDe(p)); return t; }
    // A renegociada: o que entrou nela antes, mais a parte dela na conta nova
    somar(t, situacaoDaConta(c, hoje));
    const nova = c.status === "RENEGOCIADO" && c.renegociadaEmId ? novas.get(c.renegociadaEmId) : undefined;
    if (nova) somar(t, parteNaNova(c, nova));
    return t;
  }

  return new Map(contas.map((c) => {
    const t = totalDe(c);
    return [c.id, {
      recebido: t.recebido / 100, aberto: t.aberto / 100, vencido: t.vencido / 100, perda: t.perda / 100,
      ...(t.parcelasAtraso && { diasAtraso: t.diasAtraso, parcelasAtraso: t.parcelasAtraso }),
    }];
  }));
}
