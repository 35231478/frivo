import { NextRequest, NextResponse } from "next/server";
import { carregarAtividade } from "@/lib/relatorio-server";
import { entradaDoPdf, pdfDaAtividade } from "@/lib/relatorio-atividade-pdf-server";
import { executadoPorConforme, executadoPorDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";

export const dynamic = "force-dynamic";
/** Reduzir as fotos de uma visita grande (99 fotos) leva alguns segundos na primeira vez; depois o PDF é o guardado */
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

const CABECALHOS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } as const;

/**
 * O relatório da atividade em PDF: /relatorio/atividade/<id>/pdf?t=<token>. O mesmo segredo da página: sem o token
 * certo, a mesma 404 do id inexistente. Baixa com o nome do relatório; com `imprimir=1` abre no leitor de PDF (o
 * "Imprimir" da página: um documento só, o mesmo do "Baixar PDF"). Com o armazenamento ligado, o PDF fica guardado e
 * o grande vai pelo endereço assinado (lib/relatorio-atividade-pdf-server).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  const dados = await carregarAtividade(id, q.get("t"));
  if (!dados) return NextResponse.json({ erro: "Não encontrado" }, { status: 404 });
  // R1 "Executado por" (versão do cliente; vazio quando a empresa desligou): entra também na versão do PDF guardado
  const executadoPor = await executadoPorConforme(dados.atividade.empresaId, "cliente", () => executadoPorDaAtividade(dados.atividade.id, dados.atividade.empresaId));
  // R4: o QR e o endereço de verificação levam ao original (o mesmo link do relatório, com a base pública)
  const entrega = await pdfDaAtividade(dados.atividade.empresaId, dados.atividade.id, { ...entradaDoPdf(dados, new Date(), urlBasePublica(req.nextUrl.origin)), executadoPor });
  if (entrega.tipo === "endereco") return new NextResponse(null, { status: 302, headers: { Location: entrega.url, ...CABECALHOS } });
  const modo = q.get("imprimir") === "1" ? "inline" : "attachment";
  return new NextResponse(Buffer.from(entrega.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(entrega.bytes.length),
      "Content-Disposition": `${modo}; filename="relatorio.pdf"; filename*=UTF-8''${encodeURIComponent(entrega.nomeArquivo)}`,
      ...CABECALHOS,
    },
  });
}
