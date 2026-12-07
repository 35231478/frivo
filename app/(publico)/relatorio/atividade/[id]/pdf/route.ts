import { NextRequest, NextResponse } from "next/server";
import { carregarAtividade } from "@/lib/relatorio-server";
import { entradaDoPdf, pdfDaAtividade, pdfJaGuardado, prepararPdf } from "@/lib/relatorio-atividade-pdf-server";
import { executadoPorConforme, executadoPorDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { quemAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotosDePerfilParaPdf } from "@/lib/relatorio-os/quem-atendeu-server";
import { rotuloEquipe } from "@/lib/atividade-equipe";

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
  const dados = await carregarAtividade(id, q.get("t"));
  if (!dados) return NextResponse.json({ erro: "Não encontrado" }, { status: 404 });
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
  };
  // R4: o QR e o endereço de verificação levam ao original (o mesmo link do relatório, com a base pública)
  const entrada = { ...entradaDoPdf(dados, new Date(), urlBasePublica(req.nextUrl.origin)), executadoPor, quemAtendeu: quem };
  const { empresaId, id: atividadeId } = dados.atividade;

  const etapa = q.get("etapa");
  if (etapa === "estado") return NextResponse.json({ guardado: await pdfJaGuardado(empresaId, atividadeId, entrada) }, { headers: CABECALHOS });
  if (etapa === "preparar") {
    await prepararPdf(empresaId, atividadeId, entrada);
    return NextResponse.json({ pronto: true }, { headers: CABECALHOS });
  }

  const entrega = await pdfDaAtividade(empresaId, atividadeId, entrada);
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
