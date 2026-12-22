import type { Session } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { CABECALHO_CAMINHO, destinoSemSessao } from "@/lib/acesso/sem-sessao-pagina";
import { ROTA_ATIVAR_DOIS_FATORES, ativacaoPendente } from "@/lib/acesso/dois-fatores-obrigatorio";

/**
 * A sessão do escritório numa PÁGINA (Server Component) ou server action do painel: sem sessão (ou sem usuário),
 * vai para o login e volta ao mesmo endereço depois de entrar (lib/acesso/sem-sessao-pagina). Nunca devolve null:
 * a página usa `session.user` direto, sem `!`. Antes, a sessão que expirava ou era recusada no servidor quebrava a
 * página com erro 500 (TypeError: Cannot read properties of null (reading 'user')).
 *
 * Não muda o que a página confere depois: o isolamento por `empresaId` e as permissões continuam lá.
 * Rota de API não usa isto: responde 401 (um redirect viraria HTML para quem espera JSON).
 * O portal do cliente tem a sessão dele e o login dele (lib/portal-server › requirePortalSession).
 */
export async function exigirSessao(): Promise<Session> {
  const session = await auth();
  if (!session?.user) redirect(destinoSemSessao(await caminhoPedido()));
  // O perfil passou a exigir a verificação em duas etapas e ela não está ligada: a tela de ativação, já nesta página
  // (o cookie, que o middleware lê, é regravado lá)
  if (ativacaoPendente(session.user)) redirect(ROTA_ATIVAR_DOIS_FATORES);
  return session;
}

/** O endereço que o middleware gravou nesta requisição (fora de uma requisição, como num teste: nenhum). */
async function caminhoPedido(): Promise<string | null> {
  try {
    return (await headers()).get(CABECALHO_CAMINHO);
  } catch {
    return null;
  }
}
