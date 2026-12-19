// @vitest-environment happy-dom
/**
 * FOTO EM PÉ na tela: a câmera do equipamento (sequência) e a câmera rápida, com o quadro do vídeo em pé (o app fica em
 * retrato) e um `devicemotion` de celular deitado: a foto guardada sai deitada (largura > altura), girada no sentido
 * certo; com o celular em pé nada muda. O toque que abre a câmera pede o sensor (iOS) dentro do próprio toque.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/qr/leitor", () => ({
  abrirCamera: vi.fn(async () => ({ getTracks: () => [{ stop: () => undefined }] })), pararCamera: vi.fn(), causaSemCamera: () => "sem câmera",
  lerQrDaFoto: vi.fn(async () => null), lerQrDoCanvas: vi.fn(() => null),
}));
// A foto que a câmera entrega ao caminho de sempre (redução + marca d'água): aqui só se registra que chegou
vi.mock("@/components/tecnico/captura", () => ({ processarFoto: vi.fn(async () => "data:image/jpeg;base64,FOTO"), BotaoFoto: () => null }));
const adicionadas = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/tecnico/offline/rapida", async () => {
  const { SESSAO_VAZIA } = await import("@/lib/tecnico/camera-rapida");
  return { EVENTO_RAPIDA: "frivo:rapida", guardaDo: () => ({ sessao: async () => SESSAO_VAZIA, adicionar: async (...a: unknown[]) => { adicionadas.push(a); } }) };
});
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { marcaDagua: {} }, motor: { banco: {} }, usuario: { id: "u1", nome: "João" } }),
}));

/* ───────── o aparelho: câmera com o quadro EM PÉ (1080 × 1920) e o canvas que registra o desenho ───────── */
let fotos: { largura: number; altura: number }[];
let giros: number[];
function ligarAparelho() {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: () => undefined, translate: () => undefined, rotate: (r: number) => giros.push(Math.round((r * 180) / Math.PI)), getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }) });
  // a FOTO (o quadro que vai para a marca d'água e para o aparelho) é o canvas que vira JPEG
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value(this: HTMLCanvasElement, cb: (b: Blob) => void) { fotos.push({ largura: this.width, altura: this.height }); cb(new Blob([new Uint8Array([9])], { type: "image/jpeg" })); } });
  Object.defineProperty(HTMLCanvasElement.prototype, "toDataURL", { configurable: true, value: () => "data:image/jpeg;base64,MINI" });
}
/** O sensor como o Chrome do Android manda (convenção W3C) */
const mover = (x: number, y: number) => act(async () => { window.dispatchEvent(Object.assign(new Event("devicemotion"), { accelerationIncludingGravity: { x, y, z: 0 } })); });
const DEITADO = [9.8, 0] as const; // lado direito para cima (topo do celular apontando para a esquerda)
const EM_PE = [0, 9.8] as const;

let caixa: HTMLDivElement; let root: Root;
const original = (window as any).DeviceMotionEvent;
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}
beforeEach(async () => {
  fotos = []; giros = []; adicionadas.length = 0;
  ligarAparelho();
  (window as any).DeviceMotionEvent = function DeviceMotionEvent() {}; // Android: sem licença a pedir
  (await import("@/lib/tecnico/orientacao-foto")).esquecerPedidoMovimento();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  caixa?.remove(); document.body.innerHTML = "";
  (window as any).DeviceMotionEvent = original;
});

async function abrirCameraDoEquipamento(onFoto = vi.fn()) {
  const { BotaoCamera } = await import("@/components/tecnico/camera-sequencia");
  await montar(createElement(BotaoCamera, { rotulo: "Antes", titulo: "Split Sala 1", passos: () => [{ chave: "antes", rotulo: "Foto antes do serviço", onFoto, varias: true }] }));
  await act(async () => { document.querySelector<HTMLButtonElement>("[data-botao-camera]")!.click(); });
  await esperar();
  expect(document.querySelector("[data-camera-sequencia]")?.getAttribute("data-fase")).toBe("pronta");
  return onFoto;
}
async function fotografarNaSequencia() {
  await act(async () => { document.querySelector<HTMLButtonElement>("[data-disparar]")!.click(); });
  await esperar();
}

