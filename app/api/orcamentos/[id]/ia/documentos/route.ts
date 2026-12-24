import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { iniciarDocumento } from "@/lib/ia/orcamento/documentos-server";
import { DOCUMENTO_MAX_BYTES } from "@/lib/ia/orcamento/documentos";

/**
 * FRIVO IA, FASE 3 — começa o envio de um documento para a IA ler (PDF ou planilha). A tela anuncia o nome e o
 * tamanho; a resposta diz em quantas partes mandar (PUT em /documentos/[documentoId]?parte=N) e a conclusão é o
 * POST em /documentos/[documentoId].
 */
type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({
  nome: z.string().trim().min(1).max(300),
  tamanho: z.number().int().positive().max(DOCUMENTO_MAX_BYTES * 2),
}).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados do arquivo inválidos. Envie o arquivo de novo." }, { status: 400 });
  try {
    const r = await iniciarDocumento({ empresaId: p.empresaId, orcamentoId: id, usuarioId: p.usuarioId, ...parsed.data });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return respostaDeErro(e, "iniciar documento");
  }
}
