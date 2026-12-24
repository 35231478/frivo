// @vitest-environment happy-dom
/**
 * O VENDEDOR NA RUA e o teclado do celular:
 * a pesquisa de cliente, de serviço e de produto sobe para o alto quando o teclado não deixa lugar para a lista (o
 * "Criar" e os resultados abriam atrás dele); no computador e com lugar de sobra, nada rola.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { faltaLugar, LUGAR_DA_LISTA, subirAcimaDoTeclado } from "@/lib/ui/acima-do-teclado";

describe("a pesquisa acima do teclado", () => {
  let celular = true, altura = 844, fundo = 500;
  let campo: HTMLElement, subiu: ReturnType<typeof vi.fn>, aoMudar: (() => void) | null;
  beforeEach(() => {
    vi.useFakeTimers();
    celular = true; altura = 844; fundo = 500; aoMudar = null;
    vi.stubGlobal("matchMedia", () => ({ matches: celular }));
    vi.stubGlobal("visualViewport", {
      get height() { return altura; }, offsetTop: 0,
      addEventListener: (_: string, f: () => void) => { aoMudar = f; }, removeEventListener: () => { aoMudar = null; },
    });
    campo = document.body.appendChild(document.createElement("div"));
    subiu = vi.fn(); campo.scrollIntoView = subiu as any;
    campo.getBoundingClientRect = () => ({ bottom: fundo }) as DOMRect;
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

  it("falta lugar: menos que o de algumas opções entre o campo e o teclado", () => {
    expect(faltaLugar(400, 514)).toBe(true);
    expect(faltaLugar(514 - LUGAR_DA_LISTA, 514)).toBe(false);
  });

  it("o teclado abre e cobre a lista: o campo sobe, com o rótulo à vista", () => {
    subirAcimaDoTeclado(campo);
    expect(subiu, "antes de o teclado abrir não há o que corrigir").not.toHaveBeenCalled();
    altura = 514; aoMudar!();
    expect(subiu).toHaveBeenCalledWith({ block: "start" });
    expect(campo.style.scrollMarginTop).not.toBe("");
  });

  it("com lugar de sobra, fica onde está; e para de olhar depois que o teclado abriu", () => {
    fundo = 120; altura = 514;
    subirAcimaDoTeclado(campo);
    vi.advanceTimersByTime(1500);
    expect(subiu).not.toHaveBeenCalled();
    expect(aoMudar).toBeNull();
  });

  it("teclado lento, que abre depois da primeira conta: o campo ainda sobe", () => {
    subirAcimaDoTeclado(campo);
    vi.advanceTimersByTime(900);
    altura = 514; aoMudar!();
    expect(subiu).toHaveBeenCalledTimes(1);
  });

  it("aparelho que não avisa da mudança: confere uma vez depois do tempo do teclado", () => {
    altura = 514; subirAcimaDoTeclado(campo);
    vi.advanceTimersByTime(1000);
    expect(subiu).toHaveBeenCalledTimes(1);
  });

  it("no computador não mexe; o campo que saiu da tela também não", () => {
    celular = false; altura = 300;
    subirAcimaDoTeclado(campo); vi.advanceTimersByTime(1000);
    celular = true; subirAcimaDoTeclado(campo); campo.remove(); vi.advanceTimersByTime(1000);
    expect(subiu).not.toHaveBeenCalled();
    expect(() => subirAcimaDoTeclado(null)()).not.toThrow();
  });
});
