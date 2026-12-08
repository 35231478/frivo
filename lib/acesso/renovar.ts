/**
 * "Renovar o acesso e voltar": quem ganhou acesso depois do login foi barrado pelo portão do middleware, que só lê o
 * COOKIE (o acesso antigo). /api/acesso/renovar pede a sessão ao Auth.js (que regrava o cookie com o acesso do
 * cadastro de agora) e responde com um redirecionamento que já leva o cookie novo — o navegador grava o cookie antes de
 * seguir o redirecionamento. Antes, a página buscava /api/auth/session e só então navegava: no Safari (WebKit) a
 * navegação podia sair com o cookie velho e ser barrada de novo.
 *
 * Regra pura (sem banco, sem Node): para onde vai a pessoa com a sessão de agora. Nunca devolve um destino que o
 * portão barraria — barrado de novo, vai para a recusa SEM o endereço de volta (sem laço).
 */
import { portaoBarra, rotaInternaSegura, type Permissoes } from "@/lib/permissoes";
import { destinoModoTecnico, emModoTecnico } from "@/lib/tecnico/modo";
import { ROTA_INICIO } from "@/lib/inicio/rota";

export const ROTA_RENOVAR_ACESSO = "/api/acesso/renovar";
/**
 * Marca de curta duração gravada pela rota: se, mesmo assim, o portão barrar de novo (o navegador recusou o cookie),
 * a página que mandaria renovar não manda outra vez — a pessoa vê a recusa, não um laço.
 */
export const COOKIE_RENOVOU = "frivo-renovou";
export const RENOVOU_SEG = 20;

export interface UsuarioDaSessao { role?: string | null; permissoes?: Permissoes | null; tecnicoId?: string | null }

/** O endereço que regrava o cookie e leva a pessoa a `destino`. */
export const rotaRenovarAcesso = (destino: string) => `${ROTA_RENOVAR_ACESSO}?de=${encodeURIComponent(destino)}`;

export function destinoAposRenovar(de: string | null | undefined, usuario: UsuarioDaSessao | null | undefined): string {
  if (!usuario) return "/sessao-encerrada";
  const destino = rotaInternaSegura(de) ?? ROTA_INICIO;
  const caminho = destino.split("?")[0];
  if (emModoTecnico(usuario)) {
    const doApp = destinoModoTecnico(caminho);
    if (doApp) return doApp;
  }
  if (portaoBarra(caminho, usuario.permissoes, usuario.role ?? undefined)) return "/sem-permissao";
  return destino;
}

/**
 * App do técnico aberto pelo portão com o endereço pedido (`de`): se o acesso de AGORA já não é o do modo técnico (a
 * pessoa ganhou acesso ao escritório depois do login), o endereço que renova o cookie e volta para lá; senão, null
 * (o app abre com o aviso de sempre). Decidido na página (servidor), antes do app: nada no aparelho compete com a volta.
 */
export function renovarDoApp(de: string | null | undefined, usuario: UsuarioDaSessao, jaRenovou: boolean): string | null {
  const destino = rotaInternaSegura(de);
  if (!destino || jaRenovou || emModoTecnico(usuario)) return null;
  return rotaRenovarAcesso(destino);
}
