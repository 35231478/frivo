// @vitest-environment happy-dom
/**
 * LINHA DO TEMPO de quem despacha, num DOM de verdade: o técnico ausente com visita aparece no topo e na linha; o
 * deslocamento apertado e o feriado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AtividadeDoDia, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/linha-do-tempo", useSearchParams: () => new URLSearchParams() }));

const DIA = "2027-01-14";
const br = (h: string) => new Date(`${DIA}T${h}:00.000-03:00`).toISOString();
const ativ = (id: string, extra: Partial<AtividadeDoDia>): AtividadeDoDia => ({
  id, osId: `os-${id}`, numero: `OS-${id}`, cliente: `Cliente ${id}`, titulo: "Visita", unidade: null, tipoOs: null,
  responsavelId: null, tecnicoIds: [], inicio: br("09:00"), semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null,
  deslocamento: null, situacao: "AGENDADA", movel: true, ...extra,
} as AtividadeDoDia);
const local = (lat: number) => ({ id: `u${lat}`, nome: "Local", lat, lng: -46.63 }) as unknown as AtividadeDoDia["unidade"];
const TECNICOS: TecnicoDaOperacao[] = [
  { id: "tAna", nome: "Ana Campo", foto: null, equipeIds: [], ausencia: "férias" },
  { id: "tBia", nome: "Bia Campo", foto: null, equipeIds: [], ausencia: null },
  { id: "tCaio", nome: "Caio Fora", foto: null, equipeIds: [], ausencia: "afastado" },
];
const ATIVIDADES = [
  ativ("1", { tecnicoIds: ["tAna"], responsavelId: "tAna" }),
  ativ("2", { tecnicoIds: ["tAna"], responsavelId: "tAna", inicio: br("11:00") }),
  ativ("3", { tecnicoIds: ["tBia"], responsavelId: "tBia", inicio: br("14:00"), unidade: local(-23.55) }),
  ativ("4", { tecnicoIds: ["tBia"], responsavelId: "tBia", inicio: br("15:05"), unidade: local(-23.65) }),
];

let root: Root; let caixa: HTMLDivElement;
async function montar(props: Record<string, unknown> = {}) {
  const { LinhaDoTempo } = await import("@/components/linha-do-tempo/linha-do-tempo");
  await act(async () => {
    root.render(createElement(LinhaDoTempo, {
      dia: DIA, hoje: "2027-01-13", agoraIso: br("07:00"), versao: "v1", atividades: ATIVIDADES, tecnicos: TECNICOS, equipes: [], tiposOs: [], podeMover: true, podeCriar: true, ...props,
    } as any));
  });
}

beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); refresh.mockClear(); window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ versao: "v1" }), { status: 200 })));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("O técnico que falta", () => {
  it("só o ausente COM visita aparece no topo; o motivo fica na linha dos dois", async () => {
    await montar();
    expect([...caixa.querySelectorAll("[data-ausente]")].map((e) => e.textContent)).toEqual(["Ana Campo (férias)"]);
    expect([...caixa.querySelectorAll("[data-ausencia]")].map((e) => e.textContent)).toEqual(["férias", "afastado"]);
  });
});

describe("O resto da tela", () => {
  it("o deslocamento apertado vem com o motivo, e só na visita em que se chega tarde", async () => {
    await montar();
    expect([...caixa.querySelectorAll("[data-aperto]")].map((e) => e.getAttribute("data-aperto"))).toEqual(["4"]);
    expect(caixa.querySelector("[data-aperto='4']")!.closest("button")!.getAttribute("aria-label")).toMatch(/Deslocamento estimado de \d+ min; o intervalo é de 5 min/);
  });
  it("feriado no topo e atualização automática ligada", async () => {
    await montar({ feriado: "Tiradentes" });
    expect(caixa.querySelector("[data-feriado]")!.textContent).toBe("Feriado: Tiradentes");
    expect([...caixa.querySelectorAll("label")].find((l) => l.textContent!.includes("Atualizar periodicamente"))!.querySelector("[role=switch]")!.getAttribute("aria-checked")).toBe("true");
  });
});
