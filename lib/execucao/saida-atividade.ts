/**
 * O escritório trocou o técnico: fica a prova de que a atividade era dele. Sem ela, só valia quem já tinha enviado
 * alguma coisa (lib/execucao/contexto › estavaNaAtividade), e quem passou o dia inteiro sem sinal não enviou nada: as
 * fotos e as respostas dele voltavam como se a atividade nunca tivesse sido dele. A prova usa o registro dos envios, com
 * o mesmo prazo e a mesma limpeza.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { usuariosDosTecnicos } from "@/lib/push/servidor";

export const SAIU_DA_ATIVIDADE = "saiuDaAtividade";

export async function registrarSaidaDaAtividade(tx: Prisma.TransactionClient, empresaId: string, atividadeId: string, tecnicoIds: string[]): Promise<void> {
  if (!tecnicoIds.length) return;
  const usuarios = await usuariosDosTecnicos(empresaId, tecnicoIds);
  if (!usuarios.length) return;
  await tx.syncOperacao.createMany({ data: usuarios.map((usuarioId) => ({ id: randomUUID(), empresaId, usuarioId, tipo: SAIU_DA_ATIVIDADE, atividadeId, resultado: {} })) });
}
