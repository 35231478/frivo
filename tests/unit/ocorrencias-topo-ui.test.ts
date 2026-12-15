// @vitest-environment happy-dom
/**
 * Pendências técnicas (o antigo menu Ocorrências) no cabeçalho padrão das listas: título com ⓘ, total, busca, Filtros (Situação, Etapa, Só as minhas) na
 * URL com etiquetas e o primário Registrar pendência. Os filtros seguem indo para a API do painel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/ocorrencias", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/ocorrencias?") ? { linhas: [] } : []), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");
const urlsApi = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/ocorrencias?"));

async function montar() {
  const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PainelOcorrencias, { tipos: ["PARADO", "ATENCAO", "RECLAMACAO", "IMPEDIMENTO"], abaInicial: "equipamentos", idInicial: null, aviso: null, podeOrcar: true, podeCriarOs: true }));
  });
  await esperar();
}

describe("Pendências técnicas: o alto da lista", () => {
  it("uma linha: título com ⓘ, total, busca, Filtros e Registrar pendência", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Pendências técnicas");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("0");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    expect(txt(topo.querySelector("[data-registrar-ocorrencia]"))).toContain("Registrar pendência");
    expect($("[data-situacao]")).toBeNull();
    expect(urlsApi().at(-1)).toContain("situacao=abertas");
  });

  it("Registrar pendência abre o mesmo formulário", async () => {
    await montar();
    expect($("[data-modal-registrar]")).toBeNull();
    await clicar($("[data-registrar-ocorrencia]"));
    expect($("[data-modal-registrar]")).toBeTruthy();
  });

  it("Situação, Etapa e Só as minhas vêm da URL, vão para a API e viram etiquetas; o X tira só aquele", async () => {
    nav.qs = "situacao=encerradas&etapa=RESOLVIDA&minhas=1";
    await montar();
    const api = urlsApi().at(-1)!;
    expect(api).toContain("situacao=encerradas");
    expect(api).toContain("etapa=RESOLVIDA");
    expect(api).toContain("minhas=1");
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Encerradas", "Etapa: Resolvida", "Só as minhas"]);
    await clicar($("[data-tirar-etiqueta='minhas']"));
    expect(ultimaUrl()).not.toContain("minhas");
    expect(ultimaUrl()).toContain("situacao=encerradas");
  });

  it("no painel: os três cartões; trocar a situação limpa a etapa", async () => {
    nav.qs = "etapa=A_ORCAR";
    await montar();
    await clicar($("[data-abrir-filtros]"));
    for (const id of ["situacao", "etapa", "minhas"]) expect($(`[data-cartao-filtro='${id}']`), id).toBeTruthy();
    const sel = $("[data-filtro-situacao]") as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "encerradas");
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
    expect(ultimaUrl()).toContain("situacao=encerradas");
    expect(ultimaUrl()).not.toContain("etapa");
  });
});
