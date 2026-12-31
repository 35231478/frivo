import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usarArtSugerida } from "@/lib/arts/do-contrato";
import { responderArt } from "@/lib/arts/rotas";

const schema = z.object({ artId: z.string().min(1) });

/** POST { artId } — a pessoa confirmou a ART sugerida (a do plano vigente) para o contrato sem ART atual. Contratos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  return responderArt(() => usarArtSugerida(u.empresaId, id, parsed.data.artId, u.id!));
}
