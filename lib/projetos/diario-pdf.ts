/**
 * PROJETOS / OBRAS (O-5, o diário no envio) — a seção "Diário de obra" no PDF do relatório da obra e no do boletim de medição (a
 * maquinaria de lib/pdf/desenho): por dia, o cabeçalho (o dia da semana, a data e quem trabalhou), a anotação do
 * escritório quando o envio incluiu e cada atividade (a OS e o título, o que foi feito, a quantidade, as pausas com o
 * motivo e até 4 miniaturas). As fotos são lidas no servidor (nunca por HTTP); a que não abre fica de fora. Os dados já
 * chegam na versão do cliente (lib/projetos/diario.ts › diarioParaCliente).
 */
import type { PDFImage } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { textoNumero } from "@/lib/projetos/planilha";
import type { DiaCliente } from "@/lib/projetos/diario";

/** O total de fotos embutidas num PDF (o diário da obra inteira pode ter centenas): o resto fica no link */
export const MAX_FOTOS_PDF = 60;
const MINIATURA = { largura: 84, altura: 63, espaco: 6 };

/** Lê a foto do diário (data URL) pelo id; null quando não há ou não é imagem */
export type LerFotoDiario = (fotoId: string) => Promise<string | null>;

export async function secaoDiarioPdf(d: Desenho, numero: number, dias: DiaCliente[], lerFoto: LerFotoDiario) {
  d.secao(numero, "Diário de obra");
  if (!dias.length) { d.paragrafo("Nenhum registro no período.", { cor: C.apoio, depois: 8 }); return; }
  let fotos = 0;
  for (const dia of dias) {
    // O cabeçalho do dia: a data à esquerda e quem trabalhou embaixo
    const pessoas = dia.pessoas.length ? d.linhas(dia.pessoas.join(", "), d.util - 16, 8) : [];
    const altura = 20 + pessoas.length * 11;
    d.garantir(altura + 40);
    d.caixa(MARGEM, d.y, d.util, altura, C.fundo, C.borda);
    d.escrever(dia.titulo, MARGEM + 8, d.y + 6, { tamanho: 10, fonte: d.negrito });
    pessoas.forEach((l, i) => d.escrever(l, MARGEM + 8, d.y + 20 + i * 11, { tamanho: 8, cor: C.apoio }));
    d.y += altura + 8;
    if (dia.nota) {
      if (dia.nota.clima) d.paragrafo(`Clima: ${dia.nota.clima}`, { tamanho: 9, x: MARGEM + 8 });
      if (dia.nota.visitaCliente) d.paragrafo(`Visita do cliente: ${dia.nota.visitaCliente}`, { tamanho: 9, x: MARGEM + 8 });
      if (dia.nota.observacao) d.paragrafo(dia.nota.observacao, { tamanho: 9, x: MARGEM + 8 });
      d.y += 4;
    }
    for (const i of dia.itens) {
      d.garantir(30);
      const titulo = [`${i.osNumero} — ${i.titulo}`, i.etapa, i.situacao].filter(Boolean).join(" · ");
      d.paragrafo(titulo, { tamanho: 9, fonte: d.negrito, x: MARGEM + 8 });
      if (i.feito) d.paragrafo(i.feito, { tamanho: 9, x: MARGEM + 8 });
      if (i.quantidade !== null) d.paragrafo(`Executado: ${textoNumero(i.quantidade)}${i.unidade ? ` ${i.unidade}` : ""}`, { tamanho: 9, x: MARGEM + 8 });
      for (const p of i.pausas) d.paragrafo(`${p.rotulo}: ${p.motivo}`, { tamanho: 9, x: MARGEM + 8, cor: p.tipo === "PAUSA" ? C.apoio : C.atrasado });
      const imagens: { img: PDFImage; src: string }[] = [];
      for (const f of i.fotos) {
        if (fotos >= MAX_FOTOS_PDF) break;
        const img = await embutirFoto(d.doc, await lerFoto(f.id).catch(() => null));
        if (!img) continue;
        imagens.push({ img, src: f.src });
        fotos++;
      }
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
