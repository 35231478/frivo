import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { avisosDaMudanca } from "@/lib/equipamento/mudanca-server";

/** Antes de salvar outro local ou outro cliente: o que acontece com as OS, os planos e as unidades ligadas. Só leitura. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const avisos = await avisosDaMudanca(guard.session.user!.empresaId, id, req.nextUrl.searchParams.get("unidadeId") ?? "");
  return avisos ? NextResponse.json({ avisos }) : NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
}
