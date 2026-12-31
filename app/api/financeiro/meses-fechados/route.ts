import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { mesesFechados } from "@/lib/financeiro/mes-fechado-server";

/** GET: os meses fechados da empresa da sessão ("AAAA-MM"), para o aviso da Nova receita e da Nova despesa. Só para quem lança */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["financeiro", "fluxoCaixa"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ meses: [...(await mesesFechados(guard.session.user!.empresaId))].sort() }, { headers: { "Cache-Control": "private, no-store" } });
}
