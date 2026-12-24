import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { marcarAvisosChegadaCiente } from "@/lib/os/aviso-chegada-server";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/ordens/[id]/aviso-chegada — "Ciente": o escritório viu que o cliente não foi avisado da chegada do
 * técnico (lib/os/aviso-chegada). Marca os avisos da OS que pedem ação; eles saem da OS e das Pendências.
 * Quem edita a OS (Ordens › Editar).
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const u = guard.session.user!;
  const marcados = await marcarAvisosChegadaCiente(u.empresaId, id, u.id!);
  if (marcados === null) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ marcados });
}
