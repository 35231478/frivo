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
    await clicar($("[data-aplicar-filtros]"));
    expect(ultimaUrl()).toContain("situacao=encerradas");
    expect(ultimaUrl()).not.toContain("etapa");
  });
});

describe("Pendências técnicas: dispensar e editar uma pela gaveta", () => {
  const LINHA = {
    id: "oc1", tipo: "ATENCAO", origem: "VISITA", gravidade: null, descricao: "Dreno entupido (fictício)", etapa: "A_ORCAR", aberta: true,
    criadoEm: "2026-12-10T12:00:00.000Z", diasAberta: 6, diasNaEtapa: 6, reincidente: false, eventos: 1, dispensaMotivo: null,
    clienteId: "c1", unidadeId: null, cliente: "Cliente (fictício)", unidade: null, equipamento: { id: "eq1", nome: "Split 1", local: null },
    os: null, orcamento: null, corretiva: null, responsaveis: ["Ana"], confirmar: false,
  };

  it("a gaveta tem Dispensar, que pede o motivo e manda só aquela pendência", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      const corpo = u.startsWith("/api/ocorrencias?") ? { linhas: [LINHA] } : u === "/api/ocorrencias/oc1" ? { reincidenteDe: null, eventos: [], fotos: [] } : u === "/api/ocorrencias/lote" ? { dispensadas: 1 } : [];
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PainelOcorrencias, { tipos: ["PARADO", "ATENCAO", "RECLAMACAO", "IMPEDIMENTO"], abaInicial: "equipamentos", idInicial: "oc1", aviso: null, podeOrcar: true, podeCriarOs: true }));
    });
    await esperar();
    expect($("[data-gaveta-ocorrencia='oc1']")).toBeTruthy();
    await clicar($("[data-gaveta-ocorrencia='oc1'] [data-dispensar]"));
    const modal = $("[data-modal-dispensar]")!;
    expect(modal).toBeTruthy();
    expect(txt(document.body)).toContain("Dispensar 1 pendência");
    const campo = modal.querySelector("textarea, input") as HTMLTextAreaElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")!.set!;
      set.call(campo, "Cliente trocou o aparelho"); campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar($("[data-confirmar-dispensar]"));
    const envio = vi.mocked(fetch).mock.calls.find((c) => String(c[0]) === "/api/ocorrencias/lote")!;
    expect(JSON.parse(String((envio[1] as RequestInit).body))).toMatchObject({ acao: "dispensar", ids: ["oc1"] });
  });

  it("pendência encerrada não oferece Dispensar (só Reabrir)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      const corpo = u.startsWith("/api/ocorrencias?") ? { linhas: [{ ...LINHA, etapa: "RESOLVIDA", aberta: false }] } : { reincidenteDe: null, eventos: [], fotos: [] };
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PainelOcorrencias, { tipos: ["ATENCAO"], abaInicial: "equipamentos", idInicial: "oc1", aviso: null, podeOrcar: true, podeCriarOs: true }));
    });
    await esperar();
    expect($("[data-gaveta-ocorrencia='oc1'] [data-reabrir]")).toBeTruthy();
    expect($("[data-gaveta-ocorrencia='oc1'] [data-dispensar]")).toBeNull();
    // OP M5: encerrada também não se edita
    expect($("[data-gaveta-ocorrencia='oc1'] [data-editar-ocorrencia]")).toBeNull();
  });

  it("OP M5 (18/12): Editar abre com a descrição e o equipamento atuais e manda o PATCH editar", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      const corpo = u.startsWith("/api/ocorrencias?") ? { linhas: [LINHA] }
        : u === "/api/ocorrencias/oc1" ? { reincidenteDe: null, eventos: [], fotos: [] }
        : u.startsWith("/api/equipamentos?clienteId=c1") ? [
          { id: "eq1", nome: "Split 1", marca: null, modelo: null, patrimonio: null, unidadeId: "u1", unidade: { nome: "Sede" } },
          { id: "eq2", nome: "Split 2", marca: null, modelo: null, patrimonio: null, unidadeId: "u1", unidade: { nome: "Sede" } },
        ] : { ok: true };
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(PainelOcorrencias, { tipos: ["ATENCAO"], abaInicial: "equipamentos", idInicial: "oc1", aviso: null, podeOrcar: true, podeCriarOs: true }));
    });
    await esperar();
    await clicar($("[data-gaveta-ocorrencia='oc1'] [data-editar-ocorrencia]"));
    const modal = $("[data-modal-editar-ocorrencia]")!;
    expect(modal).toBeTruthy();
    const sel = modal.querySelector("select") as HTMLSelectElement;
    const campo = modal.querySelector("textarea") as HTMLTextAreaElement;
    expect(sel.value).toBe("eq1");
    expect(campo.value).toBe("Dreno entupido (fictício)");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "eq2");
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Dreno entupido no split 2");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar($("[data-confirmar-editar-ocorrencia]"));
    const envio = vi.mocked(fetch).mock.calls.find((c) => String(c[0]) === "/api/ocorrencias/oc1" && (c[1] as RequestInit | undefined)?.method === "PATCH")!;
    expect(JSON.parse(String((envio[1] as RequestInit).body))).toEqual({ acao: "editar", descricao: "Dreno entupido no split 2", equipamentoId: "eq2" });
    expect($("[data-modal-editar-ocorrencia]")).toBeNull();
  });
});
