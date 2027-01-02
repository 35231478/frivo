/** O equipamento das linhas do orçamento e da OS — servidor: só os da empresa e do cliente, e o nome de cada um. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { equipamentosDasLinhas } from "@/lib/orcamentos/equipamentos-do-item";

type Db = Prisma.TransactionClient | typeof prisma;
type ComEquipamento = { equipamentoIds?: string[] };

/** Tira das linhas o equipamento que não é da empresa e do cliente do orçamento (ou que não existe mais). Altera as linhas */
export async function soEquipamentosDoCliente(db: Db, orcamentoId: string, linhas: ComEquipamento[]): Promise<void> {
  const ids = equipamentosDasLinhas(linhas);
  if (!ids.length) return;
  // sem-empresa: o orçamento acabou de ser gravado por quem chama, na mesma transação, e é dele que a empresa sai
  const o = await db.orcamento.findUniqueOrThrow({ where: { id: orcamentoId }, select: { empresaId: true, clienteId: true } });
  const valem = new Set((await db.equipamento.findMany({
    where: { empresaId: o.empresaId, id: { in: ids }, unidade: { clienteId: o.clienteId } }, select: { id: true },
  })).map((e) => e.id));
  for (const l of linhas) if (l.equipamentoIds?.length) l.equipamentoIds = l.equipamentoIds.filter((id) => valem.has(id));
}

/** O nome curto de cada equipamento (o cadastrado; sem ele, a sala). O excluído não vem */
export async function nomesDosEquipamentos(db: Db, empresaId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const lista = await db.equipamento.findMany({
    where: { empresaId, id: { in: [...ids] } },
    select: { id: true, nome: true, marca: true, modelo: true, capacidade: true, tipo: true, localizacao: true, tipoEquipamento: { select: { nome: true } } },
  });
  return new Map(lista.map((e) => [e.id, nomeNoPortal(e)]));
}
