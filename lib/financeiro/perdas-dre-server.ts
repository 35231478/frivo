/** D-13: as contas a receber dadas como perda no período (só da empresa), para a DRE de competência (perdas-dre.ts) */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, inicioDiaBR } from "@/lib/fuso";
import { RECUPERACAO_POSTERIOR } from "@/lib/financeiro/perda-estorno";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import type { PerdaDaConta } from "@/lib/financeiro/perdas-dre";

const instante = (dia: string, desloc = 0) => { const [a, m, d] = dia.split("-").map(Number); return inicioDiaBR(a, m - 1, d + desloc); };

const CONTA = { id: true, centroCustoId: true, numero: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } } as const;

/** As perdas marcadas nos dias (com o que foi recuperado depois do fechamento) e as recuperações recebidas nos dias */
export async function perdasDoPeriodo(empresaId: string, dias: { de: string; ate: string }, db: Db = prisma): Promise<PerdaDaConta[]> {
  const RECUPERADO = { origem: RECUPERACAO_POSTERIOR, estornadoEm: null };
  const [contas, recuperacoes] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        empresaId, excluidaEm: null, perdaEm: { gte: instante(dias.de), lt: instante(dias.ate, 1) },
        OR: [{ status: "PERDA", valorPerda: { gt: 0 } }, { status: { in: ["PERDA", "RECEBIDO"] }, recebimentos: { some: RECUPERADO } }],
      },
      select: { ...CONTA, status: true, perdaEm: true, valorPerda: true, recebimentos: { where: RECUPERADO, select: { valor: true } } },
      orderBy: [{ perdaEm: "asc" }, { id: "asc" }],
    }),
    db.contaReceberRecebimento.findMany({
      where: { empresaId, ...RECUPERADO, data: { gte: new Date(`${dias.de}T00:00:00.000Z`), lte: new Date(`${dias.ate}T23:59:59.999Z`) }, contaReceber: { excluidaEm: null, perdaEm: { not: null }, status: { in: ["PERDA", "RECEBIDO"] } } },
      select: { valor: true, data: true, contaReceber: { select: CONTA } }, orderBy: [{ data: "asc" }, { id: "asc" }],
    }),
  ]);
  const base = (c: (typeof recuperacoes)[number]["contaReceber"]) => ({ contaId: c.id, centroCustoId: c.centroCustoId, numero: c.numero, descricao: c.descricao, cliente: nomeDoCliente(c.cliente) });
  const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  return [
    ...contas.map((c) => ({ ...base(c), dia: chaveDiaBR(c.perdaEm!), valor: c.recebimentos.reduce((s, r) => s + cent(r.valor), c.status === "PERDA" ? cent(c.valorPerda) : 0) / 100 })),
    ...recuperacoes.map((r) => ({ ...base(r.contaReceber), dia: chaveDiaCivil(r.data), valor: Number(r.valor), recuperada: true })),
  ];
}
