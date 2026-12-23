/**
 * Leitura de QR Code no navegador, em QUALQUER navegador — inclusive iPhone (Safari e Chrome do iOS,
 * que usam o WebKit e não têm o `BarcodeDetector`). Tudo acontece NO APARELHO: nada vai para a rede,
 * então lê sem sinal.
 *
 * Dois motores:
 *  - "nativo": o `BarcodeDetector` do navegador, quando ele existe E lê QR de verdade (há navegadores
 *    que têm a classe mas nenhum formato — aí não serve);
 *  - "jsqr": a biblioteca jsQR, que lê o QR dos pixels de um canvas. É o que vale no iPhone e o
 *    reserva de todos os outros (se o nativo falhar no meio, a leitura passa para ele).
 *
 * As fontes: o vídeo da câmera (um quadro por vez) ou uma FOTO do QR (quando a câmera não abre).
 *
 * O jsQR (cerca de 45 kB) não vem no pacote da tela: é baixado quando a câmera abre ou na primeira leitura de foto
 * (R1, g2-71, g3-46). O service worker guarda esse arquivo junto com os outros do app, então a leitura sem sinal
 * continua valendo.
 */
type FuncaoJsQr = typeof import("jsqr").default;

export type MotorQr = "nativo" | "jsqr";

let jsQR: FuncaoJsQr | null = null;
let carregandoJsQr: Promise<FuncaoJsQr | null> | null = null;

/** Baixa o jsQR uma vez (pedidos ao mesmo tempo esperam o mesmo). null = não carregou; a próxima chamada tenta de novo. */
export function carregarLeitorQr(): Promise<FuncaoJsQr | null> {
  if (jsQR) return Promise.resolve(jsQR);
  carregandoJsQr ??= import("jsqr")
    .then((m) => (jsQR = ((m as { default?: FuncaoJsQr }).default ?? (m as unknown as FuncaoJsQr))))
    .catch(() => { carregandoJsQr = null; return null; });
  return carregandoJsQr;
}

/** Lado (px) do quadro da câmera entregue ao jsQR: menor = mais rápido; 480 lê bem um QR enquadrado */
export const LADO_QUADRO = 480;
/** Tamanhos (maior lado, px) tentados numa FOTO: a foto vem grande; reduzir ajuda o QR pequeno e o ruído */
export const LADOS_FOTO = [1600, 1000, 600] as const;

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Lê um QR dos pixels (RGBA). `completo` tenta também o QR invertido (claro sobre escuro) — mais
 * lento, usado na foto; na câmera, o próximo quadro é a nova tentativa. Antes de o jsQR chegar, null (e o download
 * começa): na câmera, o quadro seguinte já lê.
 */
export function lerQrDosPixels(dados: Uint8ClampedArray, largura: number, altura: number, completo = false): string | null {
  if (!largura || !altura || dados.length < largura * altura * 4) return null;
  if (!jsQR) { void carregarLeitorQr(); return null; }
  try {
    return texto(jsQR(dados, largura, altura, { inversionAttempts: completo ? "attemptBoth" : "dontInvert" })?.data);
  } catch {
    return null;
  }
}

type FonteImagem = HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement;
export type DetectorNativo = (fonte: FonteImagem) => Promise<string | null>;

interface ClasseBarcodeDetector {
  new (o: { formats: string[] }): { detect: (fonte: unknown) => Promise<{ rawValue?: string }[]> };
  getSupportedFormats?: () => Promise<string[]>;
}

/**
 * Leva de campo 05/12 — T3 (11): os códigos de barras que uma etiqueta de equipamento costuma ter (nº de série). Só o
 * detector nativo lê barras (Android/Chrome); onde não há (iPhone), vale o QR pelo jsQR, a foto da etiqueta e o digitado.
 */
export const FORMATOS_ETIQUETA = ["qr_code", "code_128", "code_39", "code_93", "codabar", "ean_13", "ean_8", "upc_a", "upc_e", "itf", "data_matrix"] as const;

/**
 * O detector nativo do navegador — só quando ele existe e lê QR. Senão, null (vale o jsQR). `formatos`: além do QR, o
 * que mais ler (só os que o navegador suporta; o QR é sempre exigido).
 */
export async function detectorNativo(formatos: readonly string[] = ["qr_code"]): Promise<DetectorNativo | null> {
  const Classe = (globalThis as { BarcodeDetector?: ClasseBarcodeDetector }).BarcodeDetector;
  if (typeof Classe !== "function") return null;
  try {
    const suportados = typeof Classe.getSupportedFormats === "function" ? await Classe.getSupportedFormats() : ["qr_code"];
    if (!suportados.includes("qr_code")) return null;
    const detector = new Classe({ formats: formatos.filter((f) => f === "qr_code" || suportados.includes(f)) });
    return async (fonte) => texto((await detector.detect(fonte))[0]?.rawValue);
  } catch {
    return null;
  }
}

