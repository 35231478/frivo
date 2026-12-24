// @vitest-environment happy-dom
/**
 * "Mais filtros" no celular (components/relatorios/mais-filtros-celular): fechado de início, abre no toque, o número
 * diz quantos filtros recolhidos estão em uso e o computador vê os campos como sempre. As três telas usam o mesmo.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { pilulasEmUso, useMaisFiltrosCelular } from "@/components/relatorios/mais-filtros-celular";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let caixa: HTMLDivElement; let root: Root;
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const $ = (sel: string) => caixa.querySelector<HTMLElement>(sel);
function Barra({ emUso }: { emUso: number }) {
  const mais = useMaisFiltrosCelular(emUso);
  return createElement("div", null, mais.botao, createElement("div", mais.campos, createElement("select", { "data-campo": "conta" })), createElement("div", { ...mais.pilulas, "data-pilulas": "" }));
}
async function montar(emUso: number) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(Barra, { emUso })); });
}

describe("Mais filtros no celular", () => {
  it("fechado: os campos somem só abaixo de md; o toque abre e fecha", async () => {
    await montar(0);
    const botao = $("[data-mais-filtros-celular]")!, campos = $("[data-filtros-recolhidos]")!;
    expect(botao.className).toContain("md:hidden");
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect(campos.className.split(" ")).toEqual(["contents", "max-md:hidden"]);
    expect($("[data-pilulas]")!.className).toBe("max-md:hidden");
    expect($("[data-campo=conta]")).toBeTruthy(); // segue na página: o computador mostra
    expect($("[data-filtros-em-uso]")).toBeNull();
    await act(async () => { botao.click(); });
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    expect(campos.className).toBe("contents");
    expect($("[data-pilulas]")!.className).toBe("");
    await act(async () => { botao.click(); });
    expect(campos.className).toContain("max-md:hidden");
  });

  it("filtro em uso aparece no botão mesmo fechado", async () => {
    await montar(2);
    expect($("[data-filtros-em-uso]")!.textContent).toBe("2");
    expect($("[data-filtros-em-uso]")!.getAttribute("aria-label")).toBe("2 em uso");
    expect(pilulasEmUso([{ marcados: null }, { marcados: ["a"] }, {}])).toBe(1);
  });

  it("Baixas, Retenções e Impostos por nota: o período e o Exportar ficam fora do recolhido", () => {
    for (const [tela, dentro, fora] of [
      ["baixas-view", ["FiltrarPeriodoPor", "data-filtro-conta"], ["BarraPeriodo", "data-lado-baixas", "ExportarRelatorio"]],
      ["retencoes-view", ["data-filtro-situacao", "data-filtro-cliente", "FiltrarPeriodoPor"], ["data-filtro-ano", "data-filtro-mes", "data-filtrar-relatorio", "ExportarRelatorio"]],
      ["impostos-notas-view", ["data-filtro-iss", "data-filtro-situacao-nota", "data-filtro-cliente"], ["BarraPeriodo", "ExportarRelatorio"]],
    ] as const) {
      const fonte = readFileSync(`components/financeiro/${tela}.tsx`, "utf8").split("return (").slice(1).join("return (");
      const [antes, resto] = fonte.split("<div {...mais.campos}>"), [recolhido, depois] = resto.split(/\n        <\/div>/);
      for (const x of dentro) expect(recolhido, `${tela}: ${x}`).toContain(x);
      for (const x of fora) { expect(recolhido, `${tela}: ${x}`).not.toContain(x); expect(antes + depois, `${tela}: ${x}`).toContain(x); }
    }
  });
});
