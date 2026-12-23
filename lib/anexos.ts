/**
 * Regras de anexos (upload/visualização) — arquivo puro, usável no servidor e no client.
 *
 * O tipo do arquivo é decidido pelo CONTEÚDO (assinatura dos primeiros bytes), nunca
 * pelo `type` que o navegador/cliente declara nem pelo prefixo de um data URL: assim um
 * HTML/SVG disfarçado de "image/png" não entra, e o que já está gravado é servido com um
 * tipo seguro.
 */

export const TIPOS_IMAGEM = ["image/png", "image/jpeg", "image/webp", "image/heic", "image/gif"] as const;

export const TIPOS_DOCUMENTO = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

/** Anexos de OS, cliente e contrato: documentos e imagens. */
export const TIPOS_ANEXO: readonly string[] = [...TIPOS_DOCUMENTO, ...TIPOS_IMAGEM];

/** Tipos que podem abrir no navegador ("Visualizar"); o resto é sempre baixado. */
export const TIPOS_INLINE: readonly string[] = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];

/** Valor do atributo `accept` dos inputs de arquivo de anexo. */
export const ACCEPT_ANEXO = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.heic";

export const TAMANHO_MAX_ANEXO = 5 * 1024 * 1024; // 5 MB
/**
 * O que cabe num envio: a hospedagem recusa o corpo acima de ~4,5 MB antes de a rota rodar (a pessoa via "Erro de
 * conexão"). A tela diz 4 MB e confere antes de enviar; a foto maior é reduzida no aparelho.
 */
export const LIMITE_ENVIO_ANEXO = Math.floor(4.4 * 1024 * 1024);
export const ROTULO_LIMITE_ANEXO = "4 MB";
/** Dias em que o anexo excluído pode ser recuperado */
export const DIAS_ANEXO_EXCLUIDO = 30;
export const MAX_FOTOS_CHAMADO = 6;

export const MSG_TIPO_NAO_PERMITIDO = "Tipo de arquivo não permitido. Envie PDF, DOC, XLS ou imagem (JPG, PNG, WEBP).";
export const MSG_VIDEO = "Vídeo não é aceito como anexo.";
export const MSG_COMPACTADO = "Arquivo compactado não é aceito. Envie os arquivos separados.";
export const MSG_HEIC_NAO_ABRE = "Foto no formato HEIC (iPhone), que este navegador não abre. Envie em JPG ou pelo próprio iPhone.";
export const MSG_FOTO_ILEGIVEL = "Não foi possível abrir a imagem. Escolha outro arquivo.";
export const msgArquivoGrande = (bytes: number) =>
  `Arquivo de ${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB: o limite é ${ROTULO_LIMITE_ANEXO}. Reduza o arquivo e envie de novo.`;

export const podeVisualizarInline = (tipo: string) => TIPOS_INLINE.includes(tipo);

function comeca(bytes: Uint8Array, assinatura: number[], offset = 0) {
  if (bytes.length < offset + assinatura.length) return false;
  return assinatura.every((b, i) => bytes[offset + i] === b);
}

function extensao(nome: string) {
  const i = nome.lastIndexOf(".");
  return i >= 0 ? nome.slice(i + 1).toLowerCase() : "";
}

/**
 * Identifica o tipo real do arquivo pelos bytes iniciais. Retorna um MIME da lista
 * `TIPOS_ANEXO` ou `null` se não for um formato aceito.
 * Office (DOCX/XLSX são ZIP; DOC/XLS são OLE) é desambiguado pela extensão do nome.
 */
export function identificarTipo(bytes: Uint8Array, nome = ""): string | null {
  if (comeca(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (comeca(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (comeca(bytes, [0x52, 0x49, 0x46, 0x46]) && comeca(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (comeca(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (comeca(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif"; // GIF87a/GIF89a
  // HEIC/HEIF (fotos de iPhone): "ftyp" no byte 4 + marca heic/heix/heim/heis/mif1/msf1
  if (comeca(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
    const marca = String.fromCharCode(...bytes.slice(8, 12));
    if (["heic", "heix", "heim", "heis", "mif1", "msf1", "hevc"].includes(marca)) return "image/heic";
    return null;
  }
  const ext = extensao(nome);
  if (comeca(bytes, [0x50, 0x4b, 0x03, 0x04])) { // ZIP
    if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    // Planilha nova salva com o nome antigo (.xls): muito sistema exporta assim, e o Excel abre
    if (ext === "xlsx" || ext === "xls") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return null;
  }
  if (comeca(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) { // OLE (Office antigo)
    if (ext === "doc") return "application/msword";
    if (ext === "xls") return "application/vnd.ms-excel";
    // Com senha, o Office grava o .docx/.xlsx neste formato: continua sendo o documento da pessoa
    if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (ext === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return null;
  }
  return null;
}

/**
 * Por que o arquivo não entra, quando dá para dizer mais do que "tipo não permitido": vídeo e compactado (pelos bytes).
 * null = vale a mensagem comum da tela.
 */
export function motivoEspecifico(bytes: Uint8Array): string | null {
  if (comeca(bytes, [0x66, 0x74, 0x79, 0x70], 4)) { // MP4, MOV, 3GP (o HEIC também começa assim, mas é foto)
    return identificarTipo(bytes) === "image/heic" || String.fromCharCode(...bytes.slice(8, 11)) === "avi" ? null : MSG_VIDEO; // "avif": foto
  }
  if (comeca(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return MSG_VIDEO; // WEBM, MKV
  if (comeca(bytes, [0x52, 0x49, 0x46, 0x46]) && comeca(bytes, [0x41, 0x56, 0x49, 0x20], 8)) return MSG_VIDEO; // AVI
  if (comeca(bytes, [0x50, 0x4b, 0x03, 0x04]) || comeca(bytes, [0x52, 0x61, 0x72, 0x21]) || comeca(bytes, [0x37, 0x7a, 0xbc, 0xaf])) return MSG_COMPACTADO;
  return null;
}

const NOME_MAX = 200;

/**
 * Nome de arquivo seguro para gravar/exibir: sem caminho, sem caracteres de controle nem os que invertem a leitura
 * ("foto[invertido]gpj.exe"), com os acentos numa forma só (o Mac e o iPhone mandam "a" + "~") e, se for longo demais,
 * cortado ANTES da extensão. Sem ela, a planilha de nome comprido era recusada; e o corte no meio de um emoji deixava
 * meio caractere, que derrubava o download.
 */
export function nomeSeguro(nome: string): string {
  const base = nome.split(/[\\/]/).pop() ?? "";
  const limpo = [...base.normalize("NFC")]
    // eslint-disable-next-line no-control-regex
    .filter((c) => !/[\u0000-\u001f\u007f-\u009f"<>\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(c) && !(c.length === 1 && c >= "\ud800" && c <= "\udfff"))
    .join("").trim();
  if (limpo.length <= NOME_MAX) return limpo || "arquivo";
  const ext = /\.[a-z0-9]{1,8}$/i.exec(limpo)?.[0] ?? "";
  let corpo = "";
  for (const c of limpo.slice(0, limpo.length - ext.length)) { if (corpo.length + c.length > NOME_MAX - ext.length) break; corpo += c; }
  return corpo.trimEnd() + ext;
}
