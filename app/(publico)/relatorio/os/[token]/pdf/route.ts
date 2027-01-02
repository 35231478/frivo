import { NextRequest, NextResponse } from "next/server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { pdfDoAlvoJaGuardado, pdfGuardado, prepararPdfDoAlvo, type AlvoPdf } from "@/lib/relatorio-atividade-pdf-server";
import { pedidoDoPdfDaOs } from "@/lib/relatorio-os/pdf-os-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** A primeira geração lê e reduz as fotos de todas as atividades; depois o PDF é o guardado */
export const maxDuration = 60;

type Params = { params: Promise<{ token: string }> };

const CABECALHOS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } as const;

/**
 * Relatório único (e): o PDF do relatório da OS, um só: /relatorio/os/<token>/pdf. O mesmo segredo do link (o token):
 * sem ele, a mesma 404. Cada atividade concluída é uma seção (lib/relatorio-os/pdf-os-server). Baixa com o nome do
 * relatório ("Relatório OS-1287.pdf"); com `imprimir=1` abre no leitor de PDF. O link antigo do PDF da atividade
 * (/relatorio/atividade/<id>/pdf) chega aqui.
 *
 * As etapas do botão (components/relatorio/acoes-relatorio-atividade), em JSON:
 *  - `etapa=estado`: { guardado } (o PDF desta versão já existe? Não: o botão avisa que leva alguns segundos);
 *  - `etapa=preparar`: gera e guarda quando falta, e responde { pronto: true }; o arquivo sai depois, já pronto.
 */
async function responder(req: NextRequest, { params }: Params) {
  const { token } = await params;
  const q = req.nextUrl.searchParams;
  const p = await pedidoDoPdfDaOs(token, urlBasePublica(req.nextUrl.origin));
  if (p.tipo === "nao-encontrado" || p.tipo === "vazio") return NextResponse.json({ erro: "Relatório não encontrado. Peça um novo link a quem enviou." }, { status: 404 });
  if (p.tipo === "cancelado") return respostaPdfIndisponivel(req, "cancelado", () => empresaDoToken("relatorio", token)); // SEG-12
  if (p.tipo === "vencido") return respostaPdfIndisponivel(req, "vencido", () => empresaDoToken("relatorio", token)); // SEG-12: 180 dias desde o último envio

  if (p.tipo === "em-revisao") return respostaPdfIndisponivel(req, "em-revisao", () => empresaDoToken("relatorio", token));

  const alvo: AlvoPdf = { tipo: "os", id: p.relatorioId };
  const etapa = q.get("etapa");
  if (etapa === "estado") return NextResponse.json({ guardado: await pdfDoAlvoJaGuardado(p.empresaId, alvo, p.geracao.versao) }, { headers: CABECALHOS });
  if (etapa === "preparar") {
    await prepararPdfDoAlvo(p.empresaId, alvo, p.geracao, p.nomeArquivo);
    return NextResponse.json({ pronto: true }, { headers: CABECALHOS });
  }

  const entrega = await pdfGuardado(p.empresaId, alvo, p.geracao, p.nomeArquivo);
  if (entrega.tipo === "endereco") return new NextResponse(null, { status: 302, headers: { Location: entrega.url, ...CABECALHOS } });
  const modo = q.get("imprimir") === "1" ? "inline" : "attachment";
  const corpo = entrega.tipo === "fluxo" ? entrega.fluxo : Buffer.from(entrega.bytes);
  const tamanho = entrega.tipo === "fluxo" ? entrega.tamanho : entrega.bytes.length;
  return new NextResponse(corpo, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(tamanho),
      "Content-Disposition": `${modo}; filename="relatorio.pdf"; filename*=UTF-8''${encodeURIComponent(entrega.nomeArquivo)}`,
      ...CABECALHOS,
    },
  });
}

export const GET = rotaDoLink(responder);
