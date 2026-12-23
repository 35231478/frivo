/**
 * O texto de um PDF feito pelo sistema, um pedaço por item. Lê as duas letras em uso: a padrão do PDF (cada byte é uma
 * letra) e a dos documentos no padrão (Inter embutida: cada par de bytes é um desenho, e o mapa ToUnicode diz a letra).
 */
import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

export async function trechosDoPdf(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes), win = new TextDecoder("windows-1252");
  const abrir = (s: PDFRawStream) => { try { return Buffer.from(decodePDFRawStream(s).decode()).toString("latin1"); } catch { return ""; } };
  const mapas = new Map<string, Map<string, string>>();
  const fontesDe = (d: PDFDict) => {
    const fontes = (d.lookup(PDFName.of("Resources")) as PDFDict | undefined)?.lookup?.(PDFName.of("Font"));
    if (!(fontes instanceof PDFDict)) return;
    for (const [nome] of fontes.entries()) {
      const mapa = (fontes.lookup(nome) as PDFDict | undefined)?.lookup?.(PDFName.of("ToUnicode"));
      if (!(mapa instanceof PDFRawStream) || mapas.has(nome.asString())) continue;
      const letras = [...abrir(mapa).matchAll(/<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]+)>/g)].map((m) => [m[1].toUpperCase(), Buffer.from(m[2], "hex").swap16().toString("utf16le")] as const);
      mapas.set(nome.asString(), new Map(letras));
    }
  };
  const objetos = [...doc.context.enumerateIndirectObjects()].map(([, o]) => o);
  for (const o of objetos) { if (o instanceof PDFDict) fontesDe(o); else if (o instanceof PDFRawStream) fontesDe(o.dict); }
  const saida: string[] = [];
  for (const o of objetos) {
    if (!(o instanceof PDFRawStream)) continue;
    let mapa: Map<string, string> | undefined;
    for (const m of abrir(o).matchAll(/(\/\S+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]+)>\s*Tj/g)) {
      if (m[1]) mapa = mapas.get(m[1]);
      else saida.push(mapa ? (m[2].match(/.{4}/g) ?? []).map((c) => mapa!.get(c.toUpperCase()) ?? "").join("") : win.decode(Buffer.from(m[2], "hex")));
    }
  }
  return saida;
}
