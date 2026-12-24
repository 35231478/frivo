import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ligarEvaporadoras, ligarUnidadeExterna, opcoesDeLigacao } from "@/lib/equipamento-externa-server";

type Params = { params: Promise<{ id: string }> };

/**
 * A24/A30: a unidade externa na ficha do equipamento.
 *  - GET: o que dá para escolher (para a interna, as condensadoras do cliente; para a condensadora, as evaporadoras);
 *  - PUT `{ ligadaAId }`: Ligar unidade externa / Trocar (um id) e Desligar (null), na unidade interna;
 *  - PUT `{ adicionar, remover }`: Evaporadoras ligadas, na condensadora.
 * Ver: Equipamentos › Visualizar. Mudar: Equipamentos › Editar.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await opcoesDeLigacao(guard.session.user!.empresaId, id);
  if (!r) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}

const ids = z.array(z.string().min(1).max(64)).max(200);
const corpoSchema = z.union([
  z.object({ ligadaAId: z.string().min(1).max(64).nullable() }).strict(),
  z.object({ adicionar: ids.optional(), remover: ids.optional() }).strict()
    .refine((o) => (o.adicionar?.length ?? 0) + (o.remover?.length ?? 0) > 0, "Escolha ao menos uma evaporadora."),
]);

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = "ligadaAId" in parsed.data
    ? await ligarUnidadeExterna(empresaId, id, parsed.data.ligadaAId)
    : await ligarEvaporadoras(empresaId, id, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
