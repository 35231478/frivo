/**
 * PROJETOS / OBRAS (O-5, o diário no envio) — a seção "Diário de obra" no PDF do relatório da obra e no do boletim de medição (a
 * maquinaria de lib/pdf/desenho): por dia, o cabeçalho (o dia da semana, a data e quem trabalhou), a anotação do
 * escritório quando o envio incluiu e cada atividade (a OS e o título, o que foi feito, a quantidade, as pausas com o
 * motivo e até 4 miniaturas). As fotos são lidas no servidor (nunca por HTTP). Os dados já chegam na versão do cliente
 * (lib/projetos/diario.ts › diarioParaCliente).
 *
 * Fotos (teste de campo 05/12, PR R1): escolhidas ANTES de desenhar, pela divisão justa (cada atividade do dia leva a
 * sua primeira foto antes de qualquer uma levar a segunda) no teto de quantidade e de bytes; cada uma é reduzida no
 * servidor (lib/pdf/fotos-pdf › reduzirFoto) e a que não abre fica de fora. Ficou alguma de fora: o aviso em destaque
 * no topo da seção, com quantas. Nunca corta calado.
 */
import type { PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { bytesDeDataUrl, escolherNoTeto, reduzirParaPdf } from "@/lib/pdf/fotos-pdf";
import { textoNumero } from "@/lib/projetos/planilha";
import type { DiaCliente } from "@/lib/projetos/diario";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/** O total de fotos embutidas num PDF (o diário da obra inteira pode ter centenas): o resto fica no link */
export const MAX_FOTOS_PDF = 60;
/** Teto das fotos REDUZIDAS na seção (o PDF da obra vai direto na resposta, que vai até 4,5 MB) */
export const MAX_BYTES_FOTOS_DIARIO = 3_000_000;
const MINIATURA = { largura: 84, altura: 63, espaco: 6 };

/** Lê a foto do diário (data URL) pelo id; null quando não há ou não é imagem */
export type LerFotoDiario = (fotoId: string) => Promise<string | null>;

type FotoDiarioPdf = FotoRelatorio & { id: string; src: string };

/** O aviso do topo da seção quando alguma foto ficou de fora (null = entraram todas) */
export function textoAvisoFotosDiario(fora: number, total: number): string | null {
  if (fora <= 0) return null;
  return `${fora === 1 ? "1 foto do diário ficou" : `${fora} fotos do diário ficaram`} de fora deste PDF (entraram ${total - fora} de ${total}). Todas estão no link.`;
}

/** Escolhe, lê e reduz as fotos de cada atividade do diário (na ordem de `dias` × `itens`) */
async function prepararFotos(d: Desenho, dias: DiaCliente[], lerFoto: LerFotoDiario) {
  const grupos: FotoDiarioPdf[][] = dias.flatMap((dia) => dia.itens.map((i) => i.fotos.map((f) => ({ id: f.id, src: f.src, url: f.src, legenda: "" }))));
  const total = grupos.reduce((s, g) => s + g.length, 0);
  const pela = escolherNoTeto(grupos, () => 0, MAX_FOTOS_PDF).grupos;
  const lidas = pela.flat();
  const reduzidas = new Map(lidas.map((f, i) => [f, i]));
  const bytes = await reduzirParaPdf(lidas, async (f) => bytesDeDataUrl(await lerFoto(f.id).catch(() => null)));
  const abertas = pela.map((g) => g.filter((f) => bytes[reduzidas.get(f)!]));
  const escolha = escolherNoTeto(abertas, (f) => bytes[reduzidas.get(f)!]!.length, MAX_FOTOS_PDF, MAX_BYTES_FOTOS_DIARIO);
  let noPdf = 0;
  const porItem: { img: PDFImage; src: string }[][] = [];
  for (const g of escolha.grupos) {
    const imagens: { img: PDFImage; src: string }[] = [];
    for (const f of g) {
      const img = await d.doc.embedJpg(bytes[reduzidas.get(f)!]!).catch(() => null);
      if (img) { imagens.push({ img, src: f.src }); noPdf++; }
    }
    porItem.push(imagens);
  }
  return { porItem, fora: total - noPdf, total };
}

const tituloDe = (i: DiaCliente["itens"][number]) => [`${i.osNumero} · ${i.titulo}`, i.etapa, i.situacao].filter(Boolean).join(" · ");

export async function secaoDiarioPdf(d: Desenho, numero: number, dias: DiaCliente[], lerFoto: LerFotoDiario) {
  d.secao(numero, "Diário de obra");
  if (!dias.length) { d.paragrafo("Nenhum registro no período.", { tamanho: 9, cor: C.apoio, depois: 8 }); return; }
  const { porItem, fora, total } = await prepararFotos(d, dias, lerFoto);
  const aviso = textoAvisoFotosDiario(fora, total);
  if (aviso) {
    const linhas = d.linhas(aviso, d.util - 20, 9.5, d.negrito);
    const altura = 12 + linhas.length * 13;
    d.garantir(altura + 10);
    d.caixa(MARGEM, d.y, d.util, altura, C.atrasadoClaro, C.atrasado);
    linhas.forEach((l, n) => d.escrever(l, MARGEM + 10, d.y + 7 + n * 13, { tamanho: 9.5, fonte: d.negrito, cor: C.atrasado }));
    d.y += altura + 10;
  }
  let item = 0;
  /** A altura de uma atividade, com as fotos dela: vai inteira para a folha seguinte quando não cabe no resto desta */
  const alturaDe = (i: DiaCliente["itens"][number], fotos: number) => {
    const linhas = (t: string, fonte = d.normal) => d.linhas(t, d.util - 8, 9, fonte).length * 9 * 1.45;
    return linhas(tituloDe(i), d.negrito) + (i.feito ? linhas(i.feito) : 0) + (i.quantidade !== null ? 13.05 : 0) + i.pausas.reduce((s, p) => s + linhas(`${p.rotulo}: ${p.motivo}`), 0) + (fotos ? MINIATURA.altura + 8 : 0) + 4;
  };
  for (const dia of dias) {
    // O cabeçalho do dia: a data à esquerda e quem trabalhou embaixo
    const pessoas = dia.pessoas.length ? d.linhas(dia.pessoas.join(", "), d.util - 16, 8.25) : [];
    const altura = 20 + pessoas.length * 11;
    // O dia com a primeira atividade dele
    if (dia.itens[0] && !dia.nota) d.manterJunto(altura + 8 + alturaDe(dia.itens[0], porItem[item]?.length ?? 0));
    d.garantir(altura + 40);
    d.caixa(MARGEM, d.y, d.util, altura, C.fundo, C.borda);
    d.escrever(dia.titulo, MARGEM + 8, d.y + 6, { tamanho: 10, fonte: d.negrito });
    pessoas.forEach((l, i) => d.escrever(l, MARGEM + 8, d.y + 20 + i * 11, { tamanho: 8.25, cor: C.apoio }));
    d.y += altura + 8;
    if (dia.nota) {
      if (dia.nota.clima) d.paragrafo(`Clima: ${dia.nota.clima}`, { tamanho: 9, x: MARGEM + 8 });
      if (dia.nota.visitaCliente) d.paragrafo(`Visita do cliente: ${dia.nota.visitaCliente}`, { tamanho: 9, x: MARGEM + 8 });
      if (dia.nota.observacao) d.paragrafo(dia.nota.observacao, { tamanho: 9, x: MARGEM + 8 });
      d.y += 4;
    }
    for (const i of dia.itens) {
      // O título da atividade com o começo do que foi feito
      d.garantir(i.feito ? 42 : 30);
      d.manterJunto(alturaDe(i, porItem[item]?.length ?? 0));
      d.paragrafo(tituloDe(i), { tamanho: 9, fonte: d.negrito, x: MARGEM + 8 });
      if (i.feito) d.paragrafo(i.feito, { tamanho: 9, x: MARGEM + 8 });
      if (i.quantidade !== null) d.paragrafo(`Executado: ${textoNumero(i.quantidade)}${i.unidade ? ` ${i.unidade}` : ""}`, { tamanho: 9, x: MARGEM + 8 });
      for (const p of i.pausas) d.paragrafo(`${p.rotulo}: ${p.motivo}`, { tamanho: 9, x: MARGEM + 8, cor: p.tipo === "PAUSA" ? C.apoio : C.atrasado });
      const imagens = porItem[item++] ?? [];
      if (imagens.length) {
        d.y += 2;
        d.garantir(MINIATURA.altura + 6);
        imagens.forEach(({ img, src }, n) => {
          const x = MARGEM + 8 + n * (MINIATURA.largura + MINIATURA.espaco);
          const escala = Math.min(MINIATURA.largura / img.width, MINIATURA.altura / img.height);
          const w = img.width * escala, h = img.height * escala;
          d.caixa(x, d.y, MINIATURA.largura, MINIATURA.altura, C.fundo, C.borda);
          d.pagina.drawImage(img, { x: x + (MINIATURA.largura - w) / 2, y: d.altura - d.y - (MINIATURA.altura + h) / 2, width: w, height: h });
          d.link(x, d.y, MINIATURA.largura, MINIATURA.altura, src);
        });
        d.y += MINIATURA.altura + 4;
      }
      d.y += 4;
    }
    d.y += 6;
  }
}
