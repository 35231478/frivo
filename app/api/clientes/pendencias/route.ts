import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MAX_SELECAO } from "@/lib/acoes-massa/acoes";
import { pendenciasDoLote } from "@/lib/inativacao-server";

/** Prévia de inativar em lote: o que segue em andamento nos cadastros escolhidos. Só leitura; exige a permissão de excluir. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const r = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(MAX_SELECAO) }).strict().safeParse(await req.json().catch(() => null));
  if (!r.success) return NextResponse.json({ erro: "Seleção inválida. Atualize a página." }, { status: 400 });
  return NextResponse.json(await pendenciasDoLote(guard.session.user!.empresaId, r.data.ids));
}
