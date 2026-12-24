import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { guardarVersao } from "@/lib/ia/orcamento/ajuste-server";

/** FRIVO IA, FASE 3 (item 6) — guardar a versão de agora do orçamento, com um nome (o orçamento não muda) */

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ nome: z.string().trim().min(1, "Dê um nome à versão").max(80, "Nome muito longo (até 80 caracteres)") }).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const v = await guardarVersao(p.empresaId, id, parsed.data.nome, p.usuarioId);
    return NextResponse.json({ id: v.id, numero: v.numero });
  } catch (e) {
    return respostaDeErro(e, "guardar versão");
  }
}
