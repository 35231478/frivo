import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { previaDoDia } from "@/lib/financeiro/regua-cobranca-server";

/** Cobrança C2 — os lembretes que a régua mandaria hoje (a prévia da tela), da empresa da sessão */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ itens: await previaDoDia(guard.session.user!.empresaId) });
}
