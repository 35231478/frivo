/**
 * O dinheiro que a conta RENEGOCIADA recebeu pela conta nova. Quem soma o recebido de uma origem (a obra, a fatura, o
 * contrato, a comissão) acha a conta original, que fica Renegociada, mas o dinheiro entra na conta nova, que não aponta
 * para a origem. Regra única: o que entrou na nova é repartido pelo saldo de cada conta renegociada nela, no máximo o
 * saldo que ela tinha (juros e multa da renegociação não são da origem). Renegociada em parcelas, o dinheiro entra nas
 * parcelas; renegociada de novo, na conta seguinte.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { round2 } from "@/lib/arredondar";
import { saldoDaConta } from "@/lib/financeiro/parcelas";

type Db = PrismaClient | Prisma.TransactionClient;
export interface EntradaRenegociada { data: Date; valor: number }

const SELECT_RENEGOCIAVEL = {
  id: true, valor: true, status: true, valorRecebido: true, renegociadaEmId: true, recebimentos: { where: { estornadoEm: null }, select: { valor: true, data: true } },
} as const;
const SELECT_NOVA = {
  ...SELECT_RENEGOCIAVEL, renegociadas: { select: SELECT_RENEGOCIAVEL },
  parcelas: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: SELECT_RENEGOCIAVEL },
} as const;
type Conta = Prisma.ContaReceberGetPayload<{ select: typeof SELECT_RENEGOCIAVEL }>;
type Nova = Prisma.ContaReceberGetPayload<{ select: typeof SELECT_NOVA }>;

export interface PelaRenegociacao {
  /** A parte desta conta em cada entrada da renegociação, sem arredondar */
  entradas: EntradaRenegociada[];
  recebido: number;
  /** A parte desta conta no que a renegociação ainda tem a receber */
  aberto: number;
}

const soma = (xs: { valor: unknown }[]) => xs.reduce((s, x) => s + Number(x.valor), 0);
const saldo = (c: Conta) => Math.max(0, Number(c.valor) - soma(c.recebimentos));

/** Por conta RENEGOCIADA (as outras e as de outra empresa ficam fora do mapa) */
export async function recebidoPelaRenegociacao(db: Db, empresaId: string, contas: readonly { id: string; status: string }[]): Promise<Map<string, PelaRenegociacao>> {
  const out = new Map<string, PelaRenegociacao>();
  const ids = [...new Set(contas.filter((c) => c.status === "RENEGOCIADO").map((c) => c.id))];
  if (!ids.length) return out;
  const originais = await db.contaReceber.findMany({ where: { id: { in: ids }, empresaId }, select: SELECT_RENEGOCIAVEL });
  const novas = new Map<string, Nova>();
  let buscar = originais.flatMap((c) => (c.renegociadaEmId ? [c.renegociadaEmId] : []));
  while (buscar.length) {
    const lidas: Nova[] = await db.contaReceber.findMany({ where: { id: { in: [...new Set(buscar)] }, empresaId }, select: SELECT_NOVA });
    for (const l of lidas) novas.set(l.id, l);
    buscar = lidas.flatMap((l) => [l, ...l.parcelas]).flatMap((c) => (c.renegociadaEmId && !novas.has(c.renegociadaEmId) ? [c.renegociadaEmId] : []));
  }

  const seguir = (c: Conta): { entradas: EntradaRenegociada[]; aberto: number } => {
    const nova = c.status === "RENEGOCIADO" && c.renegociadaEmId ? novas.get(c.renegociadaEmId) : undefined;
    const meu = saldo(c), todos = nova ? nova.renegociadas.reduce((s, r) => s + saldo(r), 0) : 0;
    if (!nova || meu <= 0 || todos <= 0) return { entradas: [], aberto: 0 };
    const cobrancas = [nova, ...nova.parcelas].map((x) => ({ x, depois: seguir(x) }));
    const entradas = cobrancas.flatMap(({ x, depois }) => [...x.recebimentos.map((r) => ({ data: r.data, valor: Number(r.valor) })), ...depois.entradas]);
    const entrou = soma(entradas), aberto = cobrancas.reduce((s, { x, depois }) => s + saldoDaConta(x) + depois.aberto, 0);
    const recebido = Math.min(meu, entrou * meu / todos);
    return {
      entradas: recebido > 0 ? entradas.map((r) => ({ data: r.data, valor: r.valor * recebido / entrou })) : [],
      aberto: Math.min(meu - recebido, aberto * meu / todos),
    };
  };
  for (const c of originais) {
    const { entradas, aberto } = seguir(c);
    out.set(c.id, { entradas, recebido: round2(soma(entradas)), aberto: round2(aberto) });
  }
  return out;
}
