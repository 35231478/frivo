/**
 * FOTO DO EQUIPAMENTO — o formato de cada valor de `equipamentos.fotos` (puro: serve no servidor e no navegador).
 *
 * A coluna continua sendo uma lista de textos, e cada item pode estar em UM de dois formatos:
 *  - "data-url": `data:image/…;base64,…` — a imagem inteira dentro do banco (todas as fotos de antes desta leva, e a
 *    gravação nova quando o armazenamento está desligado);
 *  - "arquivo":  `arquivo:<chave>` — a imagem mora fora do banco (lib/arquivos), na chave
 *    `<empresa>/equipamento-foto/<aaaa>/<mm>/<32 hex>.<ext>`.
 * Qualquer outra coisa (texto antigo, URL solta, HTML) é "invalido" e nunca vira imagem na tela.
 *
 * Quem MOSTRA a foto não decide sozinho: usa `srcDaFoto` (aqui) no navegador e lib/arquivos/foto-equipamento no
 * servidor. A data URL continua indo direto para o <img>, como sempre; a de arquivo vira o endereço de uma rota que já
 * confere a permissão (escritório, portal), com o id da foto no endereço (cache certo e sem depender
 * da posição dela na lista).
 */

export const PREFIXO_ARQUIVO = "arquivo:";

export type FormatoFoto = "data-url" | "arquivo" | "invalido";

/** A chave que a foto de equipamento usa no armazenamento (sem a empresa conferida: isso é do servidor) */
const CHAVE_FOTO = /^[A-Za-z0-9_-]{1,64}\/equipamento-foto\/\d{4}\/\d{2}\/([0-9a-f]{32})\.[a-z0-9]{1,5}$/;
const DATA_URL_IMAGEM = /^data:image\/[a-z0-9.+-]+(?:;[^;,]*)*;base64,/i;

export function formatoDaFoto(valor: unknown): FormatoFoto {
  if (typeof valor !== "string" || !valor) return "invalido";
  if (valor.startsWith(PREFIXO_ARQUIVO)) return CHAVE_FOTO.test(valor.slice(PREFIXO_ARQUIVO.length)) ? "arquivo" : "invalido";
  return DATA_URL_IMAGEM.test(valor) ? "data-url" : "invalido";
}

export const ehFotoArquivo = (valor: unknown): valor is string => formatoDaFoto(valor) === "arquivo";
export const ehFotoDataUrl = (valor: unknown): valor is string => formatoDaFoto(valor) === "data-url";

/** A chave do armazenamento de uma foto "arquivo:" (null para os outros formatos) */
export const chaveDaFoto = (valor: unknown): string | null => (ehFotoArquivo(valor) ? valor.slice(PREFIXO_ARQUIVO.length) : null);

/** O valor gravado na lista para uma chave do armazenamento */
export const fotoDaChave = (chave: string): string => `${PREFIXO_ARQUIVO}${chave}`;

/**
 * O id curto e estável de uma foto "arquivo:" (os 32 hex do nome da chave). É o que vai no endereço da rota para ela
 * achar A foto (e não "a 2ª da lista", que muda quando alguém reordena). null para data URL.
 */
export const idDaFotoArquivo = (valor: unknown): string | null => {
  const chave = chaveDaFoto(valor);
  return chave ? CHAVE_FOTO.exec(chave)![1] : null;
};

/**
 * O endereço para o <img>. `rota` é a rota que serve a foto naquela tela, SEM query (ex.:
 * `/api/equipamentos/<id>/foto`); ela recebe `?f=<id da foto>`.
 *  - data URL → a própria data URL (como sempre);
 *  - arquivo  → `<rota>?f=<id>`;
 *  - inválido → null (a tela mostra "sem foto").
 */
export function srcDaFoto(valor: unknown, rota: string): string | null {
  const f = formatoDaFoto(valor);
  if (f === "data-url") return valor as string;
  if (f === "arquivo") return `${rota}?f=${idDaFotoArquivo(valor)}`;
  return null;
}

/** As fotos de uma lista que viram imagem na tela (a ordem fica; o que é inválido sai) */
export const srcsDasFotos = (fotos: readonly unknown[] | null | undefined, rota: string): string[] =>
  (fotos ?? []).map((v) => srcDaFoto(v, rota)).filter((s): s is string => !!s);

/** Rotas que servem a foto do equipamento, uma por público (cada uma confere a própria permissão) */
export const ROTA_FOTO = {
  /** Escritório: Equipamentos › Visualizar */
  escritorio: (equipamentoId: string) => `/api/equipamentos/${encodeURIComponent(equipamentoId)}/foto`,
  /** Portal do cliente: só equipamento do cliente logado */
  portal: (equipamentoId: string) => `/api/portal/equipamentos/${encodeURIComponent(equipamentoId)}/foto`,
} as const;
