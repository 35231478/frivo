// @vitest-environment happy-dom
/**
 * Foto do Ler documento, do chat da Frivo IA e do Compartilhar com a CSP valendo (23/12). A redução usava
 * `fetch(dataUrl)`, que a CSP (connect-src sem `data:`) recusa: o catch mandava a foto ORIGINAL, calado, e a da câmera
 * passa do limite de envio da hospedagem (4,5 MB).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { corpoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Refused to connect (CSP connect-src)"); }));
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close() {} })));
  const criar = document.createElement.bind(document);
  const ctx = { fillRect() {}, drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
  vi.spyOn(document, "createElement").mockImplementation(((t: string) =>
    t === "canvas" ? { width: 0, height: 0, getContext: () => ctx, toDataURL: () => `data:image/jpeg;base64,${btoa("reduzida")}` } : criar(t)) as any);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("a foto da câmera vai reduzida, sem usar fetch", async () => {
  const foto = new File([new Uint8Array(6_000_000)], "IMG_0001.png", { type: "image/png" });
  const { corpo, arquivo } = await corpoDaLeitura(foto);
  expect(fetch).not.toHaveBeenCalled();
  expect(await arquivo.text()).toBe("reduzida");
  expect([arquivo.name, arquivo.type]).toEqual(["IMG_0001.jpg", "image/jpeg"]);
  expect((corpo.get("arquivo") as File).size).toBe(8);
});
