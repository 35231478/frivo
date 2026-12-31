import { deflateRawSync, inflateRawSync } from "node:zlib";
import { protegerFormula } from "@/lib/exportacao/formula";
import { ErroXls, lerXlsAbas } from "@/lib/folha/xls";

/**
 * Leitura de planilhas (CSV, Excel .xlsx e o .xls antigo, em lib/folha/xls) e geração do modelo — só no servidor, sem dependência
 * externa: o .xlsx é um ZIP de XMLs; lemos o ZIP com o zlib do Node e o XML com expressões simples.
 * Só a PRIMEIRA aba é lida. Fórmulas valem pelo último valor salvo pelo Excel.
 */

export type Celula = string | number | null;
export type Tabela = Celula[][];

export class ErroPlanilha extends Error {}

export const MAX_BYTES_PLANILHA = 2 * 1024 * 1024;
const MAX_DESCOMPACTADO = 30 * 1024 * 1024;

// ───────────────────────── CSV ─────────────────────────

/** CSV com `;`, `,` ou TAB, aspas, BOM e CRLF. O separador é o que mais aparece numa das 20 primeiras linhas (o relatório traz título antes do cabeçalho). */
export function lerCsv(texto: string): Tabela {
  // "sep=;" na 1ª linha é aviso para o Excel, não dado: vira linha vazia (a numeração das linhas não muda)
  const semBom = texto.replace(/^﻿/, "");
  const declarado = /^sep=([;,\t])(?=\r?\n)/i.exec(semBom);
  const t = declarado ? semBom.slice(declarado[0].length) : semBom;
  const primeiras = t.split(/\r?\n/, 20).map((l) => l.replace(/"[^"]*"/g, ""));
  const cont = (c: string) => Math.max(...primeiras.map((l) => l.split(c).length - 1));
  const daPrimeira = (c: string) => (primeiras[0] ?? "").split(c).length - 1;
  const sep = declarado?.[1] ?? ([";", ",", "\t"].some((c) => daPrimeira(c) > 0)
    ? [";", ",", "\t"].sort((a, b) => daPrimeira(b) - daPrimeira(a))[0]
    : [";", ",", "\t"].sort((a, b) => cont(b) - cont(a))[0]);

  const linhas: Tabela = [];
  let linha: Celula[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') {
        if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === "") aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = "";
    } else campo += ch;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.map((l) => l.map((c) => (typeof c === "string" && c.trim() === "" ? null : c)));
}

// ───────────────────────── ZIP ─────────────────────────

