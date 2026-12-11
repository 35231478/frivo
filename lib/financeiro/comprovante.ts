/**
 * O comprovante do pagamento é gravado como arquivo embutido ("data:<tipo>;base64,<conteúdo>"). Para abrir no
 * navegador (Extrato › Ver comprovante), separa o tipo e o conteúdo. Só os tipos que o anexo aceita abrem direto;
 * o resto vai como download genérico. null = não é um arquivo embutido válido.
 */
const TIPOS_QUE_ABREM = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"]);

export function arquivoDeDataUrl(dataUrl: string): { tipo: string; bytes: Buffer } | null {
  const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!m) return null;
  const tipoDeclarado = (m[1] || "").toLowerCase();
  const tipo = TIPOS_QUE_ABREM.has(tipoDeclarado) ? tipoDeclarado : "application/octet-stream";
  const bytes = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
  return bytes.length ? { tipo, bytes } : null;
}
