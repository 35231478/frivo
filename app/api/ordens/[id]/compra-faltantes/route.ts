import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { compraFaltantesLigada } from "@/lib/orcamentos/compra-faltantes-server";
import { faltantesDaOs } from "@/lib/compras/faltantes-os-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/compra-faltantes → { faltantes }: as peças da OS que o estoque não cobre, para o "Solicitar compra"
 * abrir preenchido. Só quantidades e os pedidos abertos, sem custo. Compras ou Estoque desligado: lista vazia, nunca 403.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  if (!(await compraFaltantesLigada(empresaId))) return NextResponse.json({ faltantes: [] });
  const faltantes = await faltantesDaOs(empresaId, id);
  if (!faltantes) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ faltantes });
}
