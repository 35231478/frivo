import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { MAX_SELECAO } from "@/lib/acoes-massa/acoes";
import { contasDoLote } from "@/lib/veiculos/contas-veiculo-server";

/** Prévia de inativar em lote: as contas a pagar que continuam em aberto. Só leitura; o valor, só para quem vê o Financeiro. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("veiculos", "excluir");
  if (guard.erro) return guard.resposta;
  const r = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(MAX_SELECAO) }).strict().safeParse(await req.json().catch(() => null));
  if (!r.success) return NextResponse.json({ erro: "Seleção inválida. Atualize a página." }, { status: 400 });
  const u = guard.session.user!;
  return NextResponse.json({ previa: await contasDoLote(u.empresaId, r.data.ids, pode(u.permissoes, "financeiro", "visualizar", u.role)) });
}
