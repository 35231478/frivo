/** O servidor da regra de lib/contratos/contrato-do-chamado: os contratos do cliente, prontos para a regra. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { STATUS_VIGENTES, contratoDoAtendimento, type ContratoDoCliente } from "./contrato-do-chamado";

type Db = Prisma.TransactionClient | typeof prisma;

/** Os contratos VIGENTES do cliente (multiempresa: sempre pela empresa), com os locais cobertos */
export async function contratosVigentesDoCliente(empresaId: string, clienteId: string, db: Db = prisma, hoje = chaveHojeBR()): Promise<ContratoDoCliente[]> {
  const linhas = await db.contrato.findMany({
    where: { empresaId, clienteId, status: { in: [...STATUS_VIGENTES] as never } },
    select: { id: true, numero: true, nome: true, status: true, dataInicio: true, dataFim: true, unidades: { select: { unidadeId: true } } },
    orderBy: { criadoEm: "desc" },
  });
  return linhas
    .map((c) => ({ id: c.id, numero: c.numero, nome: c.nome, status: c.status, inicio: chaveDiaCivil(c.dataInicio), fim: c.dataFim ? chaveDiaCivil(c.dataFim) : null, unidadeIds: c.unidades.map((u) => u.unidadeId) }))
    .filter((c) => c.inicio <= hoje && (!c.fim || c.fim >= hoje));
}

/** A regra aplicada ao chamado de um cliente num local */
export async function contratoDoChamado(empresaId: string, clienteId: string, unidadeId: string | null | undefined, db: Db = prisma) {
  const hoje = chaveHojeBR();
  return contratoDoAtendimento(await contratosVigentesDoCliente(empresaId, clienteId, db, hoje), unidadeId, hoje);
}
