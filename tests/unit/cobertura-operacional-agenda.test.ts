// @vitest-environment happy-dom
/**
 * VO-01 (cobertura do operacional, 18/12): o cabeçalho da Agenda dizia "51 ordens de serviço" em dezembro e a lista de
 * OS do mesmo mês, 49. A Agenda contava CARTÕES: a OS com visita em dois dias tem dois cartões. Agora o cabeçalho
 * (calendario-painel) conta a OS uma vez, no total do mês e no "N de M" com filtro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/calendario",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const CELULAS = [
  { dateKey: "2026-12-09", dayNum: 9, inMonth: true, isToday: false, rowIndex: 0 },
  { dateKey: "2026-12-10", dayNum: 10, inMonth: true, isToday: false, rowIndex: 0 },
];
const OPCOES = { clientes: [], tiposOs: [], tecnicos: [], unidades: [] };
const cartao = (id: string, numero: string, dia: string) => ({
  chave: `${id}:${dia}`, id, numero, origem: "MANUAL", atividadeId: `${id}-${dia}`, clienteId: "c1", tecnicoId: null, tecnicoIds: [],
  tipoOsId: null, clienteCurto: "Cliente", clienteCompleto: "Cliente", unidadeId: null, unidade: null, tipoOs: null, hora: "08:00",
  dataFmt: dia, tecnicoNome: null, tecnicoAvatar: null, membros: [], equipeNome: null, equipeCor: null, veiculo: null, visita: null,
  status: "AGENDADA", prioridade: "NORMAL", projetoId: null, obra: null, atrasada: false, deslocamento: false,
});
// A OS-10 tem visita nos dois dias; a OS-11, só no dia 10
const EVENTOS = {
  "2026-12-09": [cartao("os10", "OS-10", "2026-12-09")],
  "2026-12-10": [cartao("os10", "OS-10", "2026-12-10"), cartao("os11", "OS-11", "2026-12-10")],
};

async function montar(url: string, totalMes: number) {
  window.history.replaceState(null, "", url);
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { CalendarioPainel } = await import("@/components/calendario/calendario-painel");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, {
      role: "OPERADOR", permissoes: permissoesTotais(),
      children: createElement(CalendarioPainel, { celulas: CELULAS, eventosPorDia: EVENTOS, opcoes: OPCOES, totalMes } as any),
    }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const resumo = () => document.querySelector("[data-resumo-calendario]")!.textContent!.replace(/\s+/g, " ").trim();

describe("VO-01: a Agenda conta ordens de serviço, não cartões", () => {
  it("sem filtro: 3 cartões de 2 OS dão \"2 ordens de serviço\" (o total de cartões que a página manda não conta)", async () => {
    await montar("/calendario?mes=12&ano=2026&view=mensal", 3);
    expect(resumo()).toBe("2 ordens de serviço");
  });

  it("com filtro, a OS de dois dias conta uma vez no \"N de M\"", async () => {
    await montar("/calendario?mes=12&ano=2026&view=mensal&numero=OS-10", 3);
    expect(resumo()).toBe("1 de 2 ordens de serviço");
  });

  it("o cabeçalho não usa mais o totalMes da página", () => {
    const f = readFileSync(path.resolve(__dirname, "../../components/calendario/calendario-painel.tsx"), "utf8");
    expect(f).not.toMatch(/\{totalMes\}/);
  });
});
