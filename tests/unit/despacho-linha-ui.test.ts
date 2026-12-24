// @vitest-environment happy-dom
/**
 * LINHA DO TEMPO de quem despacha, num DOM de verdade: o técnico ausente com visita aparece no topo e na linha; passar as
 * visitas dele chama a troca em lote; o conflito pergunta; o deslocamento apertado, o feriado e quem não pode editar.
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

let root: Root; let caixa: HTMLDivElement; let lote: any[]; let resposta: any;
async function montar(props: Record<string, unknown> = {}) {
  const { LinhaDoTempo } = await import("@/components/linha-do-tempo/linha-do-tempo");
  await act(async () => {
    root.render(createElement(LinhaDoTempo, {
      dia: DIA, hoje: "2027-01-13", agoraIso: br("07:00"), versao: "v1", atividades: ATIVIDADES, tecnicos: TECNICOS, equipes: [], tiposOs: [], podeMover: true, podeCriar: true, ...props,
    } as any));
  });
}
const clicar = async (seletor: string) => { const e = document.querySelector<HTMLElement>(seletor); expect(e, seletor).toBeTruthy(); await act(async () => { e!.click(); }); };

beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); refresh.mockClear(); window.localStorage.clear(); lote = [];
  resposta = { itens: [{ id: "1", rotulo: "OS 1", ok: true }, { id: "2", rotulo: "OS 2", ok: true }] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/api/atividades/lote")) { lote.push(JSON.parse(String(init!.body))); return new Response(JSON.stringify(resposta), { status: 200 }); }
    return new Response(JSON.stringify({ versao: "v1" }), { status: 200 });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("O técnico que falta", () => {
  it("só o ausente COM visita aparece no topo; o motivo fica na linha dos dois", async () => {
    await montar();
    expect([...caixa.querySelectorAll("[data-ausente]")].map((e) => e.textContent)).toEqual(["Ana Campo (férias)"]);
    expect([...caixa.querySelectorAll("[data-ausencia]")].map((e) => e.textContent)).toEqual(["férias", "afastado"]);
  });
  it("passar as visitas: quem recebe vem ordenado, o pedido vai com quem sai e quem entra, e a tela busca de novo", async () => {
    await montar();
    await clicar("[data-ausente=tAna]");
    const opcoes = [...document.querySelectorAll<HTMLInputElement>("[data-quem-recebe] input")];
    expect(opcoes.map((o) => o.value)).toEqual(["tBia", "tCaio"]);
    expect(document.querySelector("[data-quem-recebe]")!.textContent).toContain("Ausente: afastado");
    expect(document.querySelector<HTMLButtonElement>("[data-confirmar-passar]")!.disabled).toBe(true);
    await act(async () => { opcoes[0].click(); });
    await clicar("[data-confirmar-passar]");
    expect(lote).toEqual([{ acao: "trocar-tecnico", ids: ["1", "2"], de: "tAna", para: "tBia", confirmarConflito: false }]);
    expect(document.querySelector("[data-passar-visitas]")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });
  it("com conflito, mostra o motivo e só repete a que conflitou", async () => {
    resposta = { itens: [{ id: "1", rotulo: "OS 1", ok: true }, { id: "2", rotulo: "OS 2", ok: false, conflito: true, motivo: "Conflito de horário." }] };
    await montar();
    await clicar("[data-ausente=tAna]");
    await clicar("[data-quem-recebe] input");
    await clicar("[data-confirmar-passar]");
    expect(document.querySelector("[data-resultado-passar]")!.textContent).toContain("Conflito de horário.");
    resposta = { itens: [{ id: "2", rotulo: "OS 2", ok: true }] };
    await clicar("[data-passar-mesmo-assim]");
    expect(lote[1]).toMatchObject({ ids: ["2"], confirmarConflito: true, jaTrocadas: ["1"] });
    expect(document.querySelector("[data-passar-visitas]")).toBeNull();
  });
  it("sem permissão de editar, o aviso aparece sem botão", async () => {
    await montar({ podeMover: false });
    expect(caixa.querySelector("[data-ausente=tAna]")!.tagName).toBe("SPAN");
    expect(caixa.querySelector("[data-passar-de]")).toBeNull();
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
    expect([...caixa.querySelectorAll("label")].find((l) => l.textContent!.includes("Atualizar periodicamente"))!.querySelector("input")!.checked).toBe(true);
  });
});
