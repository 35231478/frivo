/**
 * A competência da conta renegociada, no servidor (regras em renegociacao-competencia.ts). Só da empresa.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { mudancasDeCompetencia, type CobrancaDaCadeia, type MudancaDeCompetencia } from "@/lib/financeiro/renegociacao-competencia";

const CADEIA = { id: true, lancamentoId: true, status: true, valor: true, valorRecebido: true, renegociadaEmId: true, competenciaRenegociacao: true } as const;
type LinhaCadeia = Omit<CobrancaDaCadeia, "competenciaRenegociacao"> & { competenciaRenegociacao: Date | null };
const daCadeia = (c: LinhaCadeia): CobrancaDaCadeia => ({ ...c, competenciaRenegociacao: c.competenciaRenegociacao ? chaveDiaCivil(c.competenciaRenegociacao) : null });

/** O que cada lançamento renegociado muda de dia na competência (vazio: nenhuma renegociação depois da regra) */
export async function mudancasDaEmpresa(empresaId: string, db: Db = prisma): Promise<Map<string, MudancaDeCompetencia>> {
  if (!(await db.contaReceber.findFirst({ where: { empresaId, competenciaRenegociacao: { not: null } }, select: { id: true } }))) return new Map();
  const renegociadas = await db.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: "RENEGOCIADO", renegociadaEmId: { not: null } },
    select: { ...CADEIA, renegociadaEm: { select: { ...CADEIA, parcelas: { where: { excluidaEm: null }, select: CADEIA, orderBy: { parcelaNumero: "asc" } } } } },
    orderBy: { id: "asc" },
  });
  const cobrancasDe = new Map(renegociadas.flatMap(({ renegociadaEm: n }) =>
    (n ? [[n.id, (n.status === "PARCELADO" ? n.parcelas : [n]).map(daCadeia)] as const] : [])));
  return mudancasDeCompetencia(renegociadas.map(daCadeia), cobrancasDe);
}

/**
 * Os meses fechados ("AAAA-MM"): os que o contador já recebeu no pacote do mês, enviado depois de o mês terminar. É o
 * único registro de fechamento do financeiro; o pacote enviado com o mês em andamento não fecha o mês.
 */
export async function mesesFechados(empresaId: string, db: Db = prisma): Promise<Set<string>> {
  const envios = await db.pacoteContadorEnvio.findMany({
    where: { empresaId, situacao: { in: ["ENVIADO", "PARCIAL"] } }, select: { competencia: true, criadoEm: true },
  });
  return new Set(envios.filter((e) => chaveDiaBR(e.criadoEm).slice(0, 7) > e.competencia).map((e) => e.competencia));
}

const DATAS = { id: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true } as const;

type CobrancaComLancamento = { id: string; lancamentoId: string | null };

/**
 * Os dias em que o saldo de cada cobrança conta hoje na competência: o do lançamento dela; na cobrança de uma
 * renegociação, os das contas de onde ela veio. Em lote (a escolha do cliente traz até 200).
 */
export async function diasDaCompetencia(db: Prisma.TransactionClient | typeof prisma, empresaId: string, contas: readonly CobrancaComLancamento[], nivel = 0): Promise<Map<string, string[]>> {
  const raiz = (c: CobrancaComLancamento) => c.lancamentoId ?? c.id;
  const raizes = [...new Set(contas.map(raiz))];
  if (!raizes.length) return new Map();
  const origens = nivel < 20 ? await db.contaReceber.findMany({
    where: { empresaId, renegociadaEmId: { in: raizes } }, select: { id: true, lancamentoId: true, renegociadaEmId: true, competenciaRenegociacao: true }, orderBy: { id: "asc" },
  }) : [];
  const [lancamentos, anteriores] = await Promise.all([
    db.contaReceber.findMany({ where: { id: { in: raizes }, empresaId }, select: DATAS }),
    diasDaCompetencia(db, empresaId, origens.filter((o) => !o.competenciaRenegociacao), nivel + 1),
  ]);
  const dias = new Map<string, Set<string>>();
  for (const o of origens) {
    const doLancamento = dias.get(o.renegociadaEmId!) ?? new Set<string>();
    for (const d of o.competenciaRenegociacao ? [chaveDiaCivil(o.competenciaRenegociacao)] : anteriores.get(o.id) ?? []) doLancamento.add(d);
    dias.set(o.renegociadaEmId!, doLancamento);
  }
  for (const l of lancamentos) if (!dias.has(l.id)) dias.set(l.id, new Set([diaDaReceita(l)]));
  return new Map(contas.map((c) => [c.id, [...(dias.get(raiz(c)) ?? [])].sort()]));
}
