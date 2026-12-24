// @vitest-environment happy-dom
/** O atraso na tela do Mapa: o contorno do pino, o recorte, a legenda e o caminho para a lista de Atividades */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/mapa", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/dynamic", () => ({ default: () => (p: any) => createElement("div", { "data-mapa": "", "data-pinos": p.atividades.map((a: any) => `${a.id}:${a.atraso ?? ""}`).join(",") }) }));

const DIA = "2026-12-15";
const ativ = (id: string) => ({ id, osId: `os-${id}`, numero: id, cliente: `Cliente ${id}`, titulo: "Visita", unidade: { nome: "Matriz", lat: -16.7, lng: -49.2 }, tipoOs: null, responsavelId: null, tecnicoIds: [], inicio: `${DIA}T12:00:00.000Z`, semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null, deslocamento: null, situacao: "AGENDADA", movel: true });
let root: Root, caixa: HTMLDivElement;
const $ = (s: string) => caixa.querySelector<HTMLElement>(s);
async function abrir(p: object = {}) {
  const { MapaClient } = await import("@/components/mapa/mapa-client");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(MapaClient, { inicial: { rastreio: false, tecnicos: [], geradoEm: `${DIA}T16:00:00.000Z` }, podeConfigurar: false, podeCriar: false, dia: DIA, hoje: DIA, atividades: [ativ("1"), ativ("2"), ativ("3")], tecnicos: [], ...p } as any)); });
}
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const pinos = () => $("[data-mapa]")!.getAttribute("data-pinos");

describe("Mapa: o atraso", () => {
  it("marca o pino, conta, recorta e leva à lista com o mesmo filtro", async () => {
    await abrir({ atraso: { doDia: { "2": "PASSOU_HORARIO", "3": "ATRASADA" }, outrosDias: 4 } });
    expect(pinos()).toBe("1:,2:PASSOU_HORARIO,3:ATRASADA");
    expect($("[data-so-atraso]")!.textContent!.trim()).toBe("Passou do horário · 2");
    expect($("[data-legenda-atraso]")).not.toBeNull();
    expect($("[data-ver-atraso]")!.getAttribute("href")).toBe("/atividades?passouHorario=1");
    expect($("[data-atrasadas-outros-dias]")!.textContent).toBe("Atrasadas de outros dias: 4");
    expect($("[data-atrasadas-outros-dias]")!.getAttribute("href")).toContain("/atividades?atrasadas=1&sort");
    await act(async () => $("[data-so-atraso]")!.click());
    expect(pinos()).toBe("2:PASSOU_HORARIO,3:ATRASADA");
    await act(async () => $("[data-so-atraso]")!.click());
    expect(pinos()).toBe("1:,2:PASSOU_HORARIO,3:ATRASADA");
  });
  it("dia passado diz Atrasada e recorta a lista no dia; sem atraso, nada aparece", async () => {
    await abrir({ hoje: "2026-12-16", atraso: { doDia: { "2": "ATRASADA" }, outrosDias: 0 } });
    expect($("[data-so-atraso]")!.textContent!.trim()).toBe("Atrasada · 1");
    expect($("[data-ver-atraso]")!.getAttribute("href")).toContain(`atrasadas=1&de=${DIA}&ate=${DIA}`);
    act(() => root.unmount()); caixa.remove();
    await abrir();
    expect([$("[data-so-atraso]"), $("[data-legenda-atraso]"), $("[data-atraso-do-dia]")]).toEqual([null, null, null]);
  });
});
