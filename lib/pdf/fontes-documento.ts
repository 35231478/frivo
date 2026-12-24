import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type PDFDocument, type PDFFont } from "pdf-lib";
import { INTER_NEGRITO, INTER_NORMAL } from "@/lib/pdf/fontes/inter";

/**
 * O mesmo texto é medido várias vezes (quebrar, alinhar, escrever) e muitas células se repetem: o desenho das letras fica
 * guardado por texto. O relatório do ano, com 900 folhas, gastava aí a maior parte do tempo.
 */
function comMemoria(fonte: PDFFont): PDFFont {
  const larguras = new Map<string, number>(), codigos = new Map<string, ReturnType<PDFFont["encodeText"]>>();
  const medir = fonte.widthOfTextAtSize.bind(fonte), codificar = fonte.encodeText.bind(fonte);
  fonte.widthOfTextAtSize = (texto, tamanho) => {
    const chave = `${tamanho}|${texto}`;
    let l = larguras.get(chave);
    if (l === undefined) larguras.set(chave, l = medir(texto, tamanho));
    return l;
  };
  fonte.encodeText = (texto) => {
    let c = codigos.get(texto);
    if (!c) codigos.set(texto, c = codificar(texto));
    return c;
  };
  return fonte;
}

/** A letra dos documentos (a mesma dos que saem pela impressão do navegador): normal e negrito, só os caracteres usados */
export async function fontesDoDocumento(doc: PDFDocument): Promise<[normal: PDFFont, negrito: PDFFont]> {
  try {
    doc.registerFontkit(fontkit);
    return [
      comMemoria(await doc.embedFont(Buffer.from(INTER_NORMAL, "base64"), { subset: true })),
      comMemoria(await doc.embedFont(Buffer.from(INTER_NEGRITO, "base64"), { subset: true })),
    ];
  } catch {
    // Sem a Inter o documento sai com a letra padrão do PDF, em vez de não sair
    return [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  }
}
