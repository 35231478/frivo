import { prisma } from "@/lib/prisma";
import { codigoDaSessao, comSessaoEncerrada } from "@/lib/acesso/sessoes-encerradas";

/**
 * SEG-15: o evento `signOut` do Auth.js (o "Sair" do sistema, do app do colaborador e do portal) grava o código
 * deste login no cadastro; a partir daí o servidor recusa o token (lib/acesso/sessoes-encerradas). O cookie já é
 * apagado pelo próprio Auth.js; isto cobre a cópia do token que tenha ficado em outro lugar.
 *
 * Nunca impede o "Sair": uma falha de banco fica no log e a pessoa sai do mesmo jeito (o cookie é apagado).
 */
type TokenDoSair = { id?: unknown; sa?: unknown; sid?: unknown } | null | undefined;

async function encerrar(tabela: "usuario" | "contatoCliente", token: TokenDoSair, campo: "sa" | "sid") {
  const id = typeof token?.id === "string" && token.id ? token.id : null;
  const codigo = codigoDaSessao(token, campo);
  if (!id || !codigo) return false;
  try {
    const delegado = prisma[tabela] as unknown as {
      findUnique(a: unknown): Promise<{ sessoesEncerradas: string[] } | null>;
      update(a: unknown): Promise<unknown>;
    };
    const atual = await delegado.findUnique({ where: { id }, select: { sessoesEncerradas: true } });
    if (!atual) return false;
    await delegado.update({ where: { id }, data: { sessoesEncerradas: comSessaoEncerrada(atual.sessoesEncerradas, codigo) } });
    return true;
  } catch (e) {
    console.error("[sair] não foi possível encerrar a sessão no servidor", e);
    return false;
  }
}

/** Sistema e app do colaborador: o código é o nonce do login (`sa`) */
export const encerrarSessaoDoUsuario = (token: TokenDoSair) => encerrar("usuario", token, "sa");

/** Portal do cliente: o código é o `sid` do login */
export const encerrarSessaoDoContato = (token: TokenDoSair) => encerrar("contatoCliente", token, "sid");

/** O `events.signOut` do Auth.js: com JWT chega `{ token }` */
export const aoSair = (encerrar: (t: TokenDoSair) => Promise<boolean>) =>
  async (m: { token?: TokenDoSair } | { session?: unknown }) => {
    if ("token" in m) await encerrar(m.token);
  };
