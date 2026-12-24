// @vitest-environment happy-dom
/** Caçada, 40ª volta: a recusa fora da vista. No fim de um formulário comprido, Salvar parecia não fazer nada. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { aVista, estaAVista } from "@/components/ui/a-vista";

/** Uma faixa em `top`..`bottom` numa janela de 844 px; `cobre` = o que o navegador diz estar por cima dela */
const faixa = (top: number, bottom: number, cobre: HTMLElement | null = null) => {
  Object.defineProperty(window, "innerHeight", { value: 844, configurable: true });
  const el = document.createElement("div");
  el.getBoundingClientRect = () => ({ top, bottom, left: 16, width: 340 }) as DOMRect;
  el.scrollIntoView = vi.fn();
  document.elementFromPoint = () => cobre ?? el;
  return el;
};

describe("a faixa de erro fica à vista", () => {
  it("acima da tela, embaixo dela ou atrás do rodapé fixo: rola até ela", () => {
    const rodape = document.createElement("footer");
    for (const el of [faixa(-1368, -1320), faixa(900, 940)]) { aVista(el); expect(el.scrollIntoView).toHaveBeenCalledTimes(1); }
    const atras = faixa(699, 719, rodape); aVista(atras); // a licitação em 390: a janela não encosta no fim da tela
    expect(atras.scrollIntoView).toHaveBeenCalledTimes(1);
  });
  it("à vista: nada se mexe; desmontar também não", () => {
    const el = faixa(120, 170); aVista(el); aVista(null);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
    expect(estaAVista(el)).toBe(true);
  });
  it("as telas em que o robô não viu a recusa usam a função", () => {
    for (const f of ["arts/form-art", "config/impressao-os-client", "config/portal-config-client", "config/qr-config-client", "config/retornos-config-client", "licitacoes/form-licitacao", "medicao/medicao-form", "forms/veiculo-form"])
      expect(readFileSync(`components/${f}.tsx`, "utf8"), f).toMatch(/ref=\{(aVista|[^}]*aVista[^}]*)\}/);
  });
});
