import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { vigenciasDosContratos } from "@/lib/contratos/renovacao-server";
import { MAX_ATUALIZAR } from "@/lib/contratos/atualizar";

/**
 * GET ?ids=a,b,c: a vigência de cada contrato escolhido, para a janela "Atualizar contratos". Só leitura e só da empresa
 * da sessão; quem renova é POST /api/contratos/[id]/renovacao, um a um. Pede "Contratos › Editar".
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean))];
  if (ids.length > MAX_ATUALIZAR) return NextResponse.json({ erro: `No máximo ${MAX_ATUALIZAR} contratos por vez.` }, { status: 400 });
  return NextResponse.json(await vigenciasDosContratos(guard.session.user!.empresaId, ids), { headers: { "Cache-Control": "private, no-store" } });
}
