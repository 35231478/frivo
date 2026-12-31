/**
 * CHAT-2 — os CANAIS da conversa e QUEM VÊ cada um. Um lugar só: toda leitura de mensagem passa por aqui.
 *
 *  - PRINCIPAL: a conversa do técnico com o escritório (como sempre). Todas as mensagens de antes são desta.
 *  - ENCARREGADO: o técnico × "o encarregado" (o PAPEL: o líder de cada equipe ATIVA de que ele é membro). A conversa é
 *    do técnico (o "dono"): quem escreve é ele ou um líder dele (para ele). Quem vê: o próprio técnico, os líderes
 *    ATUAIS dele (o líder novo vê o histórico; o antigo deixa de ver) e o admin. O balão sempre diz quem falou.
 *  - SETOR (PR B): o técnico × um setor (Financeiro, RH…), uma fila com quem atende. A conversa também é do técnico:
 *    quem escreve é ele ou quem atende o setor (para ele). Quem vê: o próprio técnico, quem atende AQUELE setor e o admin
 *    — nem o líder, nem o resto do escritório.
 *  - OS (A26): a conversa DA OS entre as equipes. Quem vê: todos que tiveram atividade na OS e o escritório que vê a OS.
 *    Tela própria; liga/desliga e os dias até ficar só para leitura em Equipes › App do colaborador.
 *
 * Na OS: a mensagem do encarregado ou de um setor com etiqueta de OS só aparece para quem vê aquela conversa (e o admin)
 * — nem o contador conta para os demais. O escritório (fora o admin e quem atende) só vê a principal.
 */
import type { Prisma } from "@prisma/client";

export const CANAIS = ["PRINCIPAL", "ENCARREGADO", "SETOR", "OS"] as const;
export type Canal = (typeof CANAIS)[number];

/**
 * DECISÃO (do Zé, revisável): o ADMIN vê TODOS os canais — inclusive os setores restritos e as conversas do
 * encarregado. Para virar opção, é só aqui.
 */
export const adminVeTodosOsCanais = (u: { role?: string | null } | null | undefined): boolean => u?.role === "ADMIN";

/** Só a conversa principal (as conversas com o escritório, a lista por pessoa, o sino, o ✓✓ pela OS) */
export const SO_PRINCIPAL: Prisma.OsComentarioWhereInput = { canal: "PRINCIPAL" };

/**
 * A26: a CONVERSA DA OS (canal "OS"): todos que tiveram atividade na OS e o escritório, numa conversa só, com tela
 * própria (no app, a chave "os:<OS>"; no escritório, OS › Resumo). Nunca aparece misturada nas outras.
 */
export const daConversaOs = (osId: string): Prisma.OsComentarioWhereInput => ({ canal: "OS", ordemServicoId: osId });
export const FORA_A_CONVERSA_OS: Prisma.OsComentarioWhereInput = { canal: { not: "OS" } };
export const nomeConversaOs = (osNumero: string) => `Conversa da ${osNumero}`;

/**
 * As mensagens do encarregado nas conversas destes técnicos (pelo usuário de cada um): as que ele escreveu (sem
 * destinatário) e as que um líder escreveu PARA ele.
 */
export function encarregadoDe(donos: readonly string[]): Prisma.OsComentarioWhereInput {
  if (!donos.length) return NADA;
  return { canal: "ENCARREGADO", ...daConversaDe(donos) };
}

/** Um filtro que não acha nada (nunca "tudo") */
const NADA: Prisma.OsComentarioWhereInput = { id: { in: [] } };
/** As mensagens das conversas destes técnicos (donos): as que ele escreveu (sem destinatário) e as escritas PARA ele */
const daConversaDe = (donos: readonly string[]): Prisma.OsComentarioWhereInput =>
  ({ OR: [{ paraUsuarioId: { in: [...donos] } }, { paraUsuarioId: null, usuarioId: { in: [...donos] } }] });

/**
 * As mensagens de setor: destes setores (`null` = de qualquer setor) e, se pedido, só das conversas destes técnicos.
 * Lista de setores vazia = nada.
 */
export function setorDe(setorIds: readonly string[] | null, donos?: readonly string[]): Prisma.OsComentarioWhereInput {
  if ((setorIds && !setorIds.length) || (donos && !donos.length)) return NADA;
  return { canal: "SETOR", ...(setorIds && { setorId: { in: [...setorIds] } }), ...(donos && daConversaDe(donos)) };
}

/** O que alguém vê dos setores: o técnico, as conversas DELE em qualquer setor; quem atende, as dos setores que atende */
export interface VeSetores { dono?: string | null; atende?: readonly string[] }

/**
 * O ✓✓ é do OUTRO LADO da conversa: o técnico (dono) lê o que os outros escreveram; o líder (ou quem atende um setor)
 * lê só o que o técnico escreveu — com dois líderes, um não marca como lida a mensagem que o outro mandou ao técnico.
 */
