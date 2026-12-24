import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { estoqueDoVeiculo } from "@/lib/estoque/veiculos-server";

type Params = { params: Promise<{ veiculoId: string }> };

/** GET /api/estoque/veiculos/:veiculoId → o estoque do veículo e as últimas transferências (Estoque › Visualizar) */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const semModulo = await exigirModuloNaApi(empresaId, "estoque");
  if (semModulo) return semModulo;
  const { veiculoId } = await params;
  const r = await estoqueDoVeiculo(empresaId, veiculoId);
  if (!r) return NextResponse.json({ erro: "Veículo não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
}
