import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MAX_LOTE_PMOC } from "@/lib/pmoc-renovacao";
import { previaDoLote } from "@/lib/pmoc-renovacao-server";

/** Os planos marcados na lista (?ids=a,b), como as janelas "Renovar" e "Publicar" os mostram. Só lê; plano de outra empresa não aparece */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean))];
  if (!ids.length) return NextResponse.json({ erro: "Selecione os planos." }, { status: 400 });
  if (ids.length > MAX_LOTE_PMOC) return NextResponse.json({ erro: `No máximo ${MAX_LOTE_PMOC} planos por vez.` }, { status: 400 });
  return NextResponse.json({ planos: await previaDoLote(guard.session.user!.empresaId, ids) });
}
