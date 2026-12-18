import { NextRequest, NextResponse } from "next/server";
import { carregarAtividade } from "@/lib/relatorio-server";
import { atividadeDoRelatorioCancelada, MSG_DOCUMENTO_CANCELADO } from "@/lib/publico/cancelado";
import { assinaturaDasCapas, entradaDoPdf, pdfDaAtividade, pdfJaGuardado, prepararPdf, versaoDoPdf, type PedidoPdf } from "@/lib/relatorio-atividade-pdf-server";
import { nomeArquivoRelatorio } from "@/lib/relatorio-atividade-pdf";
import { executadoPorConforme, executadoPorDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { quemAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotoDaEquipeParaPdf, fotosDePerfilParaPdf } from "@/lib/relatorio-os/quem-atendeu-server";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { atividadeVencidaNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";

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
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  // FOTOS FORA DO BANCO (b): primeiro SEM as fotos (por referência), só para a versão; as fotos só são lidas quando o
  // PDF desta versão precisa ser gerado (o guardado sai sem ler nenhuma foto)
  const dados = await carregarAtividade(id, q.get("t"), { fotos: "referencia" });
  if (!dados) return NextResponse.json({ erro: "Não encontrado" }, { status: 404 });
  // SEG-12: cancelado, nem o PDF sai
  if (atividadeDoRelatorioCancelada(dados.os.status, dados.atividade.status)) return NextResponse.json({ erro: MSG_DOCUMENTO_CANCELADO }, { status: 410 });
  if (await atividadeVencidaNoLink(dados.atividade)) return respostaLinkVencido(); // SEG-12: 180 dias desde o último envio
  // R1 "Executado por" (versão do cliente; vazio quando a empresa desligou): entra também na versão do PDF guardado.
  // Anotação 07/12: os mesmos executores dão o "Quem atendeu" (com a foto de perfil, que também entra na versão)
  const { empresaId: emp, id: ativId, tecnicoId, equipe } = dados.atividade;
  const executores = await executadoPorDaAtividade(ativId, emp);
  const executadoPor = await executadoPorConforme(emp, "cliente", async () => executores);
  const comFoto = dados.conteudo.fotoQuemAtendeu;
  const quem = {
    pessoas: quemAtendeu(executores, tecnicoId),
    fotos: comFoto ? await fotosDePerfilParaPdf(emp, executores.filter((e) => e.foto).map((e) => e.tecnicoId)) : {},
    equipe: equipe?.nome ? rotuloEquipe(equipe.nome) : null,
    // 17/12: a foto da equipe ao lado do nome dela (entra na versão: trocar a foto gera um PDF novo)
    fotoEquipe: comFoto && equipe ? await fotoDaEquipeParaPdf(emp, equipe.id) : null,
  };
  // R4: o QR e o endereço de verificação levam ao original (o mesmo link do relatório, com a base pública)
  const agora = new Date();
  const base = urlBasePublica(req.nextUrl.origin);
  const montar = (d: NonNullable<typeof dados>) => ({ ...entradaDoPdf(d, agora, base), executadoPor, quemAtendeu: quem });
  const semFotos = montar(dados);
  const { empresaId, id: atividadeId } = dados.atividade;
  const pedido: PedidoPdf = {
    versao: versaoDoPdf(semFotos, await assinaturaDasCapas(empresaId, dados.equipamentos)),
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
