/**
 * CONVITE DE ACESSO — a regra pura (sem banco), usada pelo servidor e pela tela.
 *
 * Um jeito só de dar acesso a alguém (Acesso ao app do colaborador e Configurações › Usuários): o Frivo manda um
 * LINK de uso único (72 h) e a própria pessoa cria a senha em /definir-senha. Ninguém digita nem repassa senha.
 *
 * Situação do acesso, do ponto de vista de quem administra:
 *  - SEM_ACESSO       nenhum login; ou um login que nunca ganhou senha e teve o convite cancelado (fica inativo);
 *  - CONVITE_ENVIADO  há um convite valendo (quando, por quem, expira em);
 *  - CONVITE_EXPIRADO o convite venceu e a pessoa ainda não criou a senha;
 *  - ATIVO            o login entra (a pessoa já tem a senha dela);
 *  - BLOQUEADO        o login tem senha mas está inativo (não entra).
 */
export const VALIDADE_CONVITE_HORAS = 72;

export type SituacaoAcesso = "SEM_ACESSO" | "CONVITE_ENVIADO" | "CONVITE_EXPIRADO" | "ATIVO" | "BLOQUEADO";

/** Como um convite terminou (convites_acesso.encerrado_motivo) */
export type MotivoEncerramento = "USADO" | "SUBSTITUIDO" | "CANCELADO" | "BLOQUEADO" | "SENHA_MANUAL" | "SENHA_DEFINIDA";
/** Motivos em que a pessoa passou a ter uma senha (pelo link, pelo "Esqueci minha senha" ou pela senha manual) */
const MOTIVOS_COM_SENHA: readonly string[] = ["USADO", "SENHA_DEFINIDA", "SENHA_MANUAL"];

export interface ConviteResumo {
  criadoEm: Date | string;
  expiraEm: Date | string;
  encerradoEm: Date | string | null;
  encerradoMotivo: string | null;
  emailEnviado: boolean;
  enviadoPorNome?: string | null;
}

export interface LoginResumo { ativo: boolean; ultimoAcesso: Date | string | null }

const ms = (d: Date | string) => new Date(d).getTime();

/** O convite ainda abre o link? (não encerrado e dentro da validade) */
export const conviteValendo = (c: Pick<ConviteResumo, "encerradoEm" | "expiraEm">, agora = Date.now()) =>
  !c.encerradoEm && ms(c.expiraEm) > agora;

/**
 * A pessoa ainda NÃO tem senha própria: nunca entrou, foi convidada e nenhum convite terminou com senha criada.
 * Login antigo (criado antes do convite, com a senha digitada pelo gestor) não tem convite: conta como "tem senha".
 */
export function aguardandoSenha(login: LoginResumo, convites: Pick<ConviteResumo, "encerradoMotivo">[]): boolean {
  if (login.ultimoAcesso) return false;
  if (!convites.length) return false;
  return !convites.some((c) => c.encerradoMotivo != null && MOTIVOS_COM_SENHA.includes(c.encerradoMotivo));
}

/** Motivos em que a PRÓPRIA pessoa criou a senha (pelo link do convite ou pelo "Esqueci minha senha") */
const MOTIVOS_SENHA_PROPRIA: readonly string[] = ["USADO", "SENHA_DEFINIDA"];

/**
 * O link do convite só volta para quem convida enquanto a pessoa nunca entrou E nunca criou a senha dela — senão quem
 * convida poderia trocar a senha de outra pessoa e entrar no lugar dela. (Senha manual do gestor não conta: ele já a sabia.)
 */
export const podeReceberLink = (login: LoginResumo | null, convites: Pick<ConviteResumo, "encerradoMotivo">[] = []) =>
  !login || (!login.ultimoAcesso && !convites.some((c) => c.encerradoMotivo != null && MOTIVOS_SENHA_PROPRIA.includes(c.encerradoMotivo)));

export interface EstadoConvite {
  situacao: SituacaoAcesso;
  /** O convite mais recente (o que vale, ou o que venceu) — quando, por quem, até quando */
  convite: { enviadoEm: string; enviadoPor: string | null; expiraEm: string; emailEnviado: boolean } | null;
  /** Pode (re)enviar convite / copiar link: a pessoa nunca entrou */
  podeConvidar: boolean;
}

/** Junta login + convites (mais recente primeiro ou não — ordena aqui) na situação que a tela mostra. */
export function situacaoDoAcesso(login: LoginResumo | null, convites: ConviteResumo[], agora = Date.now()): EstadoConvite {
  const ordenados = [...convites].sort((a, b) => ms(b.criadoEm) - ms(a.criadoEm));
  const ultimo = ordenados[0] ?? null;
  const resumo = (c: ConviteResumo | null) => c && {
    enviadoEm: new Date(c.criadoEm).toISOString(), enviadoPor: c.enviadoPorNome ?? null,
    expiraEm: new Date(c.expiraEm).toISOString(), emailEnviado: c.emailEnviado,
  };
  if (!login) return { situacao: "SEM_ACESSO", convite: null, podeConvidar: true };
  const podeConvidar = podeReceberLink(login, ordenados);
  const aguardando = aguardandoSenha(login, ordenados);
  if (!login.ativo) return { situacao: aguardando ? "SEM_ACESSO" : "BLOQUEADO", convite: null, podeConvidar };
  const valendo = ordenados.find((c) => conviteValendo(c, agora));
  if (valendo) return { situacao: "CONVITE_ENVIADO", convite: resumo(valendo), podeConvidar };
  if (aguardando) return { situacao: "CONVITE_EXPIRADO", convite: resumo(ultimo), podeConvidar };
  return { situacao: "ATIVO", convite: null, podeConvidar };
}

export const ROTULO_SITUACAO: Record<SituacaoAcesso, string> = {
  SEM_ACESSO: "Sem acesso",
  CONVITE_ENVIADO: "Convite enviado",
  CONVITE_EXPIRADO: "Convite expirado",
  ATIVO: "Ativo",
  BLOQUEADO: "Bloqueado",
};

/**
 * QA-03: o rótulo que a pessoa vê. Convite valendo cujo e-mail não saiu (empresa sem e-mail configurado, falha no envio
 * ou "só o link") é "Convite criado" — "Convite enviado" só quando o e-mail foi mesmo.
 */
export function rotuloDaSituacao(e: { situacao: SituacaoAcesso; convite?: { emailEnviado?: boolean } | null }): string {
  if (e.situacao === "CONVITE_ENVIADO" && e.convite && !e.convite.emailEnviado) return "Convite criado";
  return ROTULO_SITUACAO[e.situacao];
}

/** O texto do WhatsApp (e do "Copiar link"): o link e a validade — NUNCA uma senha. */
export function mensagemDoConvite(d: { nome: string; empresa?: string | null; link: string; expiraEm: Date | string }): string {
  const primeiro = d.nome.trim().split(/\s+/)[0] || d.nome;
  const validade = new Date(d.expiraEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return `Olá, ${primeiro}! Você recebeu acesso ao Frivo${d.empresa ? ` da ${d.empresa}` : ""}.\n` +
    `Crie a sua senha por este link (pessoal, só funciona uma vez, vale até ${validade}):\n${d.link}`;
}
