// @vitest-environment happy-dom
/**
 * COBERTURA DO OPERACIONAL — VO-12: o total do topo da Linha do tempo bate com o que a tela mostra.
 * Antes o "N atividades em dd/mm" só olhava o filtro de tipo e de situação: com Técnico ou Equipe,
 * a tela mostrava 2 barras e o total dizia 4. Agora conta as atividades que aparecem em alguma linha,
 * uma vez cada, mesmo quando a atividade tem dois técnicos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AtividadeDoDia, TecnicoDaOperacao } from "@/lib/operacao/atividades-do-dia-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/linha-do-tempo", useSearchParams: () => new URLSearchParams() }));

const DIA = "2026-12-15";
const br = (hhmm: string) => new Date(`${DIA}T${hhmm}:00.000-03:00`).toISOString();
const ativ = (id: string, extra: Partial<AtividadeDoDia>): AtividadeDoDia => ({
  id, osId: `os-${id}`, numero: `OS-${id}`, cliente: `Cliente ${id}`, titulo: "Visita", unidade: null, tipoOs: { id: "tp1", nome: "Preventiva" },
  responsavelId: null, tecnicoIds: [], inicio: br("09:00"), semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null,
  deslocamento: null, situacao: "AGENDADA", movel: true, ...extra,
});
const TECNICOS: TecnicoDaOperacao[] = [
  { id: "tAna", nome: "Ana Campo", foto: null, equipeIds: ["eq1"] },
  { id: "tBia", nome: "Bia Campo", foto: null, equipeIds: [] },
];
const ATIVIDADES = [
  ativ("1", { tecnicoIds: ["tAna"], responsavelId: "tAna" }),
  ativ("2", { tecnicoIds: ["tBia"], responsavelId: "tBia", tipoOs: { id: "tp2", nome: "Corretiva" } }),
  ativ("3", { tecnicoIds: ["tAna", "tBia"], responsavelId: "tAna", inicio: br("14:00") }),
  ativ("4", { situacao: "PENDENTE", inicio: br("13:00") }),
];

let root: Root; let caixa: HTMLDivElement;
async function montar() {
  const { LinhaDoTempo } = await import("@/components/linha-do-tempo/linha-do-tempo");
  await act(async () => {
    root.render(createElement(LinhaDoTempo, {
      dia: DIA, hoje: DIA, agoraIso: br("10:00"), atividades: ATIVIDADES, tecnicos: TECNICOS, equipes: [{ id: "eq1", nome: "Equipe Norte" }],
      tiposOs: [{ id: "tp1", nome: "Preventiva" }, { id: "tp2", nome: "Corretiva" }], podeMover: true, podeCriar: true,
    } as any));
  });
}
const total = () => caixa.querySelector("[data-total-atividades]")!.textContent;
/** Abre o Mais filtros, escolhe e aplica */
async function escolher(rotulo: string, valor: string) {
  if (!caixa.querySelector<HTMLButtonElement>("[data-painel-filtros]")) await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-mais-filtros]")!.click(); });
  const s = caixa.querySelector<HTMLSelectElement>(`[data-filtro="${rotulo}"]`)!;
  await act(async () => { s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-aplicar-filtros]")!.click(); });
}

beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); window.localStorage.clear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

describe("VO-12 — total da Linha do tempo", () => {
  it("sem filtro conta todas, e a atividade com dois técnicos entra uma vez", async () => {
    await montar();
    expect(total()).toBe("4 atividades em 15/12/2026");
  });

  it("com o filtro de técnico conta só as atividades das linhas que ficaram", async () => {
    await montar();
    await escolher("Técnico", "tBia");
    expect(total()).toBe("2 atividades em 15/12/2026");
    await escolher("Técnico", "tAna");
    expect(total()).toBe("2 atividades em 15/12/2026");
  });

  it("com o filtro de equipe também; tipo e situação continuam valendo", async () => {
    await montar();
    await escolher("Equipe", "eq1");
    expect(total()).toBe("2 atividades em 15/12/2026");
    await escolher("Equipe", "");
    await escolher("Tipo de OS", "tp2");
    expect(total()).toBe("1 atividade em 15/12/2026");
    await escolher("Tipo de OS", "");
    await escolher("Situação", "PENDENTE");
    expect(total()).toBe("1 atividade em 15/12/2026");
  });
});
