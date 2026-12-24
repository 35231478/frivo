// @vitest-environment happy-dom
/**
 * Operações › Mapa no padrão do Field — o que esta leva completou (o mapa de antes continua: tests/unit/mapa-ui):
 *  - o agrupamento dos pinos por região (regra pura): perto vira grupo com o número, longe não;
 *  - as atividades do dia nos endereços dos clientes, na cor da situação (as mesmas da Linha do tempo); a que não tem
 *    coordenadas fica na lista "Sem endereço no mapa" (nada some);
 *  - o dia: ‹ › Hoje e o dia por extenso; a legenda das 7 situações;
 *  - o filtro (técnico, equipe, tipo de OS, situação) vale para os pinos, os técnicos e as listas;
 *  - a foto do técnico na lista (e no marcador); a tela cheia; "+ Nova atividade" só para quem cria OS;
 *  - com o rastreamento desligado, as atividades continuam no mapa (endereço de cliente não é posição de pessoa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { readFileSync } from "node:fs";
import { createRoot, type Root } from "react-dom/client";
import { MESMO_LUGAR_PX, agrupar } from "@/lib/mapa/agrupar";
import type { RespostaMapa, TecnicoNoMapa } from "@/lib/tecnico/posicao";
import type { AtividadeDoDia, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/mapa", useSearchParams: () => new URLSearchParams() }));
// O Leaflet não roda no DOM de teste: o substituto mostra o que a tela mandou para ele
vi.mock("next/dynamic", () => ({
  default: () => (p: { tecnicos: TecnicoNoMapa[]; atividades?: (AtividadeDoDia & { lat: number })[]; fotos?: Record<string, string | null>; tamanho?: number }) =>
    createElement("div", {
      "data-mapa-substituto": "", "data-marcadores": p.tecnicos.map((t) => t.id).join(","),
      "data-pinos": (p.atividades ?? []).map((a) => `${a.id}:${a.situacao}`).join(","), "data-fotos": Object.entries(p.fotos ?? {}).filter(([, f]) => f).map(([id]) => id).join(","),
      "data-tamanho": p.tamanho ?? 0,
    }),
}));

const MEIO_DIA = Date.parse("2026-12-15T15:00:00.000Z");
const DIA = "2026-12-15";
const br = (hhmm: string) => new Date(`${DIA}T${hhmm}:00.000-03:00`).toISOString();
const tecnico = (id: string, nome: string, comPosicao: boolean): TecnicoNoMapa => ({
  id, nome, os: null,
  posicao: comPosicao ? { lat: -16.68, lng: -49.25, precisaoM: 10, bateria: 80, carregando: false, registradoEm: new Date(MEIO_DIA - 60_000).toISOString(), motivo: "ABRIU_APP", origem: "PWA" } : null,
});
const resposta = (tecnicos: TecnicoNoMapa[], rastreio = true): RespostaMapa => ({ rastreio, tecnicos, geradoEm: new Date(MEIO_DIA).toISOString() });
const ativ = (id: string, extra: Partial<AtividadeDoDia>): AtividadeDoDia => ({
  id, osId: `os-${id}`, numero: `OS-${id}`, cliente: `Cliente ${id}`, titulo: "Visita", unidade: { nome: "Matriz", lat: -16.7, lng: -49.26 }, tipoOs: { id: "tp1", nome: "Preventiva" },
  responsavelId: null, tecnicoIds: [], inicio: br("09:00"), semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null,
  deslocamento: null, situacao: "AGENDADA", movel: true, ...extra,
});
const TECNICOS: TecnicoDaOperacao[] = [
  { id: "tAna", nome: "Ana Campo", foto: "/api/colaboradores/tAna/foto?v=1", equipeIds: ["eq1"] },
  { id: "tBia", nome: "Bia Campo", foto: null, equipeIds: [] },
];
const ATIVIDADES = [
  ativ("1", { tecnicoIds: ["tAna"] }),
  ativ("2", { tecnicoIds: ["tBia"], situacao: "IMPEDIDA", tipoOs: { id: "tp2", nome: "Corretiva" } }),
  ativ("3", { tecnicoIds: ["tBia"], unidade: { nome: "Sem coordenadas", lat: null, lng: null } }),
  ativ("4", { situacao: "PENDENTE", unidade: null }),
];

let root: Root; let caixa: HTMLDivElement;
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...caixa.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const mapa = () => $("[data-mapa-substituto]")!;
async function abrir(props: Record<string, unknown> = {}, inicial = resposta([tecnico("tAna", "Ana Campo", true), tecnico("tBia", "Bia Campo", true)])) {
  const { MapaClient } = await import("@/components/mapa/mapa-client");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(MapaClient, {
      inicial, podeConfigurar: true, podeCriar: true, dia: DIA, hoje: DIA, atividades: ATIVIDADES, tecnicos: TECNICOS,
      equipes: [{ id: "eq1", nome: "Equipe Norte" }], tiposOs: [{ id: "tp1", nome: "Preventiva" }, { id: "tp2", nome: "Corretiva" }], ...props,
    } as any));
  });
}
async function escolher(rotulo: string, valor: string) {
  const s = document.querySelector<HTMLSelectElement>(`[data-corpo-filtro] select[aria-label="${rotulo}"]`)!;
  await act(async () => { s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true })); });
}

beforeEach(async () => {
  (await import("@/components/listagem/usar-filtros-do-dia")).esquecerFiltrosDoDia();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA); refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(resposta([])), { status: 200 })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("agrupamento por região (regra pura)", () => {
  it("perto vira grupo com o número; longe fica sozinho; o centro é a média", () => {
    const g = agrupar([{ item: "a", x: 0, y: 0 }, { item: "b", x: 30, y: 0 }, { item: "c", x: 500, y: 500 }, { item: "d", x: 20, y: 20 }]);
    expect(g.map((x) => x.itens)).toEqual([["a", "b", "d"], ["c"]]);
    expect(g[0].x).toBeCloseTo(50 / 3);
    expect(agrupar([{ item: 1, x: 0, y: 0 }, { item: 2, x: 57, y: 0 }]).length).toBe(2);
    expect(agrupar([])).toEqual([]);
    // De perto (nível da rua) só se junta o que está no mesmo endereço: duas OS no mesmo cliente não se escondem
    expect(agrupar([{ item: 1, x: 100, y: 100 }, { item: 2, x: 100, y: 101 }, { item: 3, x: 130, y: 100 }], MESMO_LUGAR_PX).map((g) => g.itens)).toEqual([[1, 2], [3]]);
  });
});

describe("Mapa no padrão do Field", () => {
  it("o zoom fica embaixo à direita, um só", () => {
    const fonte = readFileSync("components/mapa/mapa-leaflet.tsx", "utf8");
    expect(fonte).toContain("zoomControl={false}");
    expect(fonte.match(/<ZoomControl position="bottomright"/g)).toHaveLength(1);
  });

  it("as atividades do dia viram pinos na cor da situação; sem coordenadas vão para a lista (nada some)", async () => {
    await abrir();
    expect(mapa().getAttribute("data-pinos")).toBe("1:AGENDADA,2:IMPEDIDA");
    expect(texto($("[data-total-atividades]"))).toBe("· 4");
    expect($$("[data-atividade-sem-endereco]").map((e) => e.getAttribute("data-atividade-sem-endereco"))).toEqual(["3", "4"]);
    expect($('[data-atividade-sem-endereco="3"] a')!.getAttribute("href")).toBe("/ordens/os-3");
  });

  it("o dia: por extenso, setas, Hoje; e a legenda das oito situações com as cores da Linha do tempo", async () => {
    await abrir();
    expect(texto($("[data-dia-extenso]"))).toBe("15 de dezembro de 2026");
    expect($("[data-dia-anterior]")!.getAttribute("href")).toBe("?dia=2026-12-14");
    expect($("[data-dia-seguinte]")!.getAttribute("href")).toBe("?dia=2026-12-16");
    expect($("[data-hoje]")!.getAttribute("href")).toBe("?");
    const legenda = $("[data-legenda-situacoes]")!;
    expect([...legenda.children].map((e) => e.textContent)).toEqual(["Pendente", "Agendada", "Em deslocamento", "Em andamento", "Pausada", "Impedida", "Concluída", "Cancelada"]);
    const bolinhas = [...legenda.querySelectorAll("span[style]")].map((e) => e.getAttribute("style") ?? "");
    expect(bolinhas).toHaveLength(8);
    expect(bolinhas[4]).toContain("background");
    expect(bolinhas[0]).toContain("dashed"); // a pendente: contorno pontilhado, como na Linha do tempo
  });

  it("filtro: técnico, equipe, tipo e situação valem para pinos, técnicos e listas; Limpar volta tudo", async () => {
    await abrir();
    await act(async () => { $("[data-abrir-filtros]")!.click(); });
    expect($("[data-abrir-filtros]")!.textContent!.trim()).toBe("Filtrar");
    expect([...document.querySelectorAll("[data-cartao-filtro] h3")].map((h) => h.textContent)).toEqual(["Colaborador", "Equipe", "Tipo de OS", "Situação"]);
    await escolher("Equipe", "eq1");
    expect(mapa().getAttribute("data-pinos")).toBe("1:AGENDADA");
    expect(mapa().getAttribute("data-marcadores")).toBe("tAna");
    await escolher("Equipe", "");
    await escolher("Situação", "IMPEDIDA");
    expect(mapa().getAttribute("data-pinos")).toBe("2:IMPEDIDA");
    expect(mapa().getAttribute("data-marcadores")).toBe("tAna,tBia"); // situação não esconde técnico
    await escolher("Situação", "");
    await escolher("Tipo de OS", "tp1");
    expect(mapa().getAttribute("data-pinos")).toBe("1:AGENDADA");
    await act(async () => { document.querySelector<HTMLElement>("[data-limpar-gaveta]")!.click(); });
    expect(mapa().getAttribute("data-pinos")).toBe("1:AGENDADA,2:IMPEDIDA");
  });

  it("a foto do técnico vai para o marcador e aparece na lista; sem foto, as iniciais", async () => {
    await abrir();
    expect(mapa().getAttribute("data-fotos")).toBe("tAna");
    expect($('[data-tecnico-no-mapa="tAna"] img')!.getAttribute("src")).toBe("/api/colaboradores/tAna/foto?v=1");
    expect(texto($('[data-tecnico-no-mapa="tBia"] span[aria-hidden]'))).toBe("BC");
  });

  it("tela cheia: pede a tela cheia da área do mapa e o mapa recalcula o tamanho ao entrar e ao sair", async () => {
    await abrir();
    const area = $("[data-area-mapa]")!;
    let cheia: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => cheia });
    (area as any).requestFullscreen = vi.fn(async () => { cheia = area; document.dispatchEvent(new Event("fullscreenchange")); });
    (document as any).exitFullscreen = vi.fn(async () => { cheia = null; document.dispatchEvent(new Event("fullscreenchange")); });
    await act(async () => { $("[data-mapa-tela-cheia]")!.click(); });
    expect((area as any).requestFullscreen).toHaveBeenCalled();
    expect($("[data-mapa-tela-cheia]")!.getAttribute("aria-pressed")).toBe("true");
    expect(mapa().getAttribute("data-tamanho")).toBe("1");
    await act(async () => { $("[data-mapa-tela-cheia]")!.click(); });
    expect($("[data-mapa-tela-cheia]")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("o botão Tela cheia do mapa não se passa por uma janela em tela cheia: a OS aberta daqui fecha no Mapa", async () => {
    await abrir();
    // components/ui/memoria-da-origem não guarda de onde a pessoa veio com um [data-tela-cheia] na página
    expect($("[data-mapa-tela-cheia]")).not.toBeNull();
    expect($("[data-tela-cheia]")).toBeNull();
  });

  it("+ Nova atividade leva o dia; sem permissão de criar OS, não aparece", async () => {
    await abrir();
    expect($("[data-nova-atividade]")!.getAttribute("href")).toBe(`/ordens/nova?agendarPara=${encodeURIComponent(br("08:00"))}`);
    act(() => root.unmount()); caixa.remove();
    await abrir({ podeCriar: false });
    expect($("[data-nova-atividade]")).toBeNull();
  });

  it("no celular, o topo tem só Filtros, os três pontos e Nova; o resto fica no menu", async () => {
    await abrir();
    const topo = document.querySelector("header")!;
    expect([...topo.querySelectorAll("button, a")].filter((x) => !x.closest(".max-md\\:hidden"))).toHaveLength(3);
    await act(async () => { (topo.querySelector("[data-mais-acoes]") as HTMLElement).click(); });
    const itens = [...document.querySelectorAll("[role=menuitem]")].map((i) => i.getAttribute("data-item"));
    expect(itens).toEqual(["otimizador", "enquadrar", "atualizar"]);
  });

  it("Atualizar busca as posições e recarrega as atividades do dia", async () => {
    await abrir();
    await act(async () => { $("[data-atualizar-mapa]")!.click(); });
    expect(refresh).toHaveBeenCalled();
  });

  it("rastreamento desligado: nenhum técnico no mapa, mas as atividades do dia continuam", async () => {
    await abrir({}, resposta([], false));
    expect($("[data-rastreio-desligado]")).not.toBeNull();
    expect(mapa().getAttribute("data-marcadores")).toBe("");
    expect(mapa().getAttribute("data-pinos")).toBe("1:AGENDADA,2:IMPEDIDA");
  });
});