function lerZip(buf: Buffer): Map<string, Buffer> {
  // Fim do diretório central (EOCD): procura a assinatura de trás para frente
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ErroPlanilha("Arquivo Excel inválido ou corrompido. Envie outro.");
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const arquivos = new Map<string, Buffer>();
  let soma = 0;
  for (let k = 0; k < total; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ErroPlanilha("Arquivo Excel inválido ou corrompido. Envie outro.");
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const tamReal = buf.readUInt32LE(p + 24);
    const nLen = buf.readUInt16LE(p + 28), eLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + nLen).toString("utf8");
    p += 46 + nLen + eLen + cLen;
    // Só os XMLs que importam (o resto — imagens, temas — é ignorado)
    if (!/^(xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/worksheets\/[^/]+\.xml)$/.test(nome)) continue;
    soma += tamReal;
    if (soma > MAX_DESCOMPACTADO) throw new ErroPlanilha("Planilha grande demais.");
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new ErroPlanilha("Arquivo Excel inválido ou corrompido. Envie outro.");
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(ini, ini + tamComp);
    if (metodo === 0) arquivos.set(nome, Buffer.from(dados));
    else if (metodo === 8) arquivos.set(nome, inflateRawSync(dados, { maxOutputLength: MAX_DESCOMPACTADO }));
    else throw new ErroPlanilha("Formato de compactação do Excel não suportado. Salve de novo como .xlsx ou use CSV.");
  }
  return arquivos;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Buffer) { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Deste tamanho em diante a parte vai comprimida: a "Planilha com os erros" de 4.500 linhas passava do limite na volta */
const COMPRIMIR_DE = 1024 * 1024;
/** ZIP sem compactação no que é pequeno (o modelo, a maioria dos relatórios) */
function gerarZip(arquivos: [string, string][]): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;
  for (const [nome, conteudo] of arquivos) {
    const n = Buffer.from(nome, "utf8"), original = Buffer.from(conteudo, "utf8"), crc = crc32(original);
    const metodo = original.length >= COMPRIMIR_DE ? 8 : 0, d = metodo ? deflateRawSync(original) : original;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(metodo, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(original.length, 22);
    h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(metodo, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(original.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locais.push(h, n, d);
    centrais.push(c, n);
    offset += h.length + n.length + d.length;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, dir, fim]);
}

// ───────────────────────── XLSX ─────────────────────────

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** &aacute; &ccedil; &atilde;: a letra e o acento, como as páginas exportadas escrevem */
const ACENTO: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" };
const deHtml = (s: string) => s.replace(/&([a-z])(acute|grave|circ|tilde|uml|cedil);/gi, (_, l: string, a: string) => (l + ACENTO[a.toLowerCase()]).normalize("NFC")).replace(/&ordm;/gi, "º").replace(/&ordf;/gi, "ª");
function decodificar(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()]);
}
function textoDe(xml: string) {
  // Junta todos os <t> (texto com formatação vem em vários "runs")
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => decodificar(m[1] ?? "")).join("")
    // O Excel guarda o caractere de controle como _xHHHH_: o "enter" colado de outro programa vira _x000D_ no arquivo
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => { const c = parseInt(h, 16); return c === 9 || c === 10 || c === 13 || c >= 32 ? String.fromCharCode(c) : ""; }).replace(/\r\n?/g, "\n");
}
function colunaIndice(ref: string) {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** As abas do workbook, na ordem: nome e caminho da folha no zip (sem workbook legível: a sheet1) */
function abasDoWorkbook(texto: (nome: string) => string | undefined): { nome: string; caminho: string }[] {
  const wb = texto("xl/workbook.xml"), rels = texto("xl/_rels/workbook.xml.rels");
  const lista = wb ? [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]) : [];
  const abas = lista.map((s, i) => {
    const rid = /\br:id="([^"]+)"/.exec(s)?.[1];
    let caminho = `xl/worksheets/sheet${i + 1}.xml`;
    if (rid && rels) {
      const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
      const alvo = rel && /Target="([^"]+)"/.exec(rel)?.[1];
      if (alvo) caminho = alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo.replace(/^\.\//, "")}`;
    }
    return { nome: decodificar(/\bname="([^"]*)"/.exec(s)?.[1] ?? `Aba ${i + 1}`), caminho };
  });
  return abas.length ? abas : [{ nome: "Aba 1", caminho: "xl/worksheets/sheet1.xml" }];
}

export function lerXlsx(buf: Buffer): Tabela {
  const z = lerZip(buf);
  const texto = (nome: string) => z.get(nome)?.toString("utf8");
  // Primeira aba (na ordem do workbook)
  const sheet = texto(abasDoWorkbook(texto)[0].caminho);
  if (!sheet) throw new ErroPlanilha("A primeira aba da planilha não foi encontrada. Confira o arquivo.");
  return lerFolha(sheet, compartilhadasDe(texto));
}

/**
 * TODAS as abas do .xlsx, na ordem do workbook (a planilha do cliente costuma ter capa, resumo e quantitativos em abas
 * diferentes). Aba que não abre fica de fora; nenhuma abre: erro.
 */
export function lerXlsxAbas(buf: Buffer): { nome: string; tabela: Tabela }[] {
  const z = lerZip(buf);
  const texto = (nome: string) => z.get(nome)?.toString("utf8");
  const compartilhadas = compartilhadasDe(texto);
  const abas = abasDoWorkbook(texto).flatMap((a) => {
    const sheet = texto(a.caminho);
    return sheet ? [{ nome: a.nome, tabela: lerFolha(sheet, compartilhadas) }] : [];
  });
  if (!abas.length) throw new ErroPlanilha("A planilha não tem nenhuma aba. Confira o arquivo.");
  return abas;
}

/** O .xls (Excel 97-2003) e o disco do Excel com senha começam assim */
const ehXls = (buf: Uint8Array) => [0xd0, 0xcf, 0x11, 0xe0].every((b, i) => buf[i] === b);
function abasDoXls(buf: Buffer) {
  try { return lerXlsAbas(buf); } catch (e) { throw e instanceof ErroXls ? new ErroPlanilha(e.message) : e; }
}
/**
 * Muito sistema exporta com o nome .xls uma página com a tabela dentro: o Excel abre, então o Frivo também lê. Vale a
 * tabela com mais linhas (as outras são o título e o rodapé do relatório).
 */
