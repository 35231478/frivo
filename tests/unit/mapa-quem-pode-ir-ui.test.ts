// @vitest-environment happy-dom
/** "Técnicos mais perto" na tela do Mapa: a habilidade e o horário na linha, os demais separados, e quem não tem posição também */
import { afterEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/mapa", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

it("ordem, motivo e texto; sem a OS escolhida, a lista é a de sempre", async () => {
  const { MapaClient } = await import("@/components/mapa/mapa-client");
  const t = (id: string, lat: number | null) => ({ id, nome: id, os: null, posicao: lat === null ? null : { lat, lng: -48.9, precisaoM: 10, bateria: 80, carregando: false, registradoEm: new Date().toISOString(), motivo: "ABRIU_APP", origem: "WEB" } });
  const c = (x: object) => ({ competente: true, especialidades: [], fora: null, horario: "Livre no resto do dia", livre: true, ...x });
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const abrir = (p: object) => act(async () => { root.render(createElement(MapaClient, {
    inicial: { rastreio: true, geradoEm: new Date().toISOString(), tecnicos: [t("Teo", -16.301), t("Ivo", -16.31), t("Gil", null)] }, podeConfigurar: false, ...p } as any)); });
  await abrir({ perto: { osId: "o9", rotulo: "OS-9", lat: -16.3, lng: -48.9, tipoOs: { id: "c", nome: "Corretiva" } },
    candidatos: { Teo: c({ competente: false, especialidades: ["Limpeza"] }), Ivo: c({ horario: "Livre até 16:30", especialidades: ["Chiller"] }), Gil: c({ fora: "férias" }) } });
  const ids = () => [...caixa.querySelectorAll("[data-tecnico-no-mapa]")].map((e) => e.getAttribute("data-tecnico-no-mapa"));
  const linha = (s: string) => caixa.querySelector(s)!.closest("li")!.textContent;
  expect(ids()).toEqual(["Ivo", "Teo"]);
  expect(linha('[data-tecnico-no-mapa="Ivo"]')).toMatch(/Livre até 16:30Faz Corretiva · Chiller/);
  expect(linha('[data-tecnico-no-mapa="Teo"]')).toMatch(/^Demais colaboradores.*Não faz Corretiva · Limpeza/);
  expect(caixa.querySelector('[data-tecnico-sem-posicao="Gil"]')!.textContent).toContain("Fora: férias");
  await abrir({ perto: null, candidatos: undefined });
  expect(caixa.querySelector("[data-quem-pode-ir], [data-demais-tecnicos]")).toBeNull();
});
