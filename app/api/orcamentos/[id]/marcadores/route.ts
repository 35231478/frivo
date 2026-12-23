import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { definirMarcadores } from "@/lib/orcamentos/marcadores-server";

/** PUT { ids }: os MARCADORES do orçamento (parte 18e), a lista inteira de uma vez; o antes e o depois vão para a linha do tempo. */
const corpoSchema = z.object({ ids: z.array(z.string().min(1)).max(50) }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  const r = await definirMarcadores(u.empresaId, id, corpo.data.ids, u.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ marcadores: r.dados });
}