/** O recorte QUADRADO central de uma imagem (é o que o visor mostra) e o tamanho final. */
export function recorteCentral(largura: number, altura: number, ladoMax: number = LADO_QUADRO): { sx: number; sy: number; lado: number; destino: number } {
  const lado = Math.min(largura, altura);
  return { sx: Math.round((largura - lado) / 2), sy: Math.round((altura - lado) / 2), lado, destino: Math.max(1, Math.min(lado, ladoMax)) };
}

/** A imagem inteira reduzida para caber em `ladoMax` (nunca amplia). */
export function reducao(largura: number, altura: number, ladoMax: number): { largura: number; altura: number } {
  const fator = Math.min(1, ladoMax / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * fator)), altura: Math.max(1, Math.round(altura * fator)) };
}

const contexto = (canvas: HTMLCanvasElement) => canvas.getContext("2d", { willReadFrequently: true });

/** Lê o QR do quadro atual do vídeo (recorte central), com o jsQR. null = neste quadro, nada. */
export function lerQrDoVideo(video: HTMLVideoElement, canvas: HTMLCanvasElement): string | null {
  const { videoWidth: w, videoHeight: h } = video;
  if (!w || !h) return null;
  const { sx, sy, lado, destino } = recorteCentral(w, h);
  canvas.width = destino; canvas.height = destino;
  const ctx = contexto(canvas);
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, lado, lado, 0, 0, destino, destino);
  return lerQrDosPixels(ctx.getImageData(0, 0, destino, destino).data, destino, destino);
}

/**
 * Lê o QR de um canvas já desenhado (uma FOTO parada — ex.: o quadro que a câmera rápida acabou de
 * capturar), tentando alguns tamanhos. Não altera o canvas de origem. null = sem QR legível.
 */
export function lerQrDoCanvas(origem: HTMLCanvasElement, lados: readonly number[] = LADOS_FOTO): string | null {
  const { width: largura, height: altura } = origem;
  if (!largura || !altura) return null;
  const canvas = document.createElement("canvas");
  const ctx = contexto(canvas);
  if (!ctx) return null;
  for (const ladoMax of lados) {
    const d = reducao(largura, altura, ladoMax);
    canvas.width = d.largura; canvas.height = d.altura;
    ctx.drawImage(origem, 0, 0, d.largura, d.altura);
    const v = lerQrDosPixels(ctx.getImageData(0, 0, d.largura, d.altura).data, d.largura, d.altura, true);
    if (v) return v;
    if (d.largura === largura && d.altura === altura) break;
  }
  return null;
}

