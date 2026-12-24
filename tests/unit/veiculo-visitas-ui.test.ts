// @vitest-environment happy-dom
/** VEÍCULO QUEBROU: a linha no veículo, a janela já preenchida e um Confirmar (components/veiculos/visitas-do-veiculo) */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { VisitasDoVeiculo } from "@/components/veiculos/visitas-do-veiculo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement;
const posts: any[] = [];
let lista: any;
beforeEach(() => {
  posts.length = 0;
  lista = {
    visitas: [{ id: "a", hoje: true, quando: "2027-03-15T12:00:00Z", semHorario: false, os: "OS-0001", cliente: "Hospital (fictício)", tecnico: "Rita" }, { id: "b", hoje: false, quando: "2027-03-16T12:00:00Z", semHorario: true, os: "OS-0002", cliente: "Loja (fictícia)", tecnico: null }],
    veiculos: [{ id: "v3", rotulo: "CCC3C33 — Fiat Fiorino", hoje: 0, total: 2 }],
  };
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    if (init?.method === "POST") { posts.push(JSON.parse(String(init.body))); lista = { visitas: [], veiculos: [] }; return new Response(JSON.stringify({ trocadas: 1, ficaram: 0 }), { status: 200 }); }
    return new Response(JSON.stringify(lista), { status: 200 });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const montar = async (extra: object = {}) => {
  const onManutencao = vi.fn();
  await act(async () => { root.render(createElement(VisitasDoVeiculo, { veiculoId: "v1", status: "ATIVO", podeMudarStatus: true, onManutencao, ...extra })); });
  await esperar();
  return onManutencao;
};

it("três toques: abrir, conferir e confirmar; as de hoje e o veículo livre já vêm; o status muda junto", async () => {
  const trocou = vi.fn(), marcou = await montar({ onTrocou: trocou });
  expect($("[data-visitas-do-veiculo]")!.textContent).toContain("2 visitas com este veículo a partir de hoje (1 hoje)");
  act(() => $("[data-passar-visitas]")!.click());
  expect($("[data-novo-veiculo]")!.textContent).toContain("CCC3C33 — Fiat Fiorino (livre)");
  expect($("[data-lista-visitas-veiculo]")!.textContent).not.toContain("OS-0002");
  act(() => $("[data-confirmar-veiculo]")!.click());
  await esperar();
  expect(posts).toEqual([{ para: "v3", ids: ["a"], manutencao: true }]);
  expect(marcou).toHaveBeenCalled();
  expect(trocou).toHaveBeenCalledTimes(1);
  expect($("[data-visitas-do-veiculo]")).toBeNull();
});

it("mais visitas que o limite: a linha diz quantas são ao todo", async () => {
  (lista as { total?: number }).total = 230;
  await montar();
  expect($("[data-visitas-do-veiculo]")!.textContent).toContain("Próximas 2 de 230 visitas com este veículo a partir de hoje");
});

it("sem visita marcada, a linha não aparece; quem não muda o status não vê a caixa", async () => {
  await montar({ podeMudarStatus: false });
  act(() => $("[data-passar-visitas]")!.click());
  expect($("[data-marcar-manutencao]")).toBeNull();
  act(() => root.unmount()); root = createRoot(caixa);
  lista = { visitas: [], veiculos: [] };
  await montar({ veiculoId: "v9" });
  expect($("[data-visitas-do-veiculo]")).toBeNull();
});
