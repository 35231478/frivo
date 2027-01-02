import { NextRequest, NextResponse } from "next/server";
import { empresaDoLink } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { carregarAtividade } from "@/lib/relatorio-server";
import { atividadeDoRelatorioCancelada } from "@/lib/publico/cancelado";
import { montagemDaAtividade, pdfDaAtividade, pdfJaGuardado, prepararPdf, versaoDoPdf, type PedidoPdf } from "@/lib/relatorio-atividade-pdf-server";
import { nomeArquivoRelatorio } from "@/lib/relatorio-atividade-pdf";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { atividadeVencidaNoLink } from "@/lib/publico/validade-server";
import { destinoDoLinkDaAtividade } from "@/lib/relatorio-os/destino-unico-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
/** Reduzir as fotos de uma visita grande (99 fotos) leva alguns segundos na primeira vez; depois o PDF é o guardado */
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

const CABECALHOS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } as const;

/**
 * O relatório da atividade em PDF: /relatorio/atividade/<id>/pdf?t=<token>. O mesmo segredo da página: sem o token
 * certo, a mesma 404 do id inexistente. Baixa com o nome do relatório; com `imprimir=1` abre no leitor de PDF (o
 * "Imprimir" da página: um documento só, o mesmo do "Baixar PDF"). Com o armazenamento ligado, o PDF fica guardado e
 * o grande vai em fluxo pelo nosso domínio (lib/relatorio-atividade-pdf-server); o endereço assinado é só reserva.
 *
 * As etapas do botão (components/relatorio/acoes-relatorio-atividade), em JSON:
 *  - `etapa=estado`: { guardado } (o PDF desta versão já existe? Não: o botão avisa que leva alguns segundos);
 *  - `etapa=preparar`: gera e guarda quando falta, e responde { pronto: true }; o arquivo sai depois, já pronto.
 */
async function responder(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  // Relatório único (e): o PDF é o do relatório da OS, um só (com as mesmas etapas e o "imprimir"). Fica aqui só o que
  // não tem para onde ir (cancelado, vencido, token errado: as respostas de sempre)
  const destino = await destinoDoLinkDaAtividade(id, q.get("t"), { pdf: true });
  if (destino) {
    const resto = new URLSearchParams(q);
    resto.delete("t");
    const busca = resto.toString();
    return NextResponse.redirect(new URL(`${destino}${busca ? `?${busca}` : ""}`, req.nextUrl.origin), { status: 307, headers: CABECALHOS });
  }
  // FOTOS FORA DO BANCO (b): primeiro SEM as fotos (por referência), só para a versão; as fotos só são lidas quando o
  // PDF desta versão precisa ser gerado (o guardado sai sem ler nenhuma foto)
  const dados = await carregarAtividade(id, q.get("t"), { fotos: "referencia" });
  if (!dados) return NextResponse.json({ erro: "Relatório não encontrado. Peça um novo link a quem enviou." }, { status: 404 });
  // SEG-12: cancelado, nem o PDF sai
  if (atividadeDoRelatorioCancelada(dados.os.status, dados.atividade.status)) return respostaPdfIndisponivel(req, "cancelado", () => empresaDoLink(dados.atividade.empresaId));
  if (await atividadeVencidaNoLink(dados.atividade)) return respostaPdfIndisponivel(req, "vencido", () => empresaDoLink(dados.atividade.empresaId)); // SEG-12: 180 dias desde o último envio
  // R4: o QR e o endereço de verificação levam ao original (o mesmo link do relatório, com a base pública)
  const { semFotos, montar, capas } = await montagemDaAtividade(dados, new Date(), urlBasePublica(req.nextUrl.origin));
  const { empresaId, id: atividadeId } = dados.atividade;
  const pedido: PedidoPdf = {
    versao: versaoDoPdf(semFotos, capas),
    entrada: async () => {
      const completa = await carregarAtividade(id, q.get("t"));
      if (!completa) throw new Error("O relatório deixou de existir durante o pedido.");
      return montar(completa);
    },
  };
  const nomeArquivo = nomeArquivoRelatorio(semFotos.numero, semFotos.os.numero);

  const etapa = q.get("etapa");
  if (etapa === "estado") return NextResponse.json({ guardado: await pdfJaGuardado(empresaId, atividadeId, pedido.versao) }, { headers: CABECALHOS });
  if (etapa === "preparar") {
    await prepararPdf(empresaId, atividadeId, pedido, nomeArquivo);
    return NextResponse.json({ pronto: true }, { headers: CABECALHOS });
  }

  const entrega = await pdfDaAtividade(empresaId, atividadeId, pedido, nomeArquivo);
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
