/**
 * Acessos por local (#607, PR 3; PC2-16): o que a aba Portal da ficha do cliente lê e grava. As regras estão em
 * limite-acessos.ts; aqui ficam as consultas (sempre por empresa e cliente).
 */
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { situacaoDoLimite, type SituacaoDoLimite } from "@/lib/portal/limite-acessos";

/** Acesso ativo = contato ativo com senha (a provisória conta: o convite reserva a vaga). Revogado não conta */
export const ondeAcessoAtivo = (empresaId: string, clienteId: string): Prisma.ContatoClienteWhereInput =>
  ({ empresaId, clienteId, ativo: true, senha: { not: null } });

export async function limiteDoCliente(empresaId: string, clienteId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<SituacaoDoLimite | null> {
  const cliente = await db.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { portalLimiteAcessos: true } });
  if (!cliente) return null;
  const [locaisAtivos, usados, comPapel] = await Promise.all([
    db.unidade.count({ where: { empresaId, clienteId, ativo: true } }),
    db.contatoCliente.count({ where: ondeAcessoAtivo(empresaId, clienteId) }),
    db.contatoCliente.count({ where: { empresaId, clienteId, ativo: true, papelPortal: { not: null } } }),
  ]);
  return situacaoDoLimite({ limiteDaFicha: cliente.portalLimiteAcessos, locaisAtivos, usados, algumComPapel: comPapel > 0 });
}

/** Os locais ativos do cliente, para escolher os do Usuário de local */
export function locaisDoCliente(empresaId: string, clienteId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  return db.unidade.findMany({ where: { empresaId, clienteId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
}

/** O Administrador do cliente (um por cliente, com acesso ativo), fora o contato informado. O revogado não conta */
export function outroAdministrador(empresaId: string, clienteId: string, contatoId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  return db.contatoCliente.findFirst({
    where: { ...ondeAcessoAtivo(empresaId, clienteId), papelPortal: "ADMINISTRADOR", id: { not: contatoId } },
    select: { id: true, nome: true },
  });
}

/** Troca os locais do contato pelos informados (vazio = nenhum: o Administrador e o contato sem papel não guardam locais) */
export async function gravarLocais(db: Prisma.TransactionClient, empresaId: string, contatoId: string, locais: string[], padrao: string | null) {
  await db.contatoClienteLocal.deleteMany({ where: { contatoId } });
  if (locais.length) {
    await db.contatoClienteLocal.createMany({ data: locais.map((unidadeId) => ({ empresaId, contatoId, unidadeId, padrao: unidadeId === padrao })) });
  }
}
