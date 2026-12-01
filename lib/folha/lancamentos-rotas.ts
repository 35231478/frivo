/** Lançamentos do mês — o que as rotas (app/api/folha/lancamentos) usam em comum. */
import { NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { ErroLancamento } from "@/lib/folha/lancamentos-server";

/** Quem lançou: o id e o NOME da sessão (o nome fica gravado no lançamento) */
export const autorDa = (u: { id?: string | null; name?: string | null; email?: string | null }) =>
  ({ id: u.id!, nome: u.name || u.email || "usuário" });

/** O erro de regra vira a resposta: no campo, quando é de um campo; senão o `{ erro }` com o status dele */
export async function tratar(f: () => Promise<Response>) {
  try { return await f(); } catch (e) {
    if (e instanceof ErroLancamento) return e.campo ? erroNoCampo(e.campo, e.message, e.status) : NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
