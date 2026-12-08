// @vitest-environment happy-dom
/**
 * QA-62: escritório no celular (390 px) com controles de 16 e 28 px.
 *  - AcoesLinha: no celular, um ⋮ de 44 px abre uma folha com as MESMAS ações, uma por linha. No computador,
 *    os ícones ficam lado a lado. As ações são montadas uma vez só, então o modal que uma delas abre não se perde.
 *  - A caixa de marcar da linha fica dentro de um <label> com área de 44 px no celular, e marca e desmarca por ela.
 *  - Os ícones e botões compartilhados (⋮ de ações, Inativar, calendário, mês anterior e seguinte) ganham 44 px no celular.
 * Um jeito só com a parte operacional do QA-62: tudo usa lib/listas/alvo-toque (celular = abaixo de md, 768 px).
 * O happy-dom não aplica media query: o teste confere as classes `max-md:` / `md:`.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ALVO_TOQUE, AREA_CAIXA_MARCAR } from "@/lib/listas/alvo-toque";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rota = vi.hoisted(() => ({ caminho: "/clientes" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: () => {} }),
  usePathname: () => rota.caminho, useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
async function montar(el: ReturnType<typeof createElement>) {
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; rota.caminho = "/clientes"; });

beforeAll(async () => { await import("@/components/ui/acoes-linha"); await import("@/components/listagem/selecao-linhas"); }, 120_000);

/** Uma ação com modal próprio, como o Inativar: o estado mora dentro dela */
function AcaoComModal() {
  const [aberto, setAberto] = useState(false);
  return createElement("span", { style: { display: "contents" } },
    createElement("button", { type: "button", title: "Inativar cliente", "aria-label": "Inativar cliente", onClick: () => setAberto(true), "data-inativar": "" }, "x"),
    aberto ? createElement("div", { role: "dialog", "data-modal-inativar": "" }, "Confirmar?") : null,
  );
}

describe("AcoesLinha", () => {
  async function montarAcoes() {
    const { AcoesLinha } = await import("@/components/ui/acoes-linha");
    const noLinha = vi.fn();
    await montar(createElement("div", { onClick: noLinha, "data-linha": "" },
      createElement(AcoesLinha as any, { rotulo: "Hospital Central", "data-acoes-cliente": "c1" },
        createElement("a", { href: "/clientes/c1/editar", title: "Editar", "aria-label": "Editar Hospital Central", "data-editar": "" }, "e"),
        createElement(AcaoComModal),
      )));
    return noLinha;
  }

  it("computador: ícones na linha; celular: escondidos atrás de um ⋮ de 44 px", async () => {
    await montarAcoes();
    const acoes = $("[data-acoes-cliente='c1']")!;
    expect(acoes.dataset.acoesLinha).toBe("linha");
    expect(acoes.className).toContain("max-md:hidden");
    expect(acoes.className).toContain("gap-1");
    const gatilho = $("[data-abrir-acoes-linha]")!;
    expect(gatilho.className).toContain("md:hidden");
    for (const c of ALVO_TOQUE.split(" ")) expect(gatilho.className).toContain(c);
    expect(gatilho.getAttribute("aria-label")).toBe("Ações de Hospital Central");
    expect(gatilho.getAttribute("aria-expanded")).toBe("false");
  });

  it("o ⋮ abre a folha com as mesmas ações, uma por linha, e o nome do registro; o clique não vaza para a linha", async () => {
    const noLinha = await montarAcoes();
    await clicar($("[data-abrir-acoes-linha]"));
    const folha = $("[data-acoes-cliente='c1']")!;
    expect(folha.dataset.acoesLinha).toBe("folha");
    expect(folha.getAttribute("role")).toBe("menu");
    expect(folha.className).toContain("acoes-linha-folha");
    expect(folha.className).toContain("max-md:fixed");
    expect(folha.className).not.toContain("max-md:hidden");
    expect(folha.textContent).toContain("Hospital Central");
    expect(folha.querySelector("[data-editar]")).not.toBeNull();
    expect(folha.querySelector("[data-inativar]")).not.toBeNull();
    expect(noLinha).not.toHaveBeenCalled();
  });

  it("a ação com modal não perde o estado: o modal abre por cima da folha", async () => {
    await montarAcoes();
    await clicar($("[data-abrir-acoes-linha]"));
    await clicar($("[data-inativar]"));
    expect($("[data-modal-inativar]")).not.toBeNull();
    // As ações existem uma vez só (nada montado em dobro para computador e celular)
    expect(document.querySelectorAll("[data-inativar]")).toHaveLength(1);
  });

  it("fecha no fundo escuro e no X", async () => {
    await montarAcoes();
    await clicar($("[data-abrir-acoes-linha]"));
    await clicar($("[data-fundo-acoes-linha]"));
    expect($("[data-acoes-cliente='c1']")!.dataset.acoesLinha).toBe("linha");
    await clicar($("[data-abrir-acoes-linha]"));
    await clicar($("[data-fechar-acoes-linha]"));
    expect($("[data-acoes-cliente='c1']")!.dataset.acoesLinha).toBe("linha");
    expect($("[data-fundo-acoes-linha]")).toBeNull();
  });
});

