/**
 * FRIVO IA, FASE 3 (Entrega A) — os documentos do "Elaborar com a IA": as regras puras (tipos aceitos, tamanhos,
 * partes, mensagens). A gravação e o envio à Anthropic ficam em documentos-server.ts.
 *
 * Aceitos: PDF (projeto, memorial, termo de referência, edital) e planilha (.xlsx ou .csv, lida como texto, com o
 * número da linha). DWG não é lido: a tela pede o PDF. O tipo é decidido pelos BYTES, nunca pelo nome.
 */

/** Cada parte enviada pela tela: abaixo do limite de corpo da hospedagem (~4,5 MB) com folga */
export const PARTE_MAX_BYTES = 3 * 1024 * 1024;
/** Um documento: o limite de uma requisição da API para PDF (32 MB) */
export const DOCUMENTO_MAX_BYTES = 32 * 1024 * 1024;
/** Páginas de um PDF (limite da API por requisição) */
export const PAGINAS_MAX_DOCUMENTO = 600;
/**
 * Páginas somadas de todos os documentos do orçamento. Cada página custa (texto e imagem) na pergunta; o cache
 * barateia a partir da segunda, mas a primeira lê tudo. 300 páginas cobrem um projeto com memorial e edital.
 */
export const PAGINAS_MAX_ORCAMENTO = 300;
/** Documentos por orçamento */
export const DOCUMENTOS_MAX = 10;
/** Planilha: no máximo este tamanho (o leitor da casa) e este texto enviado à IA */
export const PLANILHA_MAX_BYTES = 2 * 1024 * 1024;
export const PLANILHA_MAX_CARACTERES = 200_000;

export const MIME_PDF = "application/pdf";
export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const MIME_CSV = "text/csv";
export type MimeDocumento = typeof MIME_PDF | typeof MIME_XLSX | typeof MIME_CSV;

export const MSG_DWG = "O arquivo DWG não é lido. Envie o projeto em PDF (no AutoCAD: Plotar, impressora PDF).";
export const MSG_TIPO = "Envie PDF ou planilha (.xlsx ou .csv).";
export const MSG_TAMANHO = `Documento maior que ${DOCUMENTO_MAX_BYTES / 1024 / 1024} MB. Divida o PDF em partes menores.`;
export const MSG_PAGINAS = `PDF com mais de ${PAGINAS_MAX_DOCUMENTO} páginas. Divida em partes menores.`;
export const MSG_PAGINAS_ORCAMENTO = `Passa de ${PAGINAS_MAX_ORCAMENTO} páginas somadas neste orçamento. Envie só as partes que importam.`;
export const MSG_LIMITE_DOCUMENTOS = `Este orçamento já tem ${DOCUMENTOS_MAX} documentos. Exclua um para enviar outro.`;

/** Quantas partes a tela manda para um arquivo deste tamanho */
export const partesDe = (tamanho: number) => Math.max(1, Math.ceil(tamanho / PARTE_MAX_BYTES));

const comeca = (b: Uint8Array, ...bytes: number[]) => bytes.every((v, i) => b[i] === v);

/**
 * O tipo pelos primeiros bytes. PDF: "%PDF". Planilha .xlsx: zip ("PK"). DWG: "AC10" (recusado com o pedido do
 * PDF). CSV: texto sem bytes nulos e com o nome .csv (texto solto sem o nome não é aceito).
 */
export function tipoDocumento(bytes: Uint8Array, nome: string): { ok: true; mime: MimeDocumento } | { ok: false; erro: string } {
  if (comeca(bytes, 0x25, 0x50, 0x44, 0x46)) return { ok: true, mime: MIME_PDF };
  if (comeca(bytes, 0x41, 0x43, 0x31, 0x30) || /\.dwg$/i.test(nome)) return { ok: false, erro: MSG_DWG };
  if (comeca(bytes, 0x50, 0x4b, 0x03, 0x04) && /\.xlsx$/i.test(nome)) return { ok: true, mime: MIME_XLSX };
  if (/\.csv$/i.test(nome) && !bytes.subarray(0, 4096).includes(0)) return { ok: true, mime: MIME_CSV };
  return { ok: false, erro: MSG_TIPO };
}

/** O que a tela anuncia antes de mandar as partes: nome e tamanho conferidos antes de receber qualquer byte */
export function conferirAnuncio(nome: string, tamanho: number): string | null {
  if (/\.dwg$/i.test(nome)) return MSG_DWG;
  if (!/\.(pdf|xlsx|csv)$/i.test(nome)) return MSG_TIPO;
  if (!Number.isInteger(tamanho) || tamanho <= 0) return "Arquivo vazio. Envie outro.";
  if (tamanho > DOCUMENTO_MAX_BYTES) return MSG_TAMANHO;
  if (/\.(xlsx|csv)$/i.test(nome) && tamanho > PLANILHA_MAX_BYTES) return `Planilha maior que ${PLANILHA_MAX_BYTES / 1024 / 1024} MB.`;
  return null;
}

