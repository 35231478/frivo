/**
 * Verificação em duas etapas EXIGIDA pelo perfil de acesso (Configurações › Perfis de acesso › "Exigir verificação
 * em duas etapas"). Quem tem um perfil assim e ainda não ligou o 2FA só usa o sistema depois de ligar.
 *
 * A marca (`ativarDoisFatores`) é do cadastro de AGORA (lib/sessao-ativa): ligar a exigência no perfil (ou o
 * administrador zerar o 2FA de quem tem um perfil assim) vale na requisição seguinte de quem já estava logado: o cookie
 * sem a marca encerra a sessão (o middleware só lê o cookie), e o login seguinte já leva à ativação. Ligar o 2FA tira a
 * marca (a rota regrava o cookie na hora).
 *
 * Regra pura e segura para o Edge (o middleware a usa), como a troca de senha obrigatória (lib/acesso/troca-obrigatoria):
 *  - enquanto a marca estiver ligada, só abrem a tela de ativação e a rota do 2FA (sair é /api/auth, que o
 *    middleware nem intercepta);
 *  - página pedida → vai para a tela de ativação; API pedida → 403 com a mensagem (nada é feito).
 */
export const ROTA_ATIVAR_DOIS_FATORES = "/ativar-dois-fatores";
/** A ativação em si: a mesma rota de Meu perfil › Segurança (senha, QR code, 1º código, códigos de recuperação) */
export const API_DOIS_FATORES = "/api/perfil/dois-fatores";
export const MENSAGEM_DOIS_FATORES_PENDENTE = "O seu perfil de acesso exige a verificação em duas etapas. Ligue-a para continuar.";
export const MENSAGEM_DESATIVAR_EXIGIDO = "O seu perfil de acesso exige a verificação em duas etapas: ela não pode ser desligada.";

/** Caminhos que abrem com a ativação pendente (o caminho exato ou abaixo dele). */
const LIBERADOS = [ROTA_ATIVAR_DOIS_FATORES, API_DOIS_FATORES, "/sessao-encerrada"] as const;

/** O 2FA da pessoa está ligado (segredo confirmado com o 1º código)? */
export const doisFatoresLigado = (u: { totpSegredo: string | null; totpAtivadoEm: Date | null }) => !!(u.totpSegredo && u.totpAtivadoEm);

/** O perfil (ativo) exige a verificação em duas etapas? Sem perfil (administrador) ou perfil inativo: não. */
export const perfilExigeDoisFatores = (perfil: { ativo?: boolean | null; exigirDoisFatores?: boolean | null } | null | undefined) =>
  !!perfil && perfil.ativo !== false && perfil.exigirDoisFatores === true;

/** A marca do token: o perfil exige e a pessoa ainda não ligou */
export function precisaAtivarDoisFatores(u: {
  totpSegredo: string | null; totpAtivadoEm: Date | null;
  perfilAcesso?: { ativo?: boolean | null; exigirDoisFatores?: boolean | null } | null;
}): boolean {
  return perfilExigeDoisFatores(u.perfilAcesso) && !doisFatoresLigado(u);
}

export function ativacaoPendente(user: unknown): boolean {
  return !!user && typeof user === "object" && (user as { ativarDoisFatores?: unknown }).ativarDoisFatores === true;
}

export type DecisaoDoisFatores = { tipo: "api" } | { tipo: "pagina"; destino: string } | null;

/**
 * O que fazer com o pedido de quem ainda precisa ligar o 2FA (null = segue normalmente).
 * Rotas públicas não chegam aqui (o middleware só chama para quem está logado fora delas).
 */
export function decisaoDoisFatores(pathname: string, user: unknown): DecisaoDoisFatores {
  if (!ativacaoPendente(user)) return null;
  if (LIBERADOS.some((r) => pathname === r || pathname.startsWith(`${r}/`))) return null;
  if (pathname === "/api" || pathname.startsWith("/api/")) return { tipo: "api" };
  return { tipo: "pagina", destino: ROTA_ATIVAR_DOIS_FATORES };
}