export const autoresQueLeio = (quemLe: string, dono: string): Prisma.OsComentarioWhereInput => (quemLe === dono ? { usuarioId: { not: quemLe } } : { usuarioId: dono });

/** O dono (o técnico) de uma mensagem do encarregado: o destinatário, quando foi um líder que escreveu; senão o autor */
export const donoDaMensagem = (m: { usuarioId: string; paraUsuarioId: string | null }) => m.paraUsuarioId ?? m.usuarioId;

/**
 * O que esta pessoa vê numa OS (a conversa da OS, o retrato do app, o card): a principal e, do encarregado, as
 * conversas que ela pode ver (`donos`: a dela mesma e, se é líder, as da equipe). Admin: tudo.
 */
export function visivelNaOs(quem: { role?: string | null }, donos: readonly string[], setores: VeSetores = {}): Prisma.OsComentarioWhereInput {
  // A26: a conversa da OS (entre as equipes) tem a tela dela: nem o admin a vê misturada na principal
  if (adminVeTodosOsCanais(quem)) return FORA_A_CONVERSA_OS;
  const outros = [
    ...(donos.length ? [encarregadoDe(donos)] : []),
    ...(setores.dono ? [setorDe(null, [setores.dono])] : []),
    ...(setores.atende?.length ? [setorDe(setores.atende)] : []),
  ];
  return outros.length ? { OR: [SO_PRINCIPAL, ...outros] } : SO_PRINCIPAL;
}

/**
 * A chave de uma conversa no app: a principal, a do encarregado (do próprio técnico), a de um membro (para o líder) ou
 * a de um setor.
 */
export type ChaveConversa = "principal" | "encarregado" | `equipe:${string}` | `setor:${string}` | `os:${string}`;
export function lerChaveConversa(v: string | null | undefined): ChaveConversa {
  if (v === "encarregado") return "encarregado";
  if ((v?.startsWith("equipe:") && v.length > 7) || (v?.startsWith("setor:") && v.length > 6) || (v?.startsWith("os:") && v.length > 3)) return v as ChaveConversa;
  return "principal";
}
export const membroDaChave = (c: ChaveConversa) => (c.startsWith("equipe:") ? c.slice(7) : null);
export const setorDaChave = (c: ChaveConversa) => (c.startsWith("setor:") ? c.slice(6) : null);
/** A26: a OS da conversa da OS ("os:<OS>") */
export const osDaChave = (c: ChaveConversa) => (c.startsWith("os:") ? c.slice(3) : null);

/** Uma conversa da lista curta do app */
export interface ConversaDoApp {
  chave: ChaveConversa;
  nome: string;
  /** Quem atende (no "Meu encarregado": os líderes) */
  detalhe: string | null;
  /** A imagem (a principal: a da empresa; a de um membro da equipe: a foto dele) */
  imagem: string | null;
  naoLidas: number;
  /** CHAT-2 (PR B): setor inativo — a conversa fica só para leitura */
  somenteLeitura?: boolean;
  /** A26: na conversa da OS, a atividade desta pessoa na OS por onde o app envia (a fila do app é por atividade) */
  atividadeId?: string;
}

/**
 * CHAT-2 (PR B): o aviso de uma transferência, como aparece nas duas conversas (a de origem e a de destino). O motivo
 * só vai para o escritório (é dele); `destino` é a chave da conversa para onde foi.
 */
export interface AvisoTransferencia { id: string; criadoEm: string; de: string; para: string; por: string; motivo: string | null; destino: string | null }

/**
 * O texto do aviso nesta conversa: na de origem, "Conversa passada para Financeiro" (com o atalho para abrir a de
 * destino); na de destino, "Conversa recebida de Escritório". O escritório vê também quem passou e o motivo.
 */
export function textoDoAviso(a: AvisoTransferencia, conversaAtual: string, escritorio: boolean): { texto: string; abrir: string | null } {
  const saiu = a.destino !== conversaAtual;
  const base = saiu ? `Conversa passada para ${a.para}` : `Conversa recebida de ${a.de}`;
  const extra = escritorio ? `${a.por ? ` por ${a.por}` : ""}${a.motivo ? ` · Motivo: ${a.motivo}` : ""}` : "";
  return { texto: base + extra, abrir: saiu ? a.destino : null };
}

export const NOME_ENCARREGADO = "Líder da equipe";
export const MSG_SETOR_INATIVO = "Setor inativo: a conversa fica só para leitura.";
export const MSG_SETOR_NAO_ENCONTRADO = "Setor não encontrado. Atualize a página.";
export const MSG_NAO_ATENDE = "Esta conversa é de um setor que esta pessoa não atende.";
export const MSG_SEM_ENCARREGADO = "Sem líder da equipe: a equipe deste técnico não tem líder, ou ele não está em uma equipe ativa.";
export const MSG_FORA_DA_EQUIPE = "Esta pessoa não está numa equipe liderada por este técnico.";