describe("câmera do equipamento (sequência)", () => {
  it("celular deitado: a foto guardada sai deitada (1920 × 1080), girada 270° (o topo do celular estava à esquerda)", async () => {
    const onFoto = await abrirCameraDoEquipamento();
    await mover(...DEITADO);
    await fotografarNaSequencia();
    expect(onFoto).toHaveBeenCalledTimes(1);
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
    expect(fotos[0].largura).toBeGreaterThan(fotos[0].altura);
    expect(giros).toEqual([270]);
  });

  it("celular em pé: nada muda (1080 × 1920, sem girar)", async () => {
    const onFoto = await abrirCameraDoEquipamento();
    await mover(...EM_PE);
    await fotografarNaSequencia();
    expect(onFoto).toHaveBeenCalledTimes(1);
    expect(fotos).toEqual([{ largura: 1080, altura: 1920 }]);
    expect(giros).toEqual([]);
  });

  it("sem nenhuma leitura do sensor (negado ou sem sensor): como sempre, em pé", async () => {
    await abrirCameraDoEquipamento();
    await fotografarNaSequencia();
    expect(fotos).toEqual([{ largura: 1080, altura: 1920 }]);
  });

  it("deitou, depois apoiou o celular apontando para baixo (gravidade no z): fica o último giro", async () => {
    await abrirCameraDoEquipamento();
    await mover(...DEITADO);
    await mover(0.2, 0.4);
    await fotografarNaSequencia();
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
  });

  it("tela que girou junto (sem trava de rotação): o quadro já vem em pé, não gira de novo", async () => {
    Object.defineProperty(window.screen, "orientation", { configurable: true, value: { angle: 90 } });
    try {
      await abrirCameraDoEquipamento();
      await mover(...DEITADO);
      await fotografarNaSequencia();
      expect(fotos).toEqual([{ largura: 1080, altura: 1920 }]);
      expect(giros).toEqual([]);
    } finally { delete (window.screen as any).orientation; }
  });

  it("Android com o Chrome novo (tem requestPermission também): pede no toque e NÃO inverte os sinais (não sai de ponta-cabeça)", async () => {
    const requestPermission = vi.fn(async () => "granted");
    (window as any).DeviceMotionEvent = { requestPermission };
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
    onTestFinished(() => { delete (navigator as any).userAgent; });
    await abrirCameraDoEquipamento();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await mover(...DEITADO);
    await fotografarNaSequencia();
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
    expect(giros).toEqual([270]);
  });

  it("iOS: o toque que abre a câmera pede o sensor na hora (uma vez); com a leitura do iPhone, deitado gira", async () => {
    const requestPermission = vi.fn(async () => "granted");
    (window as any).DeviceMotionEvent = { requestPermission };
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1" });
    onTestFinished(() => { delete (navigator as any).userAgent; });
    await abrirCameraDoEquipamento();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await mover(-9.8, 0); // iPhone: sinais invertidos — o mesmo "topo à esquerda"
    await fotografarNaSequencia();
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
    expect(giros).toEqual([270]);
    // fechou e abriu de novo: não pergunta outra vez
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-fechar-camera]")!.click(); });
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-botao-camera]")!.click(); });
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
});

describe("câmera rápida", () => {
  async function abrirRapida() {
    const { CameraRapida } = await import("@/components/tecnico/camera-rapida");
    await montar(createElement(CameraRapida, { atividadeId: "a1", resolverQr: () => null, nomeDoEquipamento: () => "", onPronto: () => {} }));
    expect(document.querySelector("[data-camera-rapida]")?.getAttribute("data-fase")).toBe("pronta");
  }
  const disparar = async () => { await act(async () => { document.querySelector<HTMLButtonElement>("[data-rapida-disparo]")!.click(); }); await esperar(); };

  it("celular deitado: a foto guardada e a miniatura saem deitadas", async () => {
    await abrirRapida();
    await mover(...DEITADO);
    await disparar();
    expect(adicionadas).toHaveLength(1);
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
    expect(giros).toEqual([270]);
    expect(document.querySelectorAll("[data-rapida-miniatura]")).toHaveLength(1);
  });

  it("celular em pé: nada muda", async () => {
    await abrirRapida();
    await mover(...EM_PE);
    await disparar();
    expect(adicionadas).toHaveLength(1);
    expect(fotos).toEqual([{ largura: 1080, altura: 1920 }]);
    expect(giros).toEqual([]);
  });

  it("lado esquerdo para cima: gira 90", async () => {
    await abrirRapida();
    await mover(-9.8, 0);
    await disparar();
    expect(fotos).toEqual([{ largura: 1920, altura: 1080 }]);
    expect(giros).toEqual([90]);
  });
});

describe("todos os toques que abrem a câmera do app pedem o sensor dentro do toque", () => {
  const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");
  it.each([
    // Item 3: o toque pede o sensor e abre a câmera (na tela com anfitrião, a câmera fica com a tela)
    ["components/tecnico/camera-sequencia.tsx", /onClick=\{\(\) => \{\s*void pedirMovimento\(\);[\s\S]{0,160}if \(anfitriao\) anfitriao\(\{ passos: passos\(\)[^}]*\}\); else setAberta\(passos\(\)\);/],
    ["components/tecnico/fotos-os.tsx", /if \(aoVivo\) \{ void pedirMovimento\(\); setCamera\(/],
    ["components/tecnico/execucao.tsx", /\(\) => \{ void pedirMovimento\(\); setCameraAberta\(true\); \}/],
    ["components/tecnico/execucao.tsx", /onMaisFotos=\{\(\) => \{ void pedirMovimento\(\);/],
    ["components/tecnico/meu-dia.tsx", /void pedirMovimento\(\); irPara\(\{ ver: "os", a: c\.atividadeId, cam: true \}\)/],
    ["components/tecnico/equipamento.tsx", /if \(primeira && cameraAoVivoDisponivel\(\)\) void pedirMovimento\(\);/],
    ["components/tecnico/equipamento.tsx", /\{ void pedirMovimento\(\); setSequencia\(\[\{ chave: "problema"/],
    ["components/tecnico/fotos-chat.tsx", /\(void pedirMovimento\(\),\s*<CameraSequencia/],
  ])("%s", (arquivo, padrao) => {
    expect(ler(arquivo)).toMatch(padrao);
  });
});
