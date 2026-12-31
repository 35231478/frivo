// @vitest-environment happy-dom
/**
 * O primeiro toque no pino, no celular: o foco do Leaflet rolava a página por baixo do dedo e o toque se perdia; e o cartão,
 * mais largo que o mapa, saía cortado. O Leaflet é o de verdade.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MapContainer } from "react-leaflet";
import { FocoSemRolar } from "@/components/mapa/foco-sem-rolar";
import { cartaoNaLargura } from "@/components/mapa/mapa-leaflet";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; vi.restoreAllMocks(); document.body.innerHTML = ""; });

describe("o toque no mapa", () => {
  it("o foco que o Leaflet põe no primeiro toque não rola a página", async () => {
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(MapContainer, { center: [-16.68, -49.25], zoom: 13 } as any, createElement(FocoSemRolar))); });
    const area = document.querySelector<HTMLElement>(".leaflet-container")!;
    const foco = vi.spyOn(HTMLElement.prototype, "focus");
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    await act(async () => { area.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(foco).toHaveBeenCalled();
    for (const [o] of foco.mock.calls) expect(o).toMatchObject({ preventScroll: true });
  });

  it("o cartão cabe no mapa de 390 e de 360; no computador, a medida de sempre", () => {
    for (const mapa of [356, 326]) expect(cartaoNaLargura(mapa).maxWidth + 47 + 24).toBeLessThanOrEqual(mapa);
    expect(cartaoNaLargura(1000)).toEqual({ maxWidth: 300, autoPanPaddingTopLeft: [56, 12], autoPanPaddingBottomRight: [12, 12] });
  });
});
