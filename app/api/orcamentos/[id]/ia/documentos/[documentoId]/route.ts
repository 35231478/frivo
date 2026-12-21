import { NextRequest, NextResponse } from "next/server";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { arquivoDoDocumento, concluirDocumento, excluirDocumento, receberParte } from "@/lib/ia/orcamento/documentos-server";
import { MIME_PDF, PARTE_MAX_BYTES } from "@/lib/ia/orcamento/documentos";

/**
 * FRIVO IA, FASE 3 — um documento da IA no orçamento.
 * GET: o arquivo (o link de cada citação abre o PDF na página citada).
 * PUT ?parte=N: uma parte do arquivo (corpo binário, até 3 MB).
 * POST: conclui (junta as partes, confere o tipo e as páginas, guarda e envia o PDF à Anthropic).
 * DELETE: exclui o documento (e o arquivo guardado e na Anthropic).
 */

// Concluir envia o PDF inteiro à Anthropic (até 32 MB)
export const maxDuration = 120;

type Params = { params: Promise<{ id: string; documentoId: string }> };

/** GET: o arquivo, para ler no navegador (PDF abre na própria aba; planilha baixa) */
export async function GET(_: NextRequest, { params }: Params) {
  const { id, documentoId } = await params;
  const p = await portaIaOrcamento(id, "visualizar");
  if (p.erro) return p.erro;
  try {
    const a = await arquivoDoDocumento(p.empresaId, id, documentoId);
    const pdf = a.mime === MIME_PDF;
    return new NextResponse(Buffer.from(a.bytes), {
      headers: {
        "Content-Type": pdf ? MIME_PDF : a.mime,
        "Content-Disposition": `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return respostaDeErro(e, "abrir documento");
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id, documentoId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const ordem = Number(req.nextUrl.searchParams.get("parte"));
  const declarado = Number(req.headers.get("content-length") ?? 0);
  if (declarado > PARTE_MAX_BYTES) return NextResponse.json({ erro: "Parte grande demais." }, { status: 413 });
  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    return NextResponse.json(await receberParte({ empresaId: p.empresaId, orcamentoId: id, documentoId, ordem, bytes }));
  } catch (e) {
    return respostaDeErro(e, "parte do documento");
  }
}

export async function POST(_: NextRequest, { params }: Params) {
  const { id, documentoId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  try {
    return NextResponse.json({ documento: await concluirDocumento({ empresaId: p.empresaId, orcamentoId: id, documentoId }) });
  } catch (e) {
    return respostaDeErro(e, "concluir documento");
  }
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const { id, documentoId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  try {
    await excluirDocumento({ empresaId: p.empresaId, orcamentoId: id, documentoId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaDeErro(e, "excluir documento");
  }
}