/** O nome do arquivo como a tela mostra (sem caminho, sem caracteres de controle, até 150 letras) */
export function limparNome(nome: string): string {
  const base = (nome.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (base || "documento").slice(0, 150);
}

/**
 * A planilha vira texto para a IA, com o número da linha à frente ("Linha 12: ..."), para a resposta citar a linha.
 * Células vazias no fim da linha somem; linhas vazias também (o número continua o da planilha).
 */
export function planilhaComoTexto(tabela: (string | number | null)[][], max = PLANILHA_MAX_CARACTERES): { texto: string; cortada: boolean } {
  const linhas: string[] = [];
  let total = 0;
  for (let i = 0; i < tabela.length; i++) {
    const celulas = tabela[i].map((c) => (c == null ? "" : String(c).replace(/\s+/g, " ").trim()));
    while (celulas.length && !celulas[celulas.length - 1]) celulas.pop();
    if (!celulas.length) continue;
    const linha = `Linha ${i + 1}: ${celulas.join(" | ")}`;
    if (total + linha.length + 1 > max) return { texto: linhas.join("\n"), cortada: true };
    linhas.push(linha);
    total += linha.length + 1;
  }
  return { texto: linhas.join("\n"), cortada: false };
}

/**
 * A planilha com várias abas: cada aba com o nome antes ("Aba Quantitativos:") e as linhas dela numeradas como na
 * planilha. Aba vazia some. Uma aba só: igual a planilhaComoTexto. O limite de caracteres vale para o arquivo todo.
 */
export function abasComoTexto(abas: readonly { nome: string; tabela: (string | number | null)[][] }[], max = PLANILHA_MAX_CARACTERES): { texto: string; cortada: boolean } {
  const comDados = abas.filter((a) => planilhaComoTexto(a.tabela, max).texto);
  if (comDados.length <= 1) return comDados[0] ? planilhaComoTexto(comDados[0].tabela, max) : { texto: "", cortada: false };
  const partes: string[] = [];
  let total = 0;
  for (const a of comDados) {
    const cabeca = `Aba ${a.nome.replace(/\s+/g, " ").trim().slice(0, 60) || "sem nome"}:`;
    const resto = max - total - cabeca.length - 1;
    if (resto <= 0) return { texto: partes.join("\n"), cortada: true };
    const corpo = planilhaComoTexto(a.tabela, resto);
    if (corpo.texto) partes.push(cabeca, corpo.texto);
    total += cabeca.length + corpo.texto.length + 2;
    if (corpo.cortada) return { texto: partes.join("\n"), cortada: true };
  }
  return { texto: partes.join("\n"), cortada: false };
}

/** O número da linha da planilha no trecho citado (a citação de texto traz a posição do caractere) */
export function linhaDoTrecho(texto: string, inicio: number): number | null {
  const antes = texto.slice(0, Math.max(0, inicio));
  const inicioLinha = antes.lastIndexOf("\n") + 1;
  const m = /^Linha (\d+):/.exec(texto.slice(inicioLinha, inicioLinha + 20));
  return m ? Number(m[1]) : null;
}

export type StatusDocumento = "ENVIANDO" | "PRONTO" | "ERRO";

export interface DocumentoIA {
  id: string;
  nome: string;
  mime: string;
  tamanho: number;
  paginas: number | null;
  status: StatusDocumento;
  erro: string | null;
  criadoEm: string;
  /** O arquivo ainda está guardado no Frivo e abre no navegador. Sem o armazenamento ligado, o PDF sai do banco depois
   * de enviado à Anthropic: continua respondendo perguntas, mas não abre mais (nem a página citada) */
  guardado: boolean;
}

/** Sem o armazenamento ligado, o PDF já saiu do banco e a cópia na Anthropic venceu */
export const msgArquivoNaoGuardado = (nome: string) => `"${nome}" precisa ser enviado de novo para continuar nas perguntas.`;

/** "12 páginas · 4,1 MB" / "Planilha · 120 KB" */
export function resumoDocumento(d: Pick<DocumentoIA, "mime" | "tamanho" | "paginas">): string {
  const mb = d.tamanho / 1024 / 1024;
  const tam = mb >= 1 ? `${mb.toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(d.tamanho / 1024))} KB`;
  if (d.mime === MIME_PDF) return d.paginas ? `${d.paginas} ${d.paginas === 1 ? "página" : "páginas"} · ${tam}` : tam;
  return `Planilha · ${tam}`;
}
