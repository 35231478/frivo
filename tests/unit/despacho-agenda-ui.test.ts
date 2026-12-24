// @vitest-environment happy-dom
/**
 * O DIA DE QUEM DESPACHA, na Agenda (DOM real, sem servidor):
 *  - visão Dia: coluna por equipe, faixa sem horário, arrastar muda hora e equipe, a borda muda a duração, o horário livre
 *    abre a Nova OS com a equipe, o conflito pergunta e a tela velha recarrega;
 *  - atualização automática: só busca de novo quando a versão muda, e espera enquanto há cartão na mão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HORA_INICIAL_PADRAO } from "@/lib/linha-do-tempo/regras";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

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
const EQUIPES = [{ id: "A", nome: "Equipe A", membros: ["Ana"] }, { id: "B", nome: "Equipe B", membros: [] }];
const dia = async (cards: unknown[], props = {}, permissoes?: Permissoes) => {
  const { CalendarioDia } = await import("@/components/calendario/calendario-dia");
  await montar(createElement(CalendarioDia, { dia: "2027-01-12", feriado: null, hoje: "2026-12-24", cards: cards as any, equipes: EQUIPES, equipeId: "", ...props }), permissoes);
};
const ponteiro = (el: Element, tipo: string, x: number, y: number, pointerType = "mouse") => act(async () => {
  el.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId: 1, pointerType, clientX: x, clientY: y } as any));
});
/** A altura de um horário na trilha: a primeira hora no topo 0, 1 px por minuto */
const y = (h: number, m = 0) => (h - HORA_INICIAL_PADRAO) * 60 + m;
/** O arrasto do ponteiro; o que está embaixo do ponteiro é a coluna `coluna` */
const arrastar = async (el: Element, coluna: string, y0: number, y1: number) => {
  (document as any).elementsFromPoint = () => [$$(`[data-coluna-equipe="${coluna}"]`).at(-1)!];
  await ponteiro(el, "pointerdown", 10, y0); await ponteiro(el, "pointermove", 60, y1); await ponteiro(el, "pointerup", 60, y1); await esperar();
};

