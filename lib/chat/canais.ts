/**
 * CHAT-2 — os CANAIS da conversa e QUEM VÊ cada um. Um lugar só: toda leitura de mensagem passa por aqui.
 *
 *  - PRINCIPAL: a conversa do técnico com o escritório (como sempre). Todas as mensagens de antes são desta.
 *  - ENCARREGADO: o técnico × "o encarregado" (o PAPEL: o líder de cada equipe ATIVA de que ele é membro). A conversa é
 *    do técnico (o "dono"): quem escreve é ele ou um líder dele (para ele). Quem vê: o próprio técnico, os líderes
 *    ATUAIS dele (o líder novo vê o histórico; o antigo deixa de ver) e o admin. O balão sempre diz quem falou.
 *  - SETOR (PR B): a fila de um setor (Financeiro, RH…).
 *
 * Na OS: a mensagem do encarregado com etiqueta de OS só aparece para o técnico dono, os líderes dele e o admin — nem
 * o contador conta para os demais. O escritório (fora o admin) só vê a principal.
 */
import type { Prisma } from "@prisma/client";

export const CANAIS = ["PRINCIPAL", "ENCARREGADO", "SETOR"] as const;
export type Canal = (typeof CANAIS)[number];

/**
 * DECISÃO (do Zé, revisável): o ADMIN vê TODOS os canais — inclusive os setores restritos e as conversas do
 * encarregado. Para virar opção, é só aqui.
 */
export const adminVeTodosOsCanais = (u: { role?: string | null } | null | undefined): boolean => u?.role === "ADMIN";

/** Só a conversa principal (as conversas com o escritório, a lista por pessoa, o sino, o ✓✓ pela OS) */
export const SO_PRINCIPAL: Prisma.OsComentarioWhereInput = { canal: "PRINCIPAL" };

/**
 * As mensagens do encarregado nas conversas destes técnicos (pelo usuário de cada um): as que ele escreveu (sem
 * destinatário) e as que um líder escreveu PARA ele.
 */
export function encarregadoDe(donos: readonly string[]): Prisma.OsComentarioWhereInput {
  if (!donos.length) return { id: { in: [] } };
  return { canal: "ENCARREGADO", OR: [{ paraUsuarioId: { in: [...donos] } }, { paraUsuarioId: null, usuarioId: { in: [...donos] } }] };
}

/** O dono (o técnico) de uma mensagem do encarregado: o destinatário, quando foi um líder que escreveu; senão o autor */
export const donoDaMensagem = (m: { usuarioId: string; paraUsuarioId: string | null }) => m.paraUsuarioId ?? m.usuarioId;

/**
 * O que esta pessoa vê numa OS (a conversa da OS, o retrato do app, o card): a principal e, do encarregado, as
 * conversas que ela pode ver (`donos`: a dela mesma e, se é líder, as da equipe). Admin: tudo.
 */
export function visivelNaOs(quem: { role?: string | null }, donos: readonly string[]): Prisma.OsComentarioWhereInput {
  if (adminVeTodosOsCanais(quem)) return {};
  return donos.length ? { OR: [SO_PRINCIPAL, encarregadoDe(donos)] } : SO_PRINCIPAL;
}

/** A chave de uma conversa no app: a principal, a do encarregado (do próprio técnico) ou a de um membro (para o líder) */
export type ChaveConversa = "principal" | "encarregado" | `equipe:${string}`;
export function lerChaveConversa(v: string | null | undefined): ChaveConversa {
  if (v === "encarregado") return "encarregado";
  if (v?.startsWith("equipe:") && v.length > 7) return v as ChaveConversa;
  return "principal";
}
export const membroDaChave = (c: ChaveConversa) => (c.startsWith("equipe:") ? c.slice(7) : null);

/** Uma conversa da lista curta do app */
export interface ConversaDoApp {
  chave: ChaveConversa;
  nome: string;
  /** Quem atende (no "Meu encarregado": os líderes) */
  detalhe: string | null;
  /** A imagem (a principal: a da empresa; a de um membro da equipe: a foto dele) */
  imagem: string | null;
  naoLidas: number;
}

export const NOME_ENCARREGADO = "Meu encarregado";
export const MSG_SEM_ENCARREGADO = "Sem encarregado: a equipe deste técnico não tem líder (ou ele não está numa equipe ativa).";
export const MSG_FORA_DA_EQUIPE = "Esta pessoa não está numa equipe liderada por este técnico.";
