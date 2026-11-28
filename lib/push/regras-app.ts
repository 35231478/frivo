/**
 * NOTIFICAÇÕES DO COLABORADOR DEFINIDAS PELA GESTÃO — regras PURAS (servidor, aparelho, Configurações e testes).
 *
 * Para cada aviso do app do técnico, a empresa escolhe um de três estados (Equipes › App do colaborador):
 *  - OBRIGATORIO: o técnico vê ligado e travado ("Definido pela empresa"); o servidor envia mesmo que haja uma
 *    preferência antiga desligada no banco;
 *  - OPCIONAL: o técnico escolhe (como antes);
 *  - DESLIGADO: não existe para ninguém (não aparece e o servidor nunca envia).
 * Vale para quem está no MODO TÉCNICO (o app do colaborador). O escritório segue com as preferências dele (Meu perfil).
 * Empresa que nunca configurou: o padrão abaixo, pelo código (a coluna nula = o padrão; nenhum UPDATE).
 *
 * O que o sistema não consegue impedir (negar a permissão no celular, não instalar o app) é DETECTADO e AVISADO:
 * colaborador com aviso obrigatório e sem inscrição válida aparece para a gestão (Pendências e Colaboradores) e o
 * próprio app mostra o cartão fixo "Ative as notificações: exigido pela empresa". Nunca trava o trabalho.
 */
import type { TipoPush } from "@/lib/push/tipos";

export type RegraAviso = "OBRIGATORIO" | "OPCIONAL" | "DESLIGADO";
export const REGRAS: readonly RegraAviso[] = ["OBRIGATORIO", "OPCIONAL", "DESLIGADO"];
export const ROTULO_REGRA: Record<RegraAviso, string> = { OBRIGATORIO: "Obrigatório", OPCIONAL: "Opcional", DESLIGADO: "Desligado" };

/** Os avisos do app do colaborador (a ordem é a da tela) */
export const TIPOS_DO_APP = ["OS_NOVA", "OS_REAGENDADA", "OS_CANCELADA", "ATIVIDADE_ESQUECIDA", "OS_COMENTARIO", "ACEITE", "DESPESA"] as const satisfies readonly TipoPush[];
export type TipoApp = (typeof TIPOS_DO_APP)[number];
export type RegrasApp = Record<TipoApp, RegraAviso>;

/** O padrão ao nascer (e de quem nunca configurou) */
export const REGRAS_PADRAO: RegrasApp = {
  OS_NOVA: "OBRIGATORIO", OS_REAGENDADA: "OBRIGATORIO", OS_CANCELADA: "OBRIGATORIO", ATIVIDADE_ESQUECIDA: "OBRIGATORIO",
  OS_COMENTARIO: "OBRIGATORIO", ACEITE: "OPCIONAL", DESPESA: "OPCIONAL",
};

/** O nome de cada aviso na tela da GESTÃO (a do app fala com o técnico: "Nova OS para você") */
export const ROTULO_NA_GESTAO: Record<TipoApp, string> = {
  OS_NOVA: "Nova OS atribuída ao técnico", OS_REAGENDADA: "OS reagendada", OS_CANCELADA: "OS cancelada",
  ATIVIDADE_ESQUECIDA: "Atividade esquecida em andamento", OS_COMENTARIO: "Mensagem nova no chat",
  ACEITE: "Ressalva, comentário ou nota baixa no aceite", DESPESA: "Despesas de campo (aprovada ou recusada)",
};

export const TEXTO_DEFINIDO = "Definido pela empresa";
export const TEXTO_EXIGIDAS = "Notificações exigidas pela empresa";

export const ehTipoDoApp = (t: string): t is TipoApp => (TIPOS_DO_APP as readonly string[]).includes(t);

/** O que veio do banco ou da tela, sem confiar: só tipos do app e só os 3 estados; o resto vale o padrão. */
export function lerRegrasApp(valor: unknown): RegrasApp {
  const r: RegrasApp = { ...REGRAS_PADRAO };
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return r;
  for (const t of TIPOS_DO_APP) {
    const v = (valor as Record<string, unknown>)[t];
    if (typeof v === "string" && (REGRAS as readonly string[]).includes(v)) r[t] = v as RegraAviso;
  }
  return r;
}

export const temObrigatorio = (r: RegrasApp) => TIPOS_DO_APP.some((t) => r[t] === "OBRIGATORIO");

/**
 * A regra da empresa vale para este destinatário e este tipo? null = não se aplica (escritório, ou tipo que não é do
 * app): vale a preferência pessoal de sempre.
 */
export function regraPara(restrito: boolean, regras: RegrasApp | null | undefined, tipo: TipoPush): RegraAviso | null {
  if (!restrito || !regras || !ehTipoDoApp(tipo)) return null;
  return regras[tipo];
}

/** O ligado de um tipo para quem recebe: obrigatório sempre; desligado nunca; opcional (ou sem regra), a preferência. */
export function ligadoComRegra(regra: RegraAviso | null, preferenciaLigada: boolean): boolean {
  if (regra === "OBRIGATORIO") return true;
  if (regra === "DESLIGADO") return false;
  return preferenciaLigada;
}

/* ───────── a inscrição de push do aparelho ───────── */

/** Recusas definitivas do serviço de push: a inscrição não recebe mais nada */
const RECUSA_DEFINITIVA = [403, 404, 410];
/** Falhas seguidas (rede, 5xx) a partir das quais a inscrição já não conta como funcionando */
export const FALHAS_SEM_VALER = 5;

/** A inscrição de um aparelho ainda recebe? (removida = não existe mais; recusada de vez ou falhando sempre = não) */
export function inscricaoValida(s: { ultimoStatus: number | null; falhas: number }): boolean {
  if (s.ultimoStatus != null && RECUSA_DEFINITIVA.includes(s.ultimoStatus)) return false;
  return s.falhas < FALHAS_SEM_VALER;
}

/**
 * Há quantos dias este colaborador está sem notificações no celular: desde a última notificação que chegou a um
 * aparelho dele (ou, se nunca chegou nenhuma, desde que o usuário existe). Dias inteiros, nunca negativo.
 */
export function diasSemNotificacao(p: { ultimaEntrega: Date | null; usuarioDesde: Date; agora: Date }): number {
  const desde = p.ultimaEntrega && p.ultimaEntrega > p.usuarioDesde ? p.ultimaEntrega : p.usuarioDesde;
  return Math.max(0, Math.floor((p.agora.getTime() - desde.getTime()) / 86_400_000));
}

export function textoSemNotificacoes(dias: number): string {
  return dias === 0 ? "Sem notificações no celular desde hoje" : dias === 1 ? "Sem notificações no celular há 1 dia" : `Sem notificações no celular há ${dias} dias`;
}