function tabelaDeHtml(texto: string): Tabela {
  const limpo = (h: string) => decodificar(deHtml(h).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ")).replace(/\u00a0/g, " ").trim();
  const tabelas = texto.split(/<table\b/i).slice(1).map((t) => t.split(/<tr\b/i).slice(1).map((l) =>
    [...l.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)(?=<\/t[dh]>|<t[dh]\b|<\/tr>|$)/gi)].flatMap((c): Celula[] => {
      const largura = Math.min(50, Number(/\bcolspan\s*=\s*["']?(\d+)/i.exec(c[1])?.[1] ?? 1));
      return [limpo(c[2]) || null, ...Array(Math.max(0, largura - 1)).fill(null)];
    })));
  const maior = tabelas.sort((a, b) => b.length - a.length)[0];
  if (!maior?.length) throw new ErroPlanilha("O arquivo não tem nenhuma tabela. Exporte de novo ou envie em .xlsx.");
  return maior;
}

/** Como lerPlanilha, mas com todas as abas do Excel (CSV = uma aba sem nome) */
export function lerPlanilhaAbas(buf: Buffer, nome = "", maxBytes = MAX_BYTES_PLANILHA): { nome: string; tabela: Tabela }[] {
  if (buf.length > 1 && buf[0] === 0x50 && buf[1] === 0x4b && buf.length <= maxBytes) return lerXlsxAbas(buf);
  if (ehXls(buf) && buf.length <= maxBytes) return abasDoXls(buf);
  return [{ nome: "", tabela: lerPlanilha(buf, nome, maxBytes) }];
}

function compartilhadasDe(texto: (nome: string) => string | undefined) {
  return [...(texto("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]));
}

function lerFolha(sheet: string, compartilhadas: string[]): Tabela {
  const tabela: Tabela = [];
  // A linha vazia que o Excel guarda por causa da formatação vem sem fechamento (<row r="5"/>)
  for (const r of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numLinha = Number(/\br="(\d+)"/.exec(r[1])?.[1] ?? tabela.length + 1) - 1;
    const linha: Celula[] = [];
    let col = 0;
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], corpo = c[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (ref) col = colunaIndice(ref);
      const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1];
      let valor: Celula = null;
      if (tipo === "s") valor = v != null ? compartilhadas[Number(v)] ?? null : null;
      else if (tipo === "inlineStr") valor = textoDe(corpo);
      else if (tipo === "str" || tipo === "e") valor = v != null ? decodificar(v) : null;
      else if (tipo === "b") valor = v === "1" ? "sim" : "não";
      else if (v != null && v !== "") valor = Number.isFinite(Number(v)) ? Number(v) : decodificar(v);
      linha[col] = typeof valor === "string" && valor.trim() === "" ? null : valor;
      col++;
    }
    for (let i = 0; i < linha.length; i++) if (linha[i] === undefined) linha[i] = null;
    tabela[numLinha] = linha;
  }
  for (let i = 0; i < tabela.length; i++) if (!tabela[i]) tabela[i] = [];
  return tabela;
}

/** Lê CSV, .xlsx ou .xls pelo conteúdo, e não pelo nome (o .xlsx começa com "PK"). */
export function lerPlanilha(buf: Buffer, nome = "", maxBytes = MAX_BYTES_PLANILHA): Tabela {
  if (buf.length === 0) throw new ErroPlanilha("O arquivo está vazio.");
  if (buf.length > maxBytes) throw new ErroPlanilha(`Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  if (buf[0] === 0x50 && buf[1] === 0x4b) return lerXlsx(buf);
  if (ehXls(buf)) return abasDoXls(buf)[0].tabela;
  if (/\.(xlsx|ods|pdf)$/i.test(nome)) throw new ErroPlanilha("Arquivo inválido: não parece um .xlsx. Baixe o modelo e preencha nele.");
  const texto = buf.toString("utf8");
  if (texto.includes("\u0000")) throw new ErroPlanilha("Arquivo inválido. Envie CSV ou Excel (.xlsx ou .xls).");
  // O "CSV (separado por ponto e vírgula)" do Excel brasileiro sai em Windows-1252: inválido em UTF-8 → lê assim (o
  // latin1 do Node perderia o travessão, as aspas curvas e o €)
  const lido = texto.includes("�") ? new TextDecoder("windows-1252").decode(buf) : texto;
  if (/^\s*<[\s\S]*<table\b/i.test(lido)) return tabelaDeHtml(lido);
  return lerCsv(lido);
}

// ───────────────────────── Modelo ─────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letra = (i: number) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/**
 * O formato do número na planilha: "valor" sai como 1.234,56 e "percentual" como 12,5 (o Excel e o LibreOffice
 * trocam ponto e vírgula pelo idioma de quem abre). Sem formato, o número sai como veio (quantidade, dias).
 * "data" vale para a coluna de texto: a célula que é um dia inteiro ("21/12/2026", com a hora ou sem) vai como data do
 * Excel, que ordena, filtra e agrupa por mês; o resto da coluna continua texto.
 */
export type FormatoNumeroPlanilha = "valor" | "percentual" | "data" | { codigo: string };
/** O estilo da célula em xl/styles.xml (cellXfs): 0 normal, 1 negrito, 2 valor, 3 percentual, 4 data, 5 data e hora */
const ESTILO_FORMATO = { valor: ' s="2"', percentual: ' s="3"', data: "" } as const;
const ESTILO_DATA = ' s="4"', ESTILO_DATA_HORA = ' s="5"';
/** O primeiro estilo e o primeiro numFmt dos códigos próprios (o "Formatar" do relatório personalizado) */
const ESTILO_PROPRIO = 6, NUMFMT_PROPRIO = 167;

/** "21/12/2026" (ou "21/12/2026 14:30", "21/12/2026 às 14:30") como o Excel guarda a data: os dias desde 30/12/1899. Outro texto: null */
export function dataDoExcel(texto: string): { serie: number; comHora: boolean } | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:(?: às|,)? (\d{2}):(\d{2}))?$/.exec(texto.trim());
  if (!m) return null;
  const [dia, mes, ano, h, min] = m.slice(1).map((x) => (x === undefined ? 0 : Number(x)));
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (ano < 1901 || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia || h > 23 || min > 59) return null;
  return { serie: (d.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000 + (h * 60 + min) / 1440, comHora: m[4] !== undefined };
}

/** A célula: o número vai como número (a planilha soma); o texto, como texto */
const celula = (v: string | number, ref: string, estilo: string) =>
  typeof v === "number"
    ? `<c r="${ref}"${estilo}><v>${Number.isFinite(v) ? v : 0}</v></c>`
    : `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;

function aba(linhas: (string | number)[][], negritoPrimeira: boolean, larguras?: number[], formatos?: (FormatoNumeroPlanilha | undefined)[], proprios: readonly string[] = []) {
  const cols = larguras ? `<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const estilo = (v: string | number, r: number, c: number) => {
    if (negritoPrimeira && r === 0) return ' s="1"';
    const f = typeof v === "number" ? formatos?.[c] : undefined;
    return !f ? "" : typeof f === "string" ? ESTILO_FORMATO[f] : ` s="${ESTILO_PROPRIO + proprios.indexOf(f.codigo)}"`;
  };
  const daLinha = (v: string | number, r: number, c: number) => {
    const ref = `${letra(c)}${r + 1}`;
    const data = r > 0 && typeof v === "string" && formatos?.[c] === "data" ? dataDoExcel(v) : null;
    return data ? celula(data.serie, ref, data.comHora ? ESTILO_DATA_HORA : ESTILO_DATA) : celula(v, ref, estilo(v, r, c));
  };
  const rows = linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => daLinha(v, r, c)).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${negritoPrimeira ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ""}${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

/**
 * Gera um .xlsx com as abas informadas (a 1ª linha da 1ª aba em negrito e congelada). `formatos` diz, coluna a
 * coluna, quais números são valor em reais ou percentual e quais textos são data.
 */
export function gerarXlsx(abas: { nome: string; linhas: (string | number)[][]; larguras?: number[]; formatos?: (FormatoNumeroPlanilha | undefined)[] }[]): Buffer {
  const ns = "http://schemas.openxmlformats.org/";
  const proprios = [...new Set(abas.flatMap((a) => (a.formatos ?? []).flatMap((f) => (typeof f === "object" ? [f.codigo] : []))))];
  return gerarZip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets>${abas.map((a, i) => `<sheet name="${esc(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${ns}package/2006/relationships">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${abas.length + 1}" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="${ns}spreadsheetml/2006/main"><numFmts count="${3 + proprios.length}"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy hh:mm"/>${proprios.map((c, i) => `<numFmt numFmtId="${NUMFMT_PROPRIO + i}" formatCode="${esc(c)}"/>`).join("")}</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${ESTILO_PROPRIO + proprios.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${[165, 166].map((n) => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join("")}${proprios.map((_, i) => `<xf numFmtId="${NUMFMT_PROPRIO + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...abas.map((a, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, aba(a.linhas, i === 0, a.larguras, a.formatos, proprios)]),
  ]);
}

/** CSV para o Excel brasileiro: separador `;` e BOM (acentos certos ao abrir com dois cliques). */
export function gerarCsv(linhas: string[][]) {
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const campo = (c: string) => {
    const v = String(protegerFormula(c ?? ""));
    return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return "﻿" + linhas.map((l) => l.map(campo).join(";")).join("\r\n") + "\r\n";
}
