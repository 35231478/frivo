import { decode } from "next-auth/jwt";

export const COOKIE_DA_SESSAO = "authjs.session-token";

/**
 * O cookie da sessão que a resposta gravou, pronto para o cabeçalho `cookie`: um só ou em pedaços (.0, .1…), como o
 * Auth.js divide acima de 4 KB. `setCookie`: a 1ª linha gravada ou, se nada foi gravado, a que apaga.
 */
export function cookieGravado(res: Response): { cookie: string; setCookie: string } {
  const linhas = res.headers.getSetCookie().filter((x) => /^authjs\.session-token(\.\d+)?=/.test(x));
  const cheias = linhas.filter((x) => !/^[^=]+=;/.test(x));
  return { cookie: cheias.map((x) => x.split(";")[0]).join("; "), setCookie: cheias[0] ?? linhas.find((x) => x.startsWith(`${COOKIE_DA_SESSAO}=`)) ?? linhas[0] ?? "" };
}

/** O token de dentro do cookie (os pedaços juntos, na ordem) */
export const tokenDoCookie = async (cookie: string, segredo: string) =>
  cookie ? decode({ token: cookie.split("; ").map((c) => c.slice(c.indexOf("=") + 1)).join(""), secret: segredo, salt: COOKIE_DA_SESSAO }) : null;