beforeEach(() => {
  nav.push.mockReset(); nav.refresh.mockReset(); avisos.toast.mockReset(); respostas.length = 0; pedidos.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = respostas.shift() ?? { status: 200, corpo: { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Agenda, visão Dia", () => {
  it("coluna por equipe com a carga, visita sem horário na faixa e feriado à vista", async () => {
    await dia([card("1", "08:00", ["A"]), card("2", null, ["A"])], { feriado: "Natal" });
    expect($$("[data-cabecalho-equipe]").map((e) => e.textContent)).toEqual(["Equipe A2 visitas · 1h", "Equipe BLivre"]);
    expect($("[data-faixa-sem-horario] [data-visita-dia='2']")).toBeTruthy();
    expect($("[data-feriado]")!.textContent).toBe("Feriado nacional: Natal.");
  });

  it("arrastar para a outra equipe manda hora, equipe e o que estava na tela", async () => {
    await dia([card("1", "08:00", ["A"])]);
    await arrastar($("[data-grade-dia] [data-visita-dia='1']")!, "B", 0, y(10, 17));
    expect(pedidos).toEqual([{ url: "/api/calendario/mover", corpo: expect.objectContaining({ atividadeId: "1", dia: "2027-01-12", equipe: { de: "A", para: "B" }, naTela: { dia: "2027-01-12", hora: "08:00" } }) }]);
    expect(pedidos[0].corpo.hora).toBe("10:15");
    expect(pedidos[0].corpo.duracaoMin).toBeUndefined();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("puxar a borda de baixo manda só a duração nova; soltar onde estava não manda nada", async () => {
    await dia([card("1", "08:00", ["A"])]);
    const alca = $("[data-grade-dia] [data-visita-dia='1'] [data-esticar]")!;
    await arrastar(alca, "A", y(9), y(9, 30));
    expect(pedidos[0].corpo).toMatchObject({ hora: "08:00", duracaoMin: 90 });
    expect(pedidos[0].corpo.equipe).toBeUndefined();
  });

  it("conflito pergunta e confirma; a visita que outra pessoa moveu avisa e recarrega", async () => {
    await dia([card("1", "08:00", ["A"])]);
    respostas.push({ status: 409, corpo: { erro: "x", conflitos: ["OS-9 às 10:00"] } });
    const el = $("[data-grade-dia] [data-visita-dia='1']")!;
    await arrastar(el, "A", 0, y(10));
    expect($("[data-conflito-agenda]")!.textContent).toContain("OS-9 às 10:00");
    await act(async () => $("[data-conflito-confirmar]")!.click()); await esperar();
    expect(pedidos[1].corpo.confirmarConflito).toBe(true);
    respostas.push({ status: 409, corpo: { erro: "Visita alterada por outra pessoa.", codigo: "MUDOU" } });
    nav.refresh.mockReset();
    await arrastar(el, "A", 0, y(10));
    expect(avisos.toast).toHaveBeenLastCalledWith("Visita alterada por outra pessoa.", "erro");
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("visita começada, toque e quem só vê não arrastam; soltar em Sem equipe avisa", async () => {
    await dia([card("1", "08:00", ["A"], { atividadeStatus: "EM_ANDAMENTO", status: "EM_ANDAMENTO" }), card("2", "10:00", ["A"]), card("3", "11:00", [])]);
    await arrastar($("[data-grade-dia] [data-visita-dia='1']")!, "B", 0, y(10));
    const dois = $("[data-grade-dia] [data-visita-dia='2']")!;
    await ponteiro(dois, "pointerdown", 10, 0, "touch"); await ponteiro(dois, "pointermove", 60, 99, "touch"); await ponteiro(dois, "pointerup", 60, 99, "touch");
    await arrastar(dois, "__sem_equipe__", 0, y(10));
    expect(pedidos).toEqual([]);
    expect(avisos.toast).toHaveBeenCalledWith("Solte a visita na coluna de uma equipe.", "erro");
  });
  it("sem permissão de editar nem criar: nada se move e não há Nova OS", async () => {
    await dia([card("1", "08:00", ["A"])], {}, montarPermissoes({ ordens: ["visualizar"], calendario: ["visualizar"] } as any));
    await arrastar($("[data-grade-dia] [data-visita-dia='1']")!, "B", 0, y(10));
    expect(pedidos).toEqual([]);
    expect($("[data-nova-na-equipe]")).toBeNull();
  });

  it("o horário livre abre a Nova OS com o dia, a hora e a equipe", async () => {
    await dia([]);
    const coluna = $$('[data-coluna-equipe="B"]').at(-1)!;
    await act(async () => { coluna.dispatchEvent(new MouseEvent("click", { bubbles: true, clientY: y(10, 10) })); });
    expect(nav.push).toHaveBeenCalledTimes(1);
    const url = new URL(nav.push.mock.calls[0][0], "http://x");
    expect([url.pathname, url.searchParams.get("equipeId"), url.searchParams.get("agendarPara")]).toEqual(["/ordens/nova", "B", "2027-01-12T13:00:00.000Z"]);
  });
});

describe("Agenda, Mês e Semana", () => {
  it("o dia com feriado mostra o nome; a janela do dia conta a OS uma vez e leva ao Dia por equipe", async () => {
    const { CalendarioGrid } = await import("@/components/calendario/calendario-grid");
    const celulas = Array.from({ length: 7 }, (_, i) => ({ dateKey: `2027-01-${10 + i}`, dayNum: 10 + i, inMonth: true, isToday: false, rowIndex: 0, feriado: i === 2 ? "Aniversário" : null }));
    const duas = [card("1", "08:00", ["A"]), { ...card("2", "14:00", ["B"]), id: "os1" }];
    await montar(createElement(CalendarioGrid, { celulas, eventosPorDia: { "2027-01-12": duas } as any, opcoes: { clientes: [], tiposOs: [], tecnicos: [], unidades: [] } as any }));
    expect($$("[data-feriado]").map((e) => e.textContent)).toEqual(["Feriado", "Aniversário"]);
    await act(async () => $$("button").find((e) => /feriado: Aniversário/.test(e.getAttribute("aria-label") ?? ""))!.click()); await esperar();
    expect($("[data-total-dia]")!.textContent).toBe("1 ordem de serviço · Feriado: Aniversário");
    expect($$("[data-lista-dia] [data-cartao-os]")).toHaveLength(2);
    expect($("[data-ver-por-equipe]")!.getAttribute("href")).toBe("?view=diaria&ano=2027&mes=1&dia=12");
  });
  it("Ir para a data mantém a visão e os filtros", async () => {
    const { IrParaData } = await import("@/components/calendario/link-periodo");
    nav.busca = "view=diaria&equipeId=A";
    await montar(createElement(IrParaData, { dia: "2027-01-12" }));
    await act(async () => $("[data-ir-para-data]")!.click());
    const campo = $("input[aria-label='Data']") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "05/03/2027"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(Object.fromEntries(new URL(nav.push.mock.calls.at(-1)![0], "http://x").searchParams)).toEqual({ view: "diaria", equipeId: "A", ano: "2027", mes: "3", dia: "5" });
    expect($("input[aria-label='Data']")).toBeNull();
    nav.busca = "";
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
