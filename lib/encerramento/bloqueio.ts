/**
 * Conta em encerramento (lib/encerramento): o que o administrador ainda faz. Regra pura e segura para o Edge.
 *
 * A empresa está inativa, e só o administrador entra (lib/sessao-ativa). O token dele leva `contaEncerrando`, e o
 * middleware recusa todo pedido que grava, menos o que é da própria conta, a exportação dos dados e reativar. Token sem a
 * marca não vale: quem confirmou o encerramento tem o cookie regravado na hora, e os outros entram de novo.
 */
import { FORMULARIO_DE_GRAVACAO, LIBERADOS_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";

export const MENSAGEM_CONTA_ENCERRANDO = "Conta em encerramento, somente leitura. Reative a conta para alterar os dados.";

export const LIBERADOS_ENCERRANDO = [...LIBERADOS_SOMENTE_LEITURA, "/api/configuracoes/exportar-dados", "/api/configuracoes/encerrar-conta"] as const;

const METODOS_DE_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);
const sob = (pathname: string, r: string) => pathname === r || pathname.startsWith(`${r}/`);

export const contaEncerrandoNoToken = (user: unknown): boolean =>
  !!user && typeof user === "object" && (user as { contaEncerrando?: unknown }).contaEncerrando === true;

/** null = segue; "grava" = recusar com 403; "formulario" = tela que só serve para gravar (Nova, Editar, Importar) */
export function decisaoContaEncerrando(pathname: string, metodo: string, user: unknown): { tipo: "grava"; api: boolean } | { tipo: "formulario" } | null {
  if (!contaEncerrandoNoToken(user)) return null;
  const api = pathname === "/api" || pathname.startsWith("/api/");
  if (!METODOS_DE_LEITURA.has(metodo.toUpperCase())) return LIBERADOS_ENCERRANDO.some((r) => sob(pathname, r)) ? null : { tipo: "grava", api };
  return !api && FORMULARIO_DE_GRAVACAO.test(pathname) ? { tipo: "formulario" } : null;
}
