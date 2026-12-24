/**
 * O texto de um arquivo XML no navegador: muita prefeitura grava em ISO-8859-1. O texto sai em UTF-8, e a declaração
 * do começo acompanha (o arquivo guardado abre com os acentos certos).
 */
export async function lerArquivoXml(f: Blob): Promise<string> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  let texto: string;
  try { texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { texto = new TextDecoder("windows-1252").decode(bytes); }
  return texto.replace(/^(\s*<\?xml[^>]*encoding=)(["'])[^"']*\2/i, "$1$2UTF-8$2");
}
