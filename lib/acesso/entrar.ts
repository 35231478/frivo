/**
 * Entrar com e-mail e senha (login, convite e "Esqueci minha senha"), com o celular na rua: a MESMA conversa com o
 * servidor do `signIn("credentials", { redirect: false })` do next-auth, com prazo e sem sair da página.
 *
 * O `signIn` do next-auth começa perguntando a lista de entradas ao servidor; sem resposta, ele troca a página por
 * /api/auth/error (sem sinal, a tela de erro do navegador; com sinal de volta, uma página em inglês). Aqui a falta de
 * conexão vira `SemConexao`, e a tela continua onde estava, com o que foi digitado.
 */
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";

export class SemConexao extends Error {
  constructor() { super("Sem conexão. Tente de novo."); this.name = "SemConexao"; }
}

/** `error` vazio = entrou; `code` diz o motivo que o servidor informou (bloqueio, verificação em duas etapas) */
export interface ResultadoEntrada { error?: string; code?: string }

export async function entrarComSenha(dados: { email: string; senha: string; lembrar: string; codigo?: string }): Promise<ResultadoEntrada> {
  let url: string;
  try {
    const { csrfToken } = await buscarComPrazo("/api/auth/csrf", { cache: "no-store" }).then((r) => r.json()) as { csrfToken: string };
    const r = await buscarComPrazo("/api/auth/callback/credentials", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
      body: new URLSearchParams({ ...dados, csrfToken, callbackUrl: window.location.href }),
    });
    url = ((await r.json()) as { url: string }).url;
  } catch {
    throw new SemConexao();
  }
  const p = new URL(url, window.location.href).searchParams;
  return { error: p.get("error") ?? undefined, code: p.get("code") ?? undefined };
}