/** Abre o arquivo de imagem (foto do QR) como algo que o canvas desenha. */
async function abrirImagem(arquivo: Blob): Promise<{ imagem: ImageBitmap | HTMLImageElement; largura: number; altura: number; fechar: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(arquivo);
      return { imagem: bitmap, largura: bitmap.width, altura: bitmap.height, fechar: () => bitmap.close?.() };
    } catch { /* formato que o createImageBitmap não abre: tenta pela tag <img> */ }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error("imagem inválida")); img.src = url; });
    return { imagem: img, largura: img.naturalWidth, altura: img.naturalHeight, fechar: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/**
 * Lê o QR de uma FOTO (a saída quando a câmera ao vivo não abre). Tenta o detector nativo e, depois,
 * o jsQR em alguns tamanhos. null = não achou QR na foto. Lança se o arquivo não for uma imagem.
 */
export async function lerQrDaFoto(arquivo: Blob, nativo?: DetectorNativo | null): Promise<string | null> {
  const { imagem, largura, altura, fechar } = await abrirImagem(arquivo);
  try {
    if (!largura || !altura) return null;
    if (nativo) {
      try { const v = await nativo(imagem); if (v) return v; } catch { /* segue para o jsQR */ }
    }
    await carregarLeitorQr();
    const canvas = document.createElement("canvas");
    const ctx = contexto(canvas);
    if (!ctx) return null;
    for (const ladoMax of LADOS_FOTO) {
      const d = reducao(largura, altura, ladoMax);
      canvas.width = d.largura; canvas.height = d.altura;
      ctx.drawImage(imagem, 0, 0, d.largura, d.altura);
      const v = lerQrDosPixels(ctx.getImageData(0, 0, d.largura, d.altura).data, d.largura, d.altura, true);
      if (v) return v;
      if (d.largura === largura && d.altura === altura) break; // a foto já é menor que isto: reduzir mais não muda
    }
    return null;
  } finally {
    fechar();
  }
}

/** Um código achado na foto: o formato (do BarcodeDetector) e o valor */
export interface CodigoLido { formato: string; valor: string }
/** Lê TODOS os códigos de uma imagem (o nativo com os formatos da etiqueta); [] quando não há nada */
export type DetectorTodos = (fonte: FonteImagem) => Promise<CodigoLido[]>;

/** O detector nativo para TODOS os códigos da etiqueta (QR + barras). null onde o navegador não tem (vale o jsQR) */
export async function detectorTodosNativo(formatos: readonly string[] = FORMATOS_ETIQUETA): Promise<DetectorTodos | null> {
  const Classe = (globalThis as { BarcodeDetector?: ClasseBarcodeDetector }).BarcodeDetector;
  if (typeof Classe !== "function") return null;
  try {
    const suportados = typeof Classe.getSupportedFormats === "function" ? await Classe.getSupportedFormats() : ["qr_code"];
    const usar = formatos.filter((f) => suportados.includes(f));
    if (!usar.length) return null;
    const detector = new Classe({ formats: usar });
    return async (fonte) => ((await detector.detect(fonte)) as { rawValue?: string; format?: string }[])
      .map((c) => ({ formato: c.format ?? "", valor: texto(c.rawValue) ?? "" })).filter((c) => c.valor);
  } catch {
    return null;
  }
}

/**
 * Separa os códigos da foto: o QR (o primeiro) e os códigos de barras (sem repetir), na ordem em que vieram.
 * Puro — o teste usa sem câmera.
 */
export function separarCodigos(codigos: readonly CodigoLido[]): { qr: string | null; barras: string[] } {
  const qr = codigos.find((c) => c.formato === "qr_code")?.valor ?? null;
  const barras = [...new Set(codigos.filter((c) => c.formato !== "qr_code").map((c) => c.valor))];
  return { qr, barras };
}

/**
 * Correção T3 (campo 05/12): na etiqueta da ELGIN a série costuma estar num adesivo de código de barras à parte. Da
 * MESMA foto da etiqueta, lê o QR e os códigos de barras (BarcodeDetector, quando o aparelho tem; o jsQR só lê QR,
 * então no iPhone vale o QR e a leitura do texto). Lança se o arquivo não for uma imagem.
 */
export async function lerCodigosDaFoto(arquivo: Blob, todos?: DetectorTodos | null): Promise<{ qr: string | null; barras: string[] }> {
  const detector = todos === undefined ? await detectorTodosNativo() : todos;
  let achados: CodigoLido[] = [];
  if (detector) {
    const { imagem, fechar } = await abrirImagem(arquivo);
    try { achados = await detector(imagem); } catch { achados = []; } finally { fechar(); }
  }
  const r = separarCodigos(achados);
  if (!r.qr) r.qr = await lerQrDaFoto(arquivo, null).catch(() => null);
  return r;
}

/* ───────── a câmera ───────── */

/** Por que a câmera não abriu — sempre com a saída (foto ou código digitado). */
export function motivoSemCamera(erro: unknown): string {
  const nome = (erro as { name?: string } | null)?.name ?? "";
  const bloqueada = nome === "NotAllowedError" || nome === "SecurityError";
  return `${causaSemCamera(erro)} ${bloqueada ? "Libere o acesso, tire" : "Tire"} uma foto do QR ou digite o código.`;
}

/** Só a causa de a câmera ao vivo não ter aberto (quem mostra diz a saída que tem a oferecer). */
export function causaSemCamera(erro: unknown): string {
  const nome = (erro as { name?: string } | null)?.name ?? "";
  if (nome === "NotAllowedError" || nome === "SecurityError") return "Câmera bloqueada neste navegador.";
  if (nome === "NotFoundError" || nome === "OverconstrainedError") return "Nenhuma câmera encontrada.";
  if (nome === "NotReadableError" || nome === "AbortError") return "A câmera está em uso por outro app.";
  if (nome === "SemApiCamera") return "Este navegador não abre a câmera aqui.";
  return "Não foi possível abrir a câmera. Tente de novo.";
}

export const MSG_SEM_API_CAMERA = "Este navegador não abre a câmera aqui. Tire uma foto do QR ou digite o código.";
export const MSG_FOTO_SEM_QR = "Nenhum QR encontrado nesta foto. Enquadre o código inteiro, de perto, e tente de novo.";
export const MSG_FOTO_INVALIDA = "Não foi possível abrir a foto. Tire outra ou digite o código.";

/**
 * Pede a câmera traseira (getUserMedia). Se o aparelho não tiver "traseira" (notebook, alguns
 * tablets), aceita qualquer câmera. Lança o erro do navegador quando ela não abre.
 */
export async function abrirCamera(op: {
  /** Pede resolução alta (fotos), não só o bastante para ler QR */ alta?: boolean;
  /** App de campo, item 3: a câmera da frente (a troca de câmera da câmera do app) */ frente?: boolean;
} = {}): Promise<MediaStream> {
  const midia = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  // O jsQR desce enquanto a pessoa responde ao pedido da câmera: na primeira leitura ele já está aqui
  void carregarLeitorQr();
  if (!midia?.getUserMedia) throw Object.assign(new Error(MSG_SEM_API_CAMERA), { name: "SemApiCamera" });
  try {
    return await midia.getUserMedia({ video: { facingMode: { ideal: op.frente ? "user" : "environment" }, ...(op.alta && { width: { ideal: 1920 }, height: { ideal: 1080 } }) }, audio: false });
  } catch (e) {
    if ((e as { name?: string })?.name !== "OverconstrainedError") throw e;
    return midia.getUserMedia({ video: true, audio: false });
  }
}

export const pararCamera = (stream: MediaStream | null | undefined) => { stream?.getTracks().forEach((t) => t.stop()); };
