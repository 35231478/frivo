import { NextRequest, NextResponse } from "next/server";
import { marcarSemCampo } from "@/lib/clientes/escolha-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNota, importarNota } from "@/lib/compras/notas";
import { TAMANHO_MAX_XML } from "@/lib/compras/nfe";
import { TAMANHO_MAX_PDF } from "@/lib/compras/nota-pdf";
import { importarNotaPdf } from "@/lib/compras/nota-pdf-server";

/**
 * POST /api/compras/notas — importa o XML da NF-e (multipart: campo "xml" ou "pdf"; ou JSON { xml }).
 * O PDF (DANFE) serve pela chave de acesso: lib/compras/nota-pdf-server.
 * Estoque › gerenciar. 201 = importada (itens já conhecidos vêm vinculados); 409 = nota repetida.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  let xml = "";
  let pdf: Uint8Array | null = null;
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const arqPdf = form.get("pdf");
      if (arqPdf && typeof arqPdf !== "string") {
        if (arqPdf.size > TAMANHO_MAX_PDF) return NextResponse.json({ erro: "PDF grande demais (máx. 4 MB). Envie o XML da nota." }, { status: 400 });
        pdf = new Uint8Array(await arqPdf.arrayBuffer());
      }
      const arq = pdf ? null : form.get("xml");
      if (!pdf) {
      if (!arq || typeof arq === "string") return NextResponse.json({ erro: "Envie o arquivo XML da nota." }, { status: 400 });
      if (arq.size > TAMANHO_MAX_XML) return NextResponse.json({ erro: "Arquivo grande demais para uma NF-e (máx. 2 MB)." }, { status: 400 });
      xml = await arq.text();
      }
    } else {
      const corpo = await req.json().catch(() => null);
      xml = typeof corpo?.xml === "string" ? corpo.xml : "";
    }
  } catch {
    return NextResponse.json({ erro: "Não foi possível ler o arquivo. Tente de novo." }, { status: 400 });
  }
  try {
    const r = pdf ? await importarNotaPdf({ empresaId: user.empresaId, usuarioId: user.id, bytes: pdf, marcar: marcarSemCampo(user) }) : await importarNota({ empresaId: user.empresaId, usuarioId: user.id, xml, marcar: marcarSemCampo(user) });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroNota) return NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}
