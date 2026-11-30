import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { lerHorizonte } from "@/lib/projetos/materiais";
import { materiaisDaObra } from "@/lib/projetos/materiais-server";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";

/**
 * GET ?horizonte=0|2|4|8 — as necessidades de material da obra (aba Materiais): previsto, em estoque, reservado,
 * solicitado, comprado, recebido, usado, saldo e falta, por etapa. Só quantidades (nenhum custo). Pede Projetos › Visualizar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const horizonte = lerHorizonte(new URL(req.url).searchParams.get("horizonte"));
  return tratar(async () => NextResponse.json(await materiaisDaObra(guard.session.user!.empresaId, id, horizonte), { headers: SEM_CACHE }));
}
