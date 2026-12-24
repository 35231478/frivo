/**
 * Acesso e contador, PR 3: acesso SOMENTE LEITURA (hoje, o perfil Contador: lib/permissoes › TIPOS_SOMENTE_LEITURA).
 *
 * As permissões que abrem as telas do financeiro ("Contas a receber", "Fluxo de caixa", "Fiscal") abrem também as
 * gravações delas. O que torna o contador somente leitura é esta camada, que vale para TODAS as rotas sem depender de
 * cada uma lembrar de conferir:
 *  - o login põe `somenteLeitura` no token, a partir do TIPO do perfil (lib/auth, lib/acesso/acesso-atual);
 *  - o middleware recusa (403) todo pedido que grava (POST, PUT, PATCH, DELETE) de quem está em somente leitura,
 *    exceto o que é da própria conta (dados, foto, senha, verificação em duas etapas, avisos lidos, push, preferências);
 *  - as telas de configuração não abrem (o contador consulta o financeiro, não o configura);
 *  - o token sem a marca de alguém que AGORA é somente leitura (o perfil mudou depois do login) não vale mais: a sessão
 *    acaba e a pessoa entra de novo, já com a marca (lib/sessao-ativa › motivoDoEncerramento). Assim o middleware, que
 *    só lê o cookie, nunca fica com a marca desatualizada a favor de quem grava.
 *
 * Regra pura e segura para o Edge: sem banco.
 */

export const MENSAGEM_SOMENTE_LEITURA = "Acesso somente leitura: o contador consulta, mas não altera nada.";

/** Métodos que só leem. Qualquer outro grava. */
const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * O que a própria pessoa muda mesmo em somente leitura: a conta dela (Meu perfil: dados, foto, senha e a verificação em
 * duas etapas), os avisos que ela já leu ou dispensou, o push do aparelho dela e as preferências da tela dela.
 * Também o relatório pedido por escrito: só procura no catálogo o que o perfil já abre e devolve o endereço.
 * Sair é /api/auth, que o middleware nem intercepta.
 */
export const LIBERADOS_SOMENTE_LEITURA = ["/api/perfil", "/api/alertas/lidos", "/api/alertas/dispensados", "/api/notificacoes", "/api/recentes", "/api/push", "/api/preferencias", "/api/ia/alertas", "/api/ia/relatorio"] as const;

/** Telas de configuração: não abrem em somente leitura (a página manda para /sem-permissao). */
export const CONFIGURACAO_FORA_DA_LEITURA = ["/configuracoes", "/perfis-acesso", "/financeiro/fiscal"] as const;

/**
 * Telas que só servem para gravar: Nova, Novo, Importar e Editar. O botão que leva a elas já some em somente leitura,
 * mas pelo endereço direto (ou por um link de outra tela) o formulário abria inteiro e só o Salvar dava 403. Agora não
 * abrem: vão para /sem-permissao, como as de configuração.
 */
export const FORMULARIO_DE_GRAVACAO = /\/(nova|novo|importar|editar)(\/|$)/;

const sob = (pathname: string, r: string) => pathname === r || pathname.startsWith(`${r}/`);

export function emSomenteLeitura(user: unknown): boolean {
  return !!user && typeof user === "object" && (user as { somenteLeitura?: unknown }).somenteLeitura === true;
}

export type DecisaoSomenteLeitura = { tipo: "grava"; api: boolean } | { tipo: "configuracao" } | { tipo: "formulario" } | null;

/**
 * O que fazer com o pedido de quem está em somente leitura (null = segue normalmente):
 *  - "grava": recusar com 403 (API em JSON; página, que só seria um POST de server action, em texto);
 *  - "configuracao": a tela de configuração, mandar para /sem-permissao.
 * Rotas públicas não chegam aqui (o middleware só chama para quem está logado fora delas).
 */
export function decisaoSomenteLeitura(pathname: string, metodo: string, user: unknown): DecisaoSomenteLeitura {
  if (!emSomenteLeitura(user)) return null;
  const api = pathname === "/api" || pathname.startsWith("/api/");
  if (!METODOS_DE_LEITURA.has(metodo.toUpperCase())) {
    if (LIBERADOS_SOMENTE_LEITURA.some((r) => sob(pathname, r))) return null;
    return { tipo: "grava", api };
  }
  if (!api && CONFIGURACAO_FORA_DA_LEITURA.some((r) => sob(pathname, r))) return { tipo: "configuracao" };
  if (!api && FORMULARIO_DE_GRAVACAO.test(pathname)) return { tipo: "formulario" };
  return null;
}
