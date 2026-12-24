/**
 * Acesso e contador, PR 4: o CONVITE DO CONTADOR (Configurações › Contador). A regra pura, sem banco: a tela e o
 * servidor usam a mesma.
 *
 * O contador entra com o perfil somente leitura (tipo CONTADOR; lib/acesso/somente-leitura), pelo MESMO convite de
 * acesso do resto do Frivo (lib/acesso/convite-acesso): o login nasce com uma senha aleatória e a própria pessoa cria a
 * dela pelo link de uso único (72 h). Ninguém digita nem repassa senha.
 *
 * Limite: no máximo LIMITE_CONTADORES contadores por empresa. Ocupa vaga todo login ATIVO com um perfil do tipo
 * Contador: quem já entra e quem tem convite enviado (ou vencido, ainda à espera da senha). Revogado (login inativo) não
 * ocupa vaga. O limite vale aqui e também em Configurações › Usuários (dar um perfil Contador a alguém, reativar).
 */
import type { EstadoConvite, SituacaoAcesso } from "@/lib/acesso/convite-estado";

export const LIMITE_CONTADORES = 2;

export const MSG_LIMITE_CONTADORES =
  `A empresa já tem ${LIMITE_CONTADORES} contadores com acesso (contam os ativos e os convites pendentes). Revogue um para convidar outro.`;
export const MSG_JA_E_CONTADOR = "Este e-mail já é de um contador desta empresa: use Reenviar convite na lista.";
/** O e-mail de login é único no Frivo inteiro: quem atende mais de uma empresa usa um e-mail em cada uma */
export const MSG_CONTADOR_DE_OUTRA_EMPRESA = "Este e-mail já é login em outra empresa do Frivo. Quem atende mais de uma empresa usa um e-mail para cada uma.";
export const MSG_LOGIN_DE_OUTRO_PERFIL =
  "Este e-mail já é login de um usuário desta empresa com outro perfil. Para ele virar contador, troque o perfil em Configurações › Usuários.";
export const MSG_NAO_E_CONTADOR = "Este usuário não é um contador desta empresa.";
export const REGRA_DO_LIMITE = "Contam os ativos e os convites pendentes. Revogado não conta.";

/** Nome e descrição do perfil que nasce no primeiro convite, se a empresa ainda não tem um perfil do tipo Contador */
export const PERFIL_CONTADOR_PADRAO = {
  nome: "Contador",
  descricao: "Consulta o financeiro e o fiscal (somente leitura)",
  /**
   * Decisão do Edione (22/12): o perfil Contador nasce exigindo a verificação em duas etapas. Vale para o perfil criado
   * daqui em diante (no convite ou em Perfis de acesso); o que já existe fica como está.
   */
  exigirDoisFatores: true,
} as const;

/** Ocupa vaga no limite: o login ativo (o revogado fica inativo) */
export const ocupaVaga = (login: { ativo: boolean }) => login.ativo;

export interface SituacaoDoLimite { limite: number; usados: number; cheio: boolean }
export function situacaoDoLimite(usados: number, limite = LIMITE_CONTADORES): SituacaoDoLimite {
  return { limite, usados, cheio: usados >= limite };
}

/** O contador como a tela mostra: ativo, pendente (convite enviado ou vencido) ou revogado */
export type SituacaoContador = "ATIVO" | "PENDENTE" | "EXPIRADO" | "REVOGADO";

export function situacaoDoContador(acesso: Pick<EstadoConvite, "situacao">): SituacaoContador {
  const s: SituacaoAcesso = acesso.situacao;
  if (s === "ATIVO") return "ATIVO";
  if (s === "CONVITE_ENVIADO") return "PENDENTE";
  if (s === "CONVITE_EXPIRADO") return "EXPIRADO";
  return "REVOGADO"; // SEM_ACESSO (convite cancelado) e BLOQUEADO (login inativo)
}

export const ROTULO_SITUACAO_CONTADOR: Record<SituacaoContador, string> = {
  ATIVO: "Ativo",
  PENDENTE: "Convite pendente",
  EXPIRADO: "Convite expirado",
  REVOGADO: "Revogado",
};

/** O que cada linha oferece: reenviar só para quem nunca criou a senha; revogar enquanto tem acesso */
export function acoesDoContador(c: { situacao: SituacaoContador; podeConvidar: boolean }) {
  const comAcesso = c.situacao !== "REVOGADO";
  return { reenviar: comAcesso && c.situacao !== "ATIVO" && c.podeConvidar, revogar: comAcesso };
}
