import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { listarDocumentos } from "@/lib/ia/orcamento/documentos-server";
import {
  ErroConversa, MSG_INDISPONIVEL, conferirLimites, historicoDaConversa, perguntarNoOrcamento, registrarUsoOrcamento,
} from "@/lib/ia/orcamento/conversa-server";
import { PERGUNTA_RESUMO, ROTULO_RESUMO } from "@/lib/ia/orcamento/conversa";
import {
  DOCUMENTOS_MAX, DOCUMENTO_MAX_BYTES, PAGINAS_MAX_ORCAMENTO, PARTE_MAX_BYTES,
} from "@/lib/ia/orcamento/documentos";

/**
 * FRIVO IA, FASE 3 — "Elaborar com a IA" no orçamento.
 * GET: o estado do painel (a IA está disponível?, os documentos, o histórico salvo, os limites).
 * POST: uma pergunta (ou o resumo pronto). A IA só lê os documentos e responde; nada no orçamento muda.
 */

// A primeira pergunta lê os documentos inteiros (PDF de muitas páginas): mais tempo que o chat do topo
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "visualizar");
  if (p.erro) return p.erro;
  const [documentos, mensagens] = await Promise.all([listarDocumentos(p.empresaId, id), historicoDaConversa(p.empresaId, id)]);
  return NextResponse.json({
    disponivel: !!process.env.ANTHROPIC_API_KEY,
    documentos,
    mensagens,
    limites: { documentos: DOCUMENTOS_MAX, documentoMaxBytes: DOCUMENTO_MAX_BYTES, paginasOrcamento: PAGINAS_MAX_ORCAMENTO, parteMaxBytes: PARTE_MAX_BYTES },
  });
}

const corpoSchema = z.union([
  z.object({ resumo: z.literal(true) }).strict(),
  z.object({ pergunta: z.string().trim().min(1, "Digite uma pergunta").max(2000, "Pergunta muito longa (até 2.000 caracteres)") }).strict(),
]);

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;

  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const resumo = "resumo" in parsed.data;
  const pergunta = resumo ? PERGUNTA_RESUMO : (parsed.data as { pergunta: string }).pergunta;
  const rotulo = resumo ? ROTULO_RESUMO : undefined;

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: MSG_INDISPONIVEL }, { status: 503 });
  const limite = await conferirLimites(p.empresaId, p.usuarioId);
  if (limite) return NextResponse.json({ erro: limite.erro }, { status: limite.status });

  const inicio = Date.now();
  const base = { empresaId: p.empresaId, usuarioId: p.usuarioId, orcamentoId: id, pergunta: rotulo ?? pergunta };
  try {
    const resultado = await perguntarNoOrcamento({ empresaId: p.empresaId, usuarioId: p.usuarioId, pergunta, rotulo, orcamento: p.orcamento });
    await registrarUsoOrcamento({ ...base, resultado, duracaoMs: Date.now() - inicio });
    return NextResponse.json({ pergunta: resultado.pergunta, resposta: resultado.resposta });
  } catch (e) {
    // Em ia_uso, o motivo técnico; na tela, só o que a pessoa precisa saber
    await registrarUsoOrcamento({ ...base, erro: e instanceof ErroConversa ? e.motivo : e instanceof Error ? e.message : "erro", duracaoMs: Date.now() - inicio });
    return respostaDeErro(e, "pergunta");
  }
}
