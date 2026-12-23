/**
 * O comum das rotas da contagem de estoque: a sessão (quem conta OU quem aprova, com o módulo Estoque ligado), o ator
 * e a resposta de erro (a recusa de regra cai no campo; a de validação, na primeira mensagem).
 */
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { ErroContagem, type AtorContagem } from "@/lib/estoque/contagem-server";
import { ErroEstoque } from "@/lib/estoque/servidor";
import type { Permissoes } from "@/lib/permissoes";

export async function sessaoDaContagem(): Promise<{ erro: true; resposta: NextResponse } | { erro: false; ator: AtorContagem }> {
  const guard = await exigirAlgumaPermissao([["estoque", "contar"], ["estoque", "aprovarContagem"]]);
  if (guard.erro) return guard;
  const u = guard.session.user!;
  return { erro: false, ator: { empresaId: u.empresaId, usuarioId: u.id, role: u.role, permissoes: u.permissoes as Permissoes } };
}

export function respostaDeErro(e: unknown) {
  if (e instanceof ErroContagem) return NextResponse.json({ erro: e.message, ...(e.campo && { campos: { [e.campo]: e.message } }) }, { status: e.status });
  if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
  throw e;
}

export function respostaDeValidacao(e: ZodError) {
  const i = e.issues[0];
  const msg = i?.code === "unrecognized_keys" ? "Campo não permitido." : i?.message ?? "Dados inválidos. Confira os campos e tente de novo.";
  const campo = i?.path?.[0];
  return NextResponse.json({ erro: msg, ...(typeof campo === "string" && { campos: { [campo]: msg } }) }, { status: 400 });
}
