// @vitest-environment happy-dom
/** O mês que não foi feito: as regras puras e as janelas num DOM de verdade (o banco está em pmoc-mes-pg). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { textoDaExecucao } from "@/lib/pmoc-cumprimento";
import {
  ACAO_JUSTIFICOU, ACAO_RETIROU_JUSTIFICATIVA, detalheDaJustificativa, diasRemarcados, justificativasDoHistorico, mesSchema, type MesesDoPlano, type VisitaNaTela,
} from "@/lib/pmoc-mes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pmoc", useSearchParams: () => new URLSearchParams() }));

describe("mês não feito: regras", () => {
  const justificou = (mes: string, ns: string[], motivo: any, observacao: string | null = null) => ({ acao: ACAO_JUSTIFICOU, detalhes: detalheDaJustificativa(mes, ns, { motivo, observacao }) });
  it("a justificativa vai e volta pelo histórico; vale a última; retirar limpa; linha estranha é ignorada", () => {
    const linhas = [
      justificou("Julho de 2026", ["OS-1", "OS-2"], "Cliente fechado", "Recesso · 01/07\na 31/07: volta em agosto"), justificou("Julho de 2026", ["OS-3"], "Sem acesso"),
      { acao: "Remarcou o mês", detalhes: "Julho de 2026 · OS-3 · Cliente fechado" }, { acao: ACAO_JUSTIFICOU, detalhes: null }, { acao: ACAO_JUSTIFICOU, detalhes: "Julho de 2026 · OS-9 · Chuva" },
      { acao: ACAO_RETIROU_JUSTIFICATIVA, detalhes: detalheDaJustificativa("Julho de 2026", ["OS-2"], null) },
    ];
    expect([...justificativasDoHistorico(linhas)]).toEqual([["OS-1", { motivo: "Cliente fechado", observacao: "Recesso · 01/07 a 31/07: volta em agosto" }], ["OS-3", { motivo: "Sem acesso", observacao: null }]]);
    expect(justificativasDoHistorico([...linhas, justificou("Julho de 2026", ["OS-1"], "Outro motivo", "Obra")]).get("OS-1")).toEqual({ motivo: "Outro motivo", observacao: "Obra" });
  });
  it("as outras visitas guardam a distância da primeira, também na virada do ano e com a lista fora de ordem", () => {
    expect([...diasRemarcados([{ osId: "b", dia: "2026-07-15" }, { osId: "a", dia: "2026-07-13" }, { osId: "c", dia: "2026-07-13" }], "2026-12-30")]).toEqual([["b", "2027-01-01"], ["a", "2026-12-30"], ["c", "2026-12-30"]]);
  });
  it("a situação por extenso no documento", () => {
    const x = { osId: "1", osStatus: "CANCELADA", justificativa: { motivo: "Cliente fechado" as const, observacao: null } };
    expect(textoDaExecucao({ ...x, situacao: "NAO_REALIZADA" })).toBe("Não realizada: cliente fechado");
    expect(textoDaExecucao({ ...x, situacao: "ATRASADA" })).toBe("Atrasada: cliente fechado");
    expect(textoDaExecucao({ osId: "1", osStatus: "AGENDADA", situacao: "ATRASADA" })).toBe("Atrasada");
    expect(textoDaExecucao({ osId: "1", osStatus: "CANCELADA", situacao: "NAO_REALIZADA" })).toBe("Não realizada: OS cancelada");
  });
  it("o pedido: data de verdade, uma visita pelo menos, Outro motivo com descrição", () => {
    const ok = (c: unknown) => mesSchema.safeParse(c).success;
    expect([ok({ acao: "remarcar", visitas: [{ osId: "a", dia: "2026-02-30" }] }), ok({ acao: "remarcar", visitas: [] }), ok({ acao: "justificar", motivo: "Chuva", osIds: ["a"] }), ok({ acao: "justificar", motivo: "Outro motivo", observacao: "  ", osIds: ["a"] })]).toEqual([false, false, false, false]);
    expect([ok({ acao: "remarcar", visitas: [{ osId: "a", dia: "2026-02-28" }] }), ok({ acao: "justificar", motivo: "Outro motivo", observacao: "Obra", osIds: ["a"] })]).toEqual([true, true]);
  });
});

const visita = (n: number, extra: Partial<VisitaNaTela> = {}): VisitaNaTela => ({
  pmocId: "p1", plano: "PMOC 1", fimDoPlano: "2026-12-31", mes: "2026-07", osId: `o${n}`, numero: `OS-${n}`, atividadeId: `a${n}`, cronogramaId: "i1", tipo: "ATRASADA", dia: `2026-07-1${n}`, remarcavel: true,
  equipamentos: [{ id: `e${n}`, rotulo: `AC-${n}`, motivo: null }], total: 1, justificativa: null, local: "Sede", servico: "Preventiva mensal", hora: "08:00", tecnico: "Rafael", ...extra,
});

describe("mês não feito: tela", () => {
  let raiz: Root, div: HTMLDivElement, pedidos: any[], resposta: (c: any) => unknown, dados: MesesDoPlano;
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  const tocar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const digitar = async (el: HTMLElement | null, valor: string, evento = "input") => {
    expect(el).toBeTruthy();
    await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, valor); el!.dispatchEvent(new Event(evento, { bubbles: true })); });
    await act(async () => { el!.dispatchEvent(new Event("focusout", { bubbles: true })); });
  };
  const montar = async (visitas: VisitaNaTela[], extra: Partial<MesesDoPlano> = {}) => {
    dados = { visitas, podeEditar: true, podeCancelar: true, ...extra };
    const { VisitasSemFazer } = await import("@/components/pmoc/pmoc-mes"), { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await act(async () => { raiz.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(VisitasSemFazer, { pmocId: "p1" }) } as any)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-08-05T15:00:00Z"));
    div = document.createElement("div"); document.body.appendChild(div); raiz = createRoot(div); pedidos = [];
    resposta = (c) => ({ ok: true, resultados: (c.visitas?.map((v: any) => v.osId) ?? c.osIds ?? [c.osId]).map((osId: string) => ({ osId, numero: osId, ok: true })) });
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: any) => {
      if (i?.method !== "POST") return new Response(JSON.stringify(dados));
      const c = JSON.parse(i.body); pedidos.push(c); return new Response(JSON.stringify(resposta(c)));
    }));
  });
  afterEach(async () => { await act(async () => raiz.unmount()); div.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("sem nada pendente o quadro não aparece", async () => {
    await montar([]); expect($("[data-visitas-sem-fazer]")).toBeNull();
  });
  it("o mês atrasado aparece mesmo quando é antigo", async () => {
    await montar([visita(1, { mes: "2026-01" }), ...[2, 3, 4, 5].map((n) => visita(n, { mes: `2026-0${n}`, tipo: "NAO_ATENDIDOS", remarcavel: false }))]);
    expect([...document.querySelectorAll("[data-mes-sem-fazer]")].map((e) => e.getAttribute("data-mes-sem-fazer"))).toEqual(["2026-05", "2026-04", "2026-03", "2026-01"]);
    await tocar($("[data-todos-os-meses]")); expect(document.querySelectorAll("[data-mes-sem-fazer]").length).toBe(5);
  });
  it("REMARCAR: uma data só leva todas, com o mesmo intervalo; outros planos entram com um toque; a data passada é recusada", async () => {
    await montar([visita(3), visita(5), visita(7, { pmocId: "p2", plano: "PMOC 2" })]);
    await tocar($("[data-remarcar='2026-07']")); expect(document.querySelectorAll("[data-visita-na-janela]").length).toBe(2);
    await tocar($("[data-outros-planos]"));
    await digitar($("input[aria-label='Dia']"), "01/08/2026"); await tocar($("[data-salvar-mes]")); expect(pedidos).toEqual([]);
    await digitar($("input[aria-label='Dia']"), "10/08/2026"); await tocar($("[data-salvar-mes]"));
    expect(pedidos[0]).toMatchObject({ acao: "remarcar", avisarCliente: false, visitas: [{ osId: "o3", dia: "2026-08-10" }, { osId: "o5", dia: "2026-08-12" }, { osId: "o7", dia: "2026-08-14" }] });
    expect($("[data-janela-mes]")).toBeNull();
  });
  it("conflito em uma: a janela fica só com ela, com o motivo e Remarcar mesmo assim", async () => {
    await montar([visita(3), visita(5)]);
    resposta = (c) => ({ ok: true, resultados: c.visitas.map((v: any) => (v.osId === "o5" && !c.confirmarConflito ? { osId: "o5", numero: "OS-5", ok: false, conflito: true, erro: "Rafael já tem visita nesse horário." } : { osId: v.osId, numero: v.osId, ok: true })) });
    await tocar($("[data-remarcar]")); await digitar($("input[aria-label='Dia']"), "10/08/2026"); await tocar($("[data-salvar-mes]"));
    expect($("[data-falha-visita]")?.textContent).toContain("Rafael já tem visita"); expect(document.querySelectorAll("[data-visita-na-janela]").length).toBe(1);
    await tocar($("[data-mesmo-assim]"));
    expect(pedidos[1]).toMatchObject({ confirmarConflito: true, visitas: [{ osId: "o5" }] }); expect($("[data-janela-mes]")).toBeNull();
  });
  it("JUSTIFICAR: pede o motivo; sem a permissão de cancelar a OS segue aberta", async () => {
    await montar([visita(3)], { podeCancelar: false });
    await tocar($("[data-justificar='2026-07']")); expect($("[data-sem-cancelar]")).toBeTruthy();
    await tocar($("[data-salvar-mes]")); expect(pedidos).toEqual([]);
    await digitar($("[data-motivo-do-mes]"), "Cliente fechado", "change"); await tocar($("[data-salvar-mes]"));
    expect(pedidos[0]).toEqual({ acao: "justificar", motivo: "Cliente fechado", observacao: null, cancelar: false, osIds: ["o3"] });
  });
  it("NOVA VISITA só para os equipamentos marcados; quem só consulta não vê botão", async () => {
    const v = visita(3, { tipo: "NAO_ATENDIDOS", remarcavel: false, total: 9, equipamentos: [{ id: "e1", rotulo: "AC-1", motivo: "Sala trancada" }, { id: "e2", rotulo: "AC-2", motivo: "Sala trancada" }] });
    await montar([v]); expect($("[data-visita-sem-fazer]")?.textContent).toContain("AC-1; AC-2: Sala trancada");
    await tocar($("[data-nova-visita]")); await tocar(document.querySelectorAll("[data-equipamento]")[1]); await digitar($("input[aria-label='Dia']"), "10/08/2026"); await tocar($("[data-salvar-mes]"));
    expect(pedidos[0]).toEqual({ acao: "nova-visita", osId: "o3", dia: "2026-08-10", equipamentoIds: ["e1"] });
    await act(async () => raiz.unmount()); raiz = createRoot(div); await montar([v], { podeEditar: false });
    expect($("[data-visitas-sem-fazer]")).toBeTruthy(); expect($("[data-nova-visita], [data-justificar], [data-remarcar-mes]")).toBeNull();
  });
});
