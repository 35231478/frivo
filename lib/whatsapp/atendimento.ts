/**
 * ATENDIMENTO WHATSAPP — as regras da tela de Atendimento (puras: sem banco, testáveis).
 *
 * RBAC (módulo "atendimento"):
 *  - ATENDER: vê as conversas SEM DONO e as SUAS; assume, responde, devolve para a fila e encerra as suas.
 *  - VER TODAS: vê as de todo mundo (o dono da empresa, o supervisor). Com "Atender" também, pode TOMAR a conversa de
 *    outra pessoa, transferir e encerrar qualquer uma. Só "Ver todas", sem "Atender", é leitura: acompanha, não escreve.
 *  - O administrador pode tudo (pode() libera ADMIN).
 *
 * "EM ATENDIMENTO POR": a conversa tem UM dono por vez. Só o dono responde — é o que acaba com a resposta dupla. Quem
 * responde uma conversa sem dono vira o dono na hora (atômico no servidor: dois ao mesmo tempo, um ganha e o outro é
 * avisado de quem assumiu). Encerrar solta o dono: se o cliente escrever de novo, a conversa volta SEM DONO para a fila.
 */
import { pode, type Permissoes } from "@/lib/permissoes";
import { soDigitos } from "./telefone";

export interface PapelAtendimento {
  usuarioId: string;
  atender: boolean;
  verTodas: boolean;
  gerenciar: boolean;
}

export function papelNoAtendimento(u: { id: string; permissoes: unknown; role?: string | null }): PapelAtendimento {
  const p = u.permissoes as Permissoes;
  return {
    usuarioId: u.id,
    atender: pode(p, "atendimento", "atender", u.role ?? undefined),
    verTodas: pode(p, "atendimento", "verTodas", u.role ?? undefined),
    gerenciar: pode(p, "atendimento", "gerenciar", u.role ?? undefined),
  };
}

/** Entra na tela (e vê a caixa) quem atende ou acompanha */
export const entraNoAtendimento = (p: PapelAtendimento) => p.atender || p.verTodas;

export interface ConversaDono {
  atendenteId: string | null;
  situacao: string;
}

/** Vê a conversa? "Ver todas": qualquer uma. "Atender": as sem dono e as suas. */
export function podeVer(p: PapelAtendimento, c: ConversaDono): boolean {
  if (p.verTodas) return true;
  return p.atender && (c.atendenteId === null || c.atendenteId === p.usuarioId);
}

/** O filtro do banco que corresponde a podeVer (a lista nunca traz o que a pessoa não pode abrir) */
export function filtroDeVisibilidade(p: PapelAtendimento): { OR?: ({ atendenteId: null } | { atendenteId: string })[] } | null {
  if (p.verTodas) return {};
  if (!p.atender) return null; // não vê nada
  return { OR: [{ atendenteId: null }, { atendenteId: p.usuarioId }] };
}

export type Acao = "responder" | "assumir" | "tomar" | "soltar" | "transferir" | "encerrar" | "reabrir";

/**
 * O que a pessoa pode fazer nesta conversa AGORA. Uma regra só para a tela (os botões) e para o servidor (a recusa).
 *  - responder: dono, ou sem dono (vira dono ao responder); conversa aberta.
 *  - assumir: sem dono.  tomar: de outra pessoa (precisa "Ver todas").
 *  - soltar (devolver à fila): o dono, ou quem vê todas.
 *  - transferir: o dono, ou quem vê todas.
 *  - encerrar: o dono, a sem dono (quem atende limpa a fila: engano, propaganda), ou quem vê todas.
 *  - reabrir: a encerrada, para quem atende (vira o dono).
 */
export function acoesPermitidas(p: PapelAtendimento, c: ConversaDono): Record<Acao, boolean> {
  const ver = podeVer(p, c);
  const aberta = c.situacao === "ABERTA";
  const minha = c.atendenteId === p.usuarioId;
  const semDono = c.atendenteId === null;
  const atende = ver && p.atender;
  return {
    responder: atende && aberta && (minha || semDono),
    assumir: atende && aberta && semDono,
    tomar: atende && aberta && !semDono && !minha && p.verTodas,
    soltar: ver && aberta && !semDono && (minha || (p.verTodas && p.atender)),
    transferir: ver && aberta && p.atender && (minha || p.verTodas),
    encerrar: ver && aberta && p.atender && (minha || semDono || p.verTodas),
    reabrir: atende && !aberta,
  };
}

