/**
 * A lista em XML, com as mesmas colunas da planilha: <clientes><cliente><nome>…</nome></cliente></clientes>.
 * Célula vazia não sai. Caractere de controle, que o XML não aceita, também não.
 */
const escapar = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** O nome do elemento: só letra, número, hífen e sublinhado, sem começar por número */
const elemento = (s: string) => {
  const n = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_");
  return /^[A-Za-z_]/.test(n) ? n : `_${n}`;
};

export function gerarXmlDaLista(raiz: string, item: string, colunas: readonly string[], linhas: readonly (readonly string[])[]): string {
  const nomes = colunas.map(elemento);
  const corpo = linhas.map((l) => `  <${elemento(item)}>\n${l.map((v, i) => (v ? `    <${nomes[i]}>${escapar(v)}</${nomes[i]}>\n` : "")).join("")}  </${elemento(item)}>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${elemento(raiz)}>\n${corpo.join("\n")}${corpo.length ? "\n" : ""}</${elemento(raiz)}>\n`;
}
