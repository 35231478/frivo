// @vitest-environment happy-dom
/**
 * O DIA DE QUEM DESPACHA, na Agenda (DOM real, sem servidor):
 *  - Mês e Semana: o feriado no dia, um cartão por visita e a OS contada uma vez;
 *  - atualização automática: só busca de novo quando a versão muda, e espera enquanto há cartão na mão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn() }), usePathname: () => "/calendario", useSearchParams: () => new URLSearchParams(nav.busca) }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), toast: avisos.toast }));

let root: Root, caixa: HTMLDivElement;
const respostas: { status: number; corpo: unknown }[] = [];
const pedidos: { url: string; corpo: any }[] = [];
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
}
const card = (id: string, hora: string | null, equipeIds: string[], extra = {}) => ({
  chave: `os${id}:2027-01-12:${id}`, id: `os${id}`, numero: `OS-${id}`, origem: "MANUAL", atividadeId: id, clienteId: "c", tecnicoId: "t", tipoOsId: "tp", clienteCurto: "Hospital",
  clienteCompleto: "Hospital", unidadeId: null, unidade: null, tipoOs: "Preventiva", hora, dataFmt: "12/01/2027", tecnicoNome: "Ana", tecnicoAvatar: null, status: "AGENDADA", atividadeStatus: "AGENDADA", prioridade: "NORMAL", atrasada: false, equipeIds, duracaoMin: 60, ...extra,
});
beforeEach(() => {
  nav.push.mockReset(); nav.refresh.mockReset(); avisos.toast.mockReset(); respostas.length = 0; pedidos.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = respostas.shift() ?? { status: 200, corpo: { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Agenda, Mês e Semana", () => {
  it("o dia com feriado mostra o nome; a janela do dia conta a OS uma vez", async () => {
    const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
    const celulas = Array.from({ length: 7 }, (_, i) => ({ dateKey: `2027-01-${10 + i}`, dayNum: 10 + i, inMonth: true, isToday: false, rowIndex: 0, feriado: i === 2 ? "Aniversário" : null }));
    const duas = [card("1", "08:00", ["A"]), { ...card("2", "14:00", ["B"]), id: "os1" }];
    await montar(createElement(CalendarioGrid, { celulas, eventosPorDia: { "2027-01-12": duas } as any, opcoes: { clientes: [], tiposOs: [], tecnicos: [], unidades: [] } as any }));
    expect($$("[data-feriado]").map((e) => e.textContent)).toEqual(["Feriado", "Aniversário"]);
    await act(async () => $$("button").find((e) => /feriado: Aniversário/.test(e.getAttribute("aria-label") ?? ""))!.click()); await esperar();
    expect($("[data-total-dia]")!.textContent).toBe("1 ordem de serviço · Feriado: Aniversário");
    expect($$("[data-lista-dia] [data-cartao-os]")).toHaveLength(2);
    // A visão Dia espera a decisão do Edione: nada leva a ela
    expect($("[data-ver-por-equipe]")).toBeNull();
  });
});

describe("Atualização automática", () => {
  it("só busca de novo quando a versão muda, e espera com cartão na mão", async () => {
    vi.useFakeTimers();
    const { useAgendaViva, avisarAgendaOcupada, INTERVALO_AGENDA_MS } = await import("@/components/calendario/usar-agenda-viva");
    const atualizar = vi.fn();
    const Tela = () => { useAgendaViva({ de: "2027-01-12", ate: "2027-01-12", versao: "v1", atualizar }); return null; };
    await montar(createElement(Tela));
    const volta = async (versao: string) => { respostas.push({ status: 200, corpo: { versao } }); await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALO_AGENDA_MS); }); };
    await volta("v1"); expect(atualizar).toHaveBeenCalledTimes(0);
    await volta("v2"); expect(atualizar).toHaveBeenCalledTimes(1);
    await volta("v2"); expect(atualizar).toHaveBeenCalledTimes(1);
    act(() => avisarAgendaOcupada(true)); await volta("v3"); expect(atualizar).toHaveBeenCalledTimes(1);
    act(() => avisarAgendaOcupada(false)); respostas.length = 0; await volta("v3"); expect(atualizar).toHaveBeenCalledTimes(2);
    expect(pedidos[0].url).toBe("/api/calendario/versao?de=2027-01-12&ate=2027-01-12");
  });
});
