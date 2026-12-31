/** O PDF dos contracheques: o texto com a posição (unpdf) e a página de cada pessoa em um arquivo só dela (pdf-lib). Sem IA */
import type { Pedaco } from "@/lib/folha/contracheque/leitura";

export const MAX_PAGINAS_CONTRACHEQUE = 300;
export const MSG_PDF_NAO_ABRE = "O PDF não abre. Peça ao contador um arquivo sem senha.";

/** Os textos de cada página; null = o arquivo não abre */
export async function pedacosDoPdf(bytes: Uint8Array): Promise<Pedaco[][] | null> {
  const { getDocumentProxy } = await import("unpdf");
  try {
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    const paginas: Pedaco[][] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGINAS_CONTRACHEQUE); n++) {
      const pagina = await doc.getPage(n);
      // A página deitada: a posição é a de quem lê, e não a do papel
      const [a, b, c, d, e, f] = pagina.getViewport({ scale: 1 }).transform as number[];
      const { items } = await pagina.getTextContent();
      paginas.push(items.flatMap((i) => {
        if (!("str" in i) || !i.str.trim()) return [];
        const [, , , , x, y] = i.transform as number[];
        const altura = i.height || Math.hypot(i.transform[2], i.transform[3]);
        return [{ texto: i.str, x: a * x + c * y + e, y: b * x + d * y + f, largura: i.width, altura }];
      }));
      pagina.cleanup();
    }
    return paginas;
  } catch {
    return null;
  }
}

/** Um PDF por página pedida (a partir de 1), só com ela; null = o arquivo não deixa separar (com senha) */
export async function separarPaginas(bytes: Uint8Array, paginas: readonly number[]): Promise<Map<number, Uint8Array> | null> {
  const { PDFDocument } = await import("pdf-lib");
  try {
    const origem = await PDFDocument.load(bytes);
    const separadas = new Map<number, Uint8Array>();
    for (const n of new Set(paginas)) {
      const doc = await PDFDocument.create();
      const [p] = await doc.copyPages(origem, [n - 1]);
      doc.addPage(p);
      separadas.set(n, await doc.save());
    }
    return separadas;
  } catch {
    return null;
  }
}
