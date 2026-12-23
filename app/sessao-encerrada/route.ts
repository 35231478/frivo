import { NextRequest, NextResponse } from "next/server";
import { apagarCookiesDaSessao } from "@/lib/acesso/cookie-sessao";
import { lerTokenDoPedido } from "@/lib/acesso/sessao-cookie";
import { motivoDoToken } from "@/lib/sessao-ativa";
import { caminhoLocal } from "@/lib/acesso/sem-sessao-pagina";

/**
 * Sessão encerrada (usuário inativado, empresa inativa, senha trocada, outro aparelho no app de campo):
 * apaga o cookie da sessão do painel e manda para o login com `?sessao=encerrada` (e o motivo, quando é
 * o outro aparelho, para a mensagem).
 *
 * O cookie é apagado com os atributos do Auth.js — `Secure` no nome `__Secure-` —, todos os pedaços. Antes
 * ia sem `Secure`, o navegador recusava, o cookie ficava e o middleware fazia /login → /dashboard →
 * /sessao-encerrada → /login em loop (ERR_TOO_MANY_REDIRECTS). O `?sessao=encerrada` também trava o
 * ciclo no middleware (lib/acesso/cookie-sessao › loginAposEncerrar).
 *
 * `callbackUrl` (só caminho local) segue para o login: a página que pediu a sessão (lib/acesso/exigir-sessao › exigirSessao)
 * volta a abrir depois de entrar.
 */
export async function GET(req: NextRequest) {
  const destino = new URL("/login", req.url);
  destino.searchParams.set("sessao", "encerrada");
  const voltarPara = caminhoLocal(req.nextUrl.searchParams.get("callbackUrl"));
  if (voltarPara) destino.searchParams.set("callbackUrl", voltarPara);
  const lido = await lerTokenDoPedido(req);
  const motivo = await motivoDoToken(lido?.token ?? null);
  // A mensagem do login: o outro aparelho do app de campo, ou o perfil que passou a exigir a verificação em duas etapas
  if (motivo === "outro-aparelho" || motivo === "dois-fatores" || motivo === "conta-encerrando") destino.searchParams.set("motivo", motivo);
  // O perfil passou a ser somente leitura (o Contador) depois do login: entrar de novo traz o acesso novo
  if (motivo === "somente-leitura") destino.searchParams.set("motivo", "acesso-mudou");
  const res = NextResponse.redirect(destino);
  apagarCookiesDaSessao(res, req.cookies.getAll().map((c) => c.name));
  return res;
}
