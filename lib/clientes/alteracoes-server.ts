import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { diferencasDoCliente, type AcaoCliente } from "@/lib/clientes/alteracoes";

type Cliente = PrismaClient | Prisma.TransactionClient;

export interface QuemAlterou { empresaId: string; usuarioId?: string | null; usuarioNome?: string | null }

/**
 * Grava uma linha do Histórico do cadastro do cliente (lib/clientes/alteracoes). Na edição, só grava se algum campo do
 * histórico mudou. Nunca derruba a gravação do cliente: se a tabela ainda não existe (SQL não rodado), segue sem histórico.
 */
export async function registrarAlteracaoCliente(
  db: Cliente, clienteId: string, acao: AcaoCliente, quem: QuemAlterou,
  antes: Record<string, unknown> | null, depois: Record<string, unknown>,
): Promise<void> {
  const alteracoes = acao === "CRIADO" ? [] : diferencasDoCliente(antes, depois);
  if (acao === "ATUALIZADO" && !alteracoes.length) return;
  try {
    await db.clienteAlteracao.create({
      data: {
        empresaId: quem.empresaId, clienteId, acao, usuarioId: quem.usuarioId ?? null, usuarioNome: quem.usuarioNome?.trim() || null,
        alteracoes: alteracoes as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    console.error("[historico do cliente] não gravado", e instanceof Error ? e.message : e);
  }
}

/** Fora de uma transação: a mesma gravação com o prisma da aplicação */
export function registrarAlteracaoClienteFora(clienteId: string, acao: AcaoCliente, quem: QuemAlterou, antes: Record<string, unknown> | null, depois: Record<string, unknown>) {
  return registrarAlteracaoCliente(prisma, clienteId, acao, quem, antes, depois);
}
