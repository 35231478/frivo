import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { definirContratante } from "@/lib/orcamentos/marcadores-server";

/** PUT { contratanteId | null }: o CONTRATANTE do orçamento (parte 18e), outro cliente que contrata e paga. */
const corpoSchema = z.object({ contratanteId: z.string().min(1).nullable() }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  const r = await definirContratante(u.empresaId, id, corpo.data.contratanteId, u.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ contratante: r.dados });
}
