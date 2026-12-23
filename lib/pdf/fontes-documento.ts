import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type PDFDocument, type PDFFont } from "pdf-lib";
import { INTER_NEGRITO, INTER_NORMAL } from "@/lib/pdf/fontes/inter";

/** A letra dos documentos (a mesma dos que saem pela impressão do navegador): normal e negrito, só os caracteres usados */
export async function fontesDoDocumento(doc: PDFDocument): Promise<[normal: PDFFont, negrito: PDFFont]> {
  try {
    doc.registerFontkit(fontkit);
    return [
      await doc.embedFont(Buffer.from(INTER_NORMAL, "base64"), { subset: true }),
      await doc.embedFont(Buffer.from(INTER_NEGRITO, "base64"), { subset: true }),
    ];
  } catch {
    // Sem a Inter o documento sai com a letra padrão do PDF, em vez de não sair
    return [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  }
}
