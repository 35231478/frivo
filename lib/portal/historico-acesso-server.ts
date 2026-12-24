/**
 * O histórico do acesso ao portal (#607, item e): grava e lê `acessos_portal_eventos`, sempre por empresa e cliente.
 * SQL em prisma/sql/2027-07-15_acessos_portal_eventos.sql.
 */
import { prisma } from "@/lib/prisma";
import { textoDaAcao, textoDeQuemFez, type AcaoDoAcesso, type EventoDoAcesso } from "@/lib/portal/historico-acesso";
import { textoDoPapel } from "@/lib/portal/limite-acessos";
import type { PapelPortal } from "@/lib/portal/escopo-local";

/** Quem fez: um usuário da empresa ou um contato do cliente (pelo portal) */
export type Autor = { usuarioId?: string | null; contatoId?: string | null; nome?: string | null };
type Alvo = { empresaId: string; clienteId: string; contato?: { id: string; nome: string } | null };

/**
 * Grava depois da ação feita e fora da transação dela: o histórico nunca derruba o acesso (sem a tabela, segue sem a
 * linha). Várias ações da mesma gravação entram na ordem da lista.
 */
export async function registrarNoAcesso(alvo: Alvo, autor: Autor, eventos: { acao: AcaoDoAcesso; detalhe?: string | null }[]): Promise<void> {
  if (!eventos.length) return;
  const agora = Date.now();
  try {
    await prisma.acessoPortalEvento.createMany({
      data: eventos.map((e, i) => ({
        empresaId: alvo.empresaId, clienteId: alvo.clienteId, contatoId: alvo.contato?.id ?? null, contatoNome: alvo.contato?.nome ?? null,
        acao: e.acao, detalhe: e.detalhe?.trim() || null,
        usuarioId: autor.usuarioId ?? null, porContatoId: autor.contatoId ?? null, porNome: autor.nome?.trim() || null,
        criadoEm: new Date(agora + i),
      })),
    });
  } catch (e) {
    console.error("[historico do acesso] não gravado", e instanceof Error ? e.message : e);
  }
}

/** "Usuário de local · Unidade Sul": o papel e os locais do contato como estão gravados agora */
export async function papelELocais(empresaId: string, contatoId: string): Promise<string | null> {
  const c = await prisma.contatoCliente.findFirst({
    where: { id: contatoId, empresaId },
    select: { papelPortal: true, locaisPortal: { select: { padrao: true, unidade: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } } },
  });
  return c ? textoDoPapel(c.papelPortal as PapelPortal | null, c.locaisPortal.map((l) => ({ nome: l.unidade.nome, padrao: l.padrao }))) : null;
}

export const EVENTOS_POR_VEZ = 20;

/** As ações do cliente, da mais nova para a mais antiga. `antes`: o id da última linha já mostrada */
export async function historicoDoAcesso(empresaId: string, clienteId: string, antes?: string | null): Promise<{ eventos: EventoDoAcesso[]; mais: boolean }> {
  const linhas = await prisma.acessoPortalEvento.findMany({
    where: { empresaId, clienteId },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    take: EVENTOS_POR_VEZ + 1,
    ...(antes ? { cursor: { id: antes }, skip: 1 } : {}),
  });
  return {
    mais: linhas.length > EVENTOS_POR_VEZ,
    eventos: linhas.slice(0, EVENTOS_POR_VEZ).map((l) => ({
      id: l.id, em: l.criadoEm.toISOString(), contato: l.contatoNome, texto: textoDaAcao(l.acao), detalhe: l.detalhe,
      quem: textoDeQuemFez({ porNome: l.porNome, peloPortal: !!l.porContatoId, contatoId: l.contatoId, porContatoId: l.porContatoId }),
    })),
  };
}