/** Por que não pode responder — a frase da tela e da recusa do servidor */
export function motivoSemResposta(p: PapelAtendimento, c: ConversaDono & { atendenteNome?: string | null }): string | null {
  if (acoesPermitidas(p, c).responder) return null;
  if (!p.atender) return "Acompanha as conversas, mas não atende: falta a permissão Atendimento pelo WhatsApp › Atender.";
  if (c.situacao !== "ABERTA") return "Conversa encerrada. Reabra para responder.";
  if (c.atendenteId && c.atendenteId !== p.usuarioId) return `Em atendimento por ${c.atendenteNome ?? "outra pessoa"}: só quem atende responde.`;
  return "Sem permissão para responder esta conversa. Fale com o administrador.";
}

/* ───────── lido / não lido (por pessoa) ───────── */

/** Não lida: o cliente escreveu depois de onde esta pessoa leu (nunca leu = não lida, se o cliente já escreveu) */
export function naoLida(ultimaEntradaEm: Date | string | null, lidaAte: Date | string | null | undefined): boolean {
  if (!ultimaEntradaEm) return false;
  if (!lidaAte) return true;
  return new Date(ultimaEntradaEm).getTime() > new Date(lidaAte).getTime();
}

/* ───────── a lista ───────── */

export const FILTROS = ["abertas", "naoLidas", "minhas", "semDono", "alarmes", "encerradas"] as const;
export type Filtro = (typeof FILTROS)[number];
export const ROTULO_FILTRO: Record<Filtro, string> = {
  abertas: "Abertas", naoLidas: "Não lidas", minhas: "Minhas", semDono: "Sem atendente", alarmes: "Em alarme", encerradas: "Encerradas",
};
export const ehFiltro = (f: unknown): f is Filtro => typeof f === "string" && (FILTROS as readonly string[]).includes(f);

/** O pedaço do `where` de cada filtro ("não lidas" e "em alarme" filtram depois: as leituras da pessoa, o horário comercial) */
export function filtroDaLista(f: Filtro, usuarioId: string): Record<string, unknown> {
  switch (f) {
    case "encerradas": return { situacao: "ENCERRADA" };
    case "minhas": return { situacao: "ABERTA", atendenteId: usuarioId };
    case "semDono": return { situacao: "ABERTA", atendenteId: null };
    default: return { situacao: "ABERTA" };
  }
}

/** A busca: pelo telefone (só dígitos, 4 ou mais), pelo nome do perfil ou pelo cliente vinculado (nome ou fantasia) */
export function filtroDaBusca(busca: string | null | undefined): Record<string, unknown> | null {
  const b = (busca ?? "").trim().slice(0, 80);
  if (!b) return null;
  const d = soDigitos(b);
  const ors: Record<string, unknown>[] = [
    { nomePerfil: { contains: b, mode: "insensitive" } },
    { cliente: { OR: [{ nome: { contains: b, mode: "insensitive" } }, { nomeFantasia: { contains: b, mode: "insensitive" } }] } },
  ];
  if (d.length >= 4) ors.push({ telefone: { contains: d } });
  return { OR: ors };
}

/** O nome da conversa na lista: o nome do perfil do WhatsApp ou o telefone formatado */
export function tituloDaConversa(c: { nomePerfil: string | null; telefoneFormatado: string }): string {
  return c.nomePerfil?.trim() || c.telefoneFormatado;
}

/** Hora curta da lista: hoje "14:05", ontem "ontem", nesta semana o dia, antes "dd/mm" (fuso de São Paulo) */
export function horaCurta(quando: Date | string | null, agora: Date = new Date()): string {
  if (!quando) return "";
  const d = new Date(quando);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(d);
  const dia = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(x);
  const hoje = dia(agora);
  if (dia(d) === hoje) return fmt({ hour: "2-digit", minute: "2-digit" });
  const ontem = dia(new Date(agora.getTime() - 86_400_000));
  if (dia(d) === ontem) return "ontem";
  if (agora.getTime() - d.getTime() < 6 * 86_400_000) return fmt({ weekday: "short" }).replace(".", "");
  return fmt({ day: "2-digit", month: "2-digit" });
}
