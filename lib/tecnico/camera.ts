/**
 * "Foto somente pela câmera" (Equipes › App do colaborador): além do `capture` no campo (que no celular
 * abre a câmera direto, sem galeria), o app confere que o arquivo ACABOU de ser criado. Foto de câmera
 * nasce agora; arquivo escolhido da galeria ou de uma pasta traz a data de quando foi tirado/salvo.
 * É uma segunda barreira (pega o navegador que ignora o `capture`), não um laudo: há aparelho que
 * regrava a data ao escolher da galeria — nesses, vale o `capture`.
 */
export const TOLERANCIA_CAMERA_MS = 5 * 60 * 1000;

export function fotoTiradaAgora(arquivo: { lastModified?: number }, agora = Date.now(), toleranciaMs = TOLERANCIA_CAMERA_MS): boolean {
  const quando = Number(arquivo.lastModified);
  // Sem data (navegador não informa): não dá para dizer que é antiga — passa, o `capture` já restringiu
  if (!Number.isFinite(quando) || quando <= 0) return true;
  return agora - quando <= toleranciaMs;
}

export const MSG_SO_CAMERA = "A empresa só aceita foto tirada na hora, pela câmera. Fotos da galeria ficam bloqueadas.";

/**
 * Onde a foto é tirada no app. P-06 (g3-44): cada ponto de foto do app diz o seu, e `podeGaleria` decide.
 * - equipamento: fotos de serviço do equipamento (antes, depois, itens do checklist, foto do problema, Atenção,
 *   unidade externa, câmera rápida);
 * - ficha: a foto do cadastro na ficha do equipamento; cadastro: a foto do equipamento no Novo equipamento;
 * - etiqueta: a etiqueta (Novo equipamento, unidade externa, leitor de etiqueta);
 * - pausa e servicoExtra: as outras fotos de prova, que seguem a chave como antes;
 * - geralOs, despesa e chat: fotos que são documento, galeria sempre;
 * - veiculo: as fotos do veículo pedidas pelo escritório, só pela câmera (como antes; não são de OS).
 */
export type OndeFoto = "equipamento" | "ficha" | "cadastro" | "etiqueta" | "pausa" | "servicoExtra" | "geralOs" | "despesa" | "chat" | "veiculo";

/** P-06: as fotos gerais da OS, o cupom da despesa e o anexo do chat aceitam a galeria mesmo com "Foto somente pela câmera" */
export const GALERIA_SEMPRE: ReadonlySet<OndeFoto> = new Set<OndeFoto>(["geralOs", "despesa", "chat"]);
/** As fotos do veículo seguem só pela câmera, qualquer que seja a chave */
export const CAMERA_SEMPRE: ReadonlySet<OndeFoto> = new Set<OndeFoto>(["veiculo"]);

/**
 * A regra ÚNICA da galeria no app (P-06): a chave "Foto somente pela câmera" da empresa (padrão de fábrica: desligada)
 * vale para as fotos de serviço do equipamento, a ficha, o cadastro e a etiqueta (e a pausa e o serviço extra, como
 * antes). Desligada, a galeria fica liberada nelas. As fotos que são documento aceitam a galeria sempre.
 */
export function podeGaleria(config: { fotoSomenteCamera: boolean }, onde: OndeFoto): boolean {
  if (CAMERA_SEMPRE.has(onde)) return false;
  if (GALERIA_SEMPRE.has(onde)) return true;
  return !config.fotoSomenteCamera;
}

/** Foto da galeria lançada como Geral da OS: com a chave ligada, ela não passa para um equipamento */
export const MSG_GALERIA_SO_GERAL = "Foto da galeria fica em Geral da OS.";
