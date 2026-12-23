/** D-13: as contas a receber dadas como perda no período (só da empresa), para a DRE de competência (perdas-dre.ts) */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioDiaBR } from "@/lib/fuso";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import type { PerdaDaConta } from "@/lib/financeiro/perdas-dre";

const instante = (dia: string, desloc = 0) => { const [a, m, d] = dia.split("-").map(Number); return inicioDiaBR(a, m - 1, d + desloc); };

export async function perdasDoPeriodo(empresaId: string, dias: { de: string; ate: string }, db: Db = prisma): Promise<PerdaDaConta[]> {
  const contas = await db.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: "PERDA", valorPerda: { gt: 0 }, perdaEm: { gte: instante(dias.de), lt: instante(dias.ate, 1) } },
    select: { id: true, perdaEm: true, valorPerda: true, centroCustoId: true, numero: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    orderBy: [{ perdaEm: "asc" }, { id: "asc" }],
  });
  return contas.map((c) => ({ contaId: c.id, dia: chaveDiaBR(c.perdaEm!), valor: Number(c.valorPerda), centroCustoId: c.centroCustoId, numero: c.numero, descricao: c.descricao, cliente: nomeDoCliente(c.cliente) }));
}
