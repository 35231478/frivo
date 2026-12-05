/**
 * R1 "Executado por" no PDF: um bloco por técnico que executou, dois por linha, sobre a maquinaria de lib/pdf/desenho.
 * Em cima da linha, a assinatura congelada na conclusão (proporção preservada); sem ela, o nome em letra de rubrica.
 * Embaixo: o nome em letra normal, a função e o registro, e quando concluiu. As regras (quem, qual assinatura) são as
 * mesmas da tela: lib/relatorio-os/executado-por.
 *
 * A letra de rubrica é a Allura (SIL Open Font License 1.1, lib/pdf/fontes/OFL-allura.txt), recortada ao latim e
 * EMBUTIDA no PDF (só os caracteres usados, via @pdf-lib/fontkit): abre igual em qualquer leitor. É o mesmo arquivo
 * que a tela serve (components/relatorio/fonte-rubrica). Se o arquivo não abrir, sai a itálica padrão do PDF: o
 * documento nunca deixa de sair por causa dela.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type PDFDocument, type PDFFont } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import { textoConclusaoExecutor, textoFuncaoRegistro, type ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";

/** O arquivo da letra de rubrica (versionado no repositório, ao lado da licença) */
export const ARQUIVO_RUBRICA = path.join(process.cwd(), "lib/pdf/fontes/allura-latim.ttf");

let bytesRubrica: Promise<Uint8Array | null> | null = null;
const lerRubrica = () => (bytesRubrica ??= readFile(ARQUIVO_RUBRICA).then((b) => new Uint8Array(b), () => null));

/** A letra de rubrica embutida neste PDF (só os caracteres usados); sem o arquivo, a itálica padrão */
export async function fonteRubrica(doc: PDFDocument): Promise<PDFFont> {
  const bytes = await lerRubrica();
  if (bytes) {
    try {
      doc.registerFontkit(fontkit);
      return await doc.embedFont(bytes, { subset: true });
    } catch { /* cai na itálica padrão */ }
  }
  return doc.embedFont(StandardFonts.TimesRomanItalic);
}

/** Altura da área da assinatura, acima da linha */
const AREA = 42;
/** Altura de uma linha de blocos (assinatura + linha + nome + função + conclusão + respiro) */
export const ALTURA_BLOCO = AREA + 4 + 12 + 11 + 11 + 16;
/** O título "EXECUTADO POR" e a primeira linha de blocos: o mínimo que nunca fica separado */
export const alturaInicioExecutadoPor = (executores: readonly unknown[]) => (executores.length ? 16 + ALTURA_BLOCO : 0);
/** O "Executado por" inteiro (título e todas as linhas de dois blocos) */
export const alturaExecutadoPor = (executores: readonly unknown[]) => (executores.length ? 16 + Math.ceil(executores.length / 2) * ALTURA_BLOCO : 0);

/**
 * Desenha "Executado por" a partir de `d.y`. Lista vazia (seção desligada): nada. Uma linha de blocos nunca é partida
 * entre folhas, e o título não fica sozinho no pé da folha.
 */
export async function desenharExecutadoPor(d: Desenho, executores: ExecutorRelatorio[]): Promise<void> {
  if (!executores.length) return;
  const rubrica = executores.some((e) => !e.assinatura) ? await fonteRubrica(d.doc) : null;
  const imagens = await Promise.all(executores.map((e) => embutirFoto(d.doc, e.assinatura)));
  const vao = 30, meia = (d.util - vao) / 2;

  d.garantir(alturaInicioExecutadoPor(executores));
  d.escrever("EXECUTADO POR", MARGEM, d.y, { tamanho: 7.5, fonte: d.negrito, cor: C.apoio });
  d.y += 16;

  for (let i = 0; i < executores.length; i += 2) {
    d.garantir(ALTURA_BLOCO);
    const topo = d.y;
    executores.slice(i, i + 2).forEach((e, k) => {
      const x = MARGEM + k * (meia + vao);
      const centro = (texto: string, tamanho: number, fonte: PDFFont) => x + (meia - fonte.widthOfTextAtSize(texto, tamanho)) / 2;
      const img = imagens[i + k];
      if (img) {
        const esc = Math.min(meia / img.width, AREA / img.height);
        const [w, h] = [img.width * esc, img.height * esc];
        d.pagina.drawImage(img, { x: x + (meia - w) / 2, y: d.altura - topo - AREA, width: w, height: h });
      } else if (rubrica) {
        let tamanho = 24;
        while (tamanho > 12 && rubrica.widthOfTextAtSize(d.limpo(e.nome), tamanho) > meia - 8) tamanho -= 1;
        const nome = d.caber(e.nome, meia - 8, tamanho, rubrica);
        // a base das letras um pouco acima da linha (as hastes descem perto dela, como numa assinatura)
        d.escrever(nome, centro(nome, tamanho, rubrica), topo + AREA - tamanho * 0.85, { tamanho, fonte: rubrica });
      }
      const linha = topo + AREA + 4;
      d.reta(x, linha, x + meia, linha, C.texto);
      const nome = d.caber(e.nome, meia, 9, d.negrito);
      d.escrever(nome, centro(nome, 9, d.negrito), linha + 4, { tamanho: 9, fonte: d.negrito });
      let y = linha + 16;
      const fr = textoFuncaoRegistro(e);
      if (fr) {
        const t = d.caber(fr, meia, 8);
        d.escrever(t, centro(t, 8, d.normal), y, { tamanho: 8, cor: C.apoio });
        y += 11;
      }
      const quando = d.caber(textoConclusaoExecutor(e.concluidoEm), meia, 8);
      d.escrever(quando, centro(quando, 8, d.normal), y, { tamanho: 8, cor: C.apoio });
    });
    d.y = topo + ALTURA_BLOCO;
  }
}
