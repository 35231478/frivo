/**
 * Marca d'água das fotos do app com a CSP valendo (varredura do app do técnico, 22/12). Desde a CSP de 18/12
 * (connect-src sem `data:`), o `fetch(dataUrl)` da marca d'água é recusado pelo navegador; o catch devolvia a foto SEM
 * a marca, calado: data, hora, OS e endereço sumiram das fotos (e da prova da Atenção). A foto agora vira arquivo sem
 * passar pela rede (dataUrlParaArquivo), o que a CSP não bloqueia.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarMarcaDagua } from "@/lib/imagem-cliente";

const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

describe("marca d'água com a CSP do site (fetch de data: recusado)", () => {
  const escritas: string[] = [];
  let fetchChamado = 0;

  beforeEach(() => {
    escritas.length = 0;
    fetchChamado = 0;
    // O navegador com a CSP: connect-src não aceita data:, o fetch falha
    vi.stubGlobal("fetch", vi.fn(async () => { fetchChamado++; throw new TypeError("Refused to connect to data:image/jpeg (CSP connect-src)"); }));
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 600, close() {} })));
    const ctx = {
      drawImage() {}, fillRect() {}, fillText(t: string) { escritas.push(t); },
      set font(_: string) {}, set fillStyle(_: string) {}, set shadowColor(_: string) {}, set shadowBlur(_: number) {}, set textBaseline(_: string) {},
    };
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => "data:image/jpeg;base64,MARCADA" }) });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("carimba as linhas sem usar fetch (a foto não volta sem a marca)", async () => {
    const r = await aplicarMarcaDagua(FOTO, ["22/12/2026 09:05", "OS-1287 · Robô Colégio Teste"]);
    expect(fetchChamado).toBe(0);
    expect(escritas).toEqual(["22/12/2026 09:05", "OS-1287 · Robô Colégio Teste"]);
    expect(r).toBe("data:image/jpeg;base64,MARCADA");
  });
});