describe("caixa de marcar da linha", () => {
  it("área de 44 px no celular, num <label> que marca e desmarca; o clique não vaza para a linha", async () => {
    const { SelecaoLinhasProvider, CheckboxSelecao } = await import("@/components/listagem/selecao-linhas") as any;
    const noLinha = vi.fn();
    await montar(createElement(SelecaoLinhasProvider, { idsPagina: ["a", "b"] },
      createElement("div", { onClick: noLinha }, createElement(CheckboxSelecao, { id: "a", rotulo: "Cliente A" }))));
    const area = $("[data-area-selecao]")!;
    expect(area.tagName).toBe("LABEL");
    for (const c of AREA_CAIXA_MARCAR.split(" ")) expect(area.className).toContain(c);
    const caixaMarcar = $("[data-selecao-linha='a']") as HTMLInputElement;
    expect(caixaMarcar.className).toContain("max-md:w-5");
    await clicar(area);
    expect(caixaMarcar.checked).toBe(true);
    await clicar(area);
    expect(caixaMarcar.checked).toBe(false);
    expect(noLinha).not.toHaveBeenCalled();
  });
});

describe("controles compartilhados com 44 px no celular", () => {
  it("⋮ de ações, Inativar, calendário e mês anterior/seguinte", async () => {
    const fs = await import("node:fs");
    const ler = (f: string) => fs.readFileSync(f, "utf8");
    expect(ler("components/ui/menu-acoes.tsx")).toMatch(/"p-1\.5 rounded text-ink-muted hover:text-primary-600", ALVO_TOQUE/);
    expect(ler("components/ui/menu-acoes.tsx")).toContain("max-md:min-h-11");
    expect(ler("components/ui/inativar-registro.tsx")).toMatch(/hover:bg-surface-alt", ALVO_TOQUE/);
    const data = ler("components/ui/input-data.tsx");
    expect(data).toMatch(/aria-label="Abrir calendário"[\s\S]{0,1200}max-md:w-11/);
    expect(data).toMatch(/data-mes-anterior className=\{cn\([^)]*ALVO_TOQUE\)\}/);
    expect(data).toMatch(/data-mes-seguinte className=\{cn\([^)]*ALVO_TOQUE\)\}/);
    expect(data).toContain("max-md:h-11");
    expect(ler("components/desempenho/comum.tsx")).toMatch(/disabled:hover:bg-transparent", ALVO_TOQUE\)/);
  });

  it("um jeito só: nenhum componente usa outra constante de alvo de toque", async () => {
    const fs = await import("node:fs");
    expect(fs.existsSync("lib/ui/alvo-toque.ts")).toBe(false);
    for (const f of ["components/ui/acoes-linha.tsx", "components/ui/menu-acoes.tsx", "components/ui/inativar-registro.tsx", "components/ui/input-data.tsx",
      "components/desempenho/comum.tsx", "components/listagem/selecao-linhas.tsx", "components/acoes-massa/selecao.tsx"]) {
      expect(fs.readFileSync(f, "utf8"), f).toContain("@/lib/listas/alvo-toque");
    }
  });
});
