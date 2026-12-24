import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardarVersao } from "@/lib/ia/orcamento/ajuste-server";
import { erroDasVersoes, portaVersoes, versoesDoOrcamento } from "@/lib/orcamentos/versoes-server";

/** As versões do orçamento, sem depender do módulo Frivo IA. GET lista; POST guarda a de agora, com um nome (o orçamento não muda) */

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaVersoes(id, "visualizar");
  if (p.erro) return p.erro;
  try {
    return NextResponse.json(await versoesDoOrcamento(p.empresaId, id));
  } catch (e) {
    return erroDasVersoes(e, "listar");
  }
}

const corpoSchema = z.object({ nome: z.string().trim().min(1, "Nome da versão não informado.").max(80, "Nome com até 80 caracteres.") }).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaVersoes(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const v = await guardarVersao(p.empresaId, id, parsed.data.nome, p.usuarioId);
    return NextResponse.json({ id: v.id, numero: v.numero });
  } catch (e) {
    return erroDasVersoes(e, "guardar");
  }
}
