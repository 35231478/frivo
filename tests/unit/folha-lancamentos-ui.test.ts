// @vitest-environment happy-dom
/**
 * LANÇAMENTOS DO MÊS — o componente único (components/folha/lancamentos-do-mes) e o atalho da linha
 * (components/folha/botao-lancamentos) num DOM de verdade (anotação do dono, 30/11):
 *  - a hora extra começa "por horas" com a sugestão (hora normal + 50%) e a conta ao vivo; o POST leva o que a tela mostra;
 *  - bônus e desconto vão pelo valor; o erro do campo cai no campo (o da tela e o do servidor);
 *  - a lista mostra quem lançou e quando, quem alterou e quem excluiu (o excluído fica riscado e sem ações);
 *  - editar troca o formulário e faz PUT; excluir pergunta e faz POST …/excluir (nunca DELETE);
 *  - mês fechado: sem formulário e sem ações, com o motivo;
 *  - o atalho da linha mostra o saldo do mês e abre a gaveta com o componente; ao fechar depois de lançar, a lista refaz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/custo-pessoal", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast), confirmar: vi.fn(async () => true) };
});

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown } | (() => { status: number; corpo: unknown })>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null | undefined, v: string) => {
  expect(el, "campo").toBeTruthy();
  const tag = (el as HTMLElement).tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : (el as HTMLElement).tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(tag, "value")!.set!.call(el, v);
    (el as HTMLElement).dispatchEvent(new Event((el as HTMLElement).tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  await esperar();
};
const toasts = async () => vi.mocked((await import("@/components/ui/avisos")).toast).mock.calls.map((c) => [c[0], c[1] ?? "sucesso"]);
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: [createElement(Avisos, { key: "a" }), createElement("div", { key: "t" }, el)] }));
  });
  await esperar();
}

const L = (extra: Record<string, unknown> = {}) => ({
  id: "l1", tipo: "BONUS", data: "2026-12-08", horas: null, valorHora: null, valor: 300, observacao: "Meta",
  criadoPorNome: "Ana Souza", criadoEm: "2026-12-10T18:00:00.000Z", alteradoPorNome: null, alteradoEm: null, excluidoPorNome: null, excluidoEm: null, ...extra,
});
const ESTADO = (lancamentos: unknown[] = [], extra: Record<string, unknown> = {}) => ({ competencia: "2026-12", aberta: true, fechada: false, motivo: null, lancamentos, ...extra });
const GET = "GET /api/folha/lancamentos?colaboradorId=t1";

beforeEach(() => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T15:00:00-03:00"));
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const metodo = (init.method ?? "GET").toUpperCase();
    chamadas.push({ url: String(u), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r0 = respostas[`${metodo} ${u}`];
    const r = typeof r0 === "function" ? r0() : r0 ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.parentNode?.removeChild(caixa);
  document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.useRealTimers();
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
});

const componente = async (valorHoraExtra = 21.83) => {
  const { LancamentosDoMes } = await import("@/components/folha/lancamentos-do-mes");
  await montar(createElement(LancamentosDoMes, { colaboradorId: "t1", nome: "Carlos Dias", valorHoraExtra }));
};

describe("Lançamentos do mês — lançar", () => {
  it("hora extra: começa por horas com a sugestão (hora + 50%), mostra a conta e manda o que a tela mostra", async () => {
    let lista = ESTADO();
    respostas[GET] = () => ({ status: 200, corpo: lista });
    respostas["POST /api/folha/lancamentos"] = () => { lista = ESTADO([L({ tipo: "HORA_EXTRA", horas: 10, valorHora: 21.83, valor: 218.3, observacao: null })]); return { status: 201, corpo: { id: "l1" } }; };
    await componente();
    expect(txt($("[data-lancamentos-do-mes='t1']"))).toContain("Folha de dezembro de 2026");
    expect($<HTMLSelectElement>("[data-campo='tipo']")!.value).toBe("HORA_EXTRA");
    expect($("[data-modo='horas']")!.getAttribute("aria-checked")).toBe("true");
    expect($<HTMLInputElement>("[data-campo='valorHora']")!.value).toBe("21,83");
    expect(txt(document.body)).toContain("Sugestão: hora normal + 50%");
    await digitar($("[data-campo='horas']"), "10");
    expect(txt($("[data-previa-lancamento]"))).toBe("= R$ 218,30");
    await clicar($("[data-salvar-lancamento]"));
    expect(gravacoes()).toEqual([{ url: "/api/folha/lancamentos", metodo: "POST", corpo: {
      colaboradorId: "t1", tipo: "HORA_EXTRA", data: "2026-12-10", porHoras: true, valor: null, horas: 10, valorHora: 21.83, observacao: null,
    } }]);
    expect(await toasts()).toEqual([["Hora extra lançada na folha.", "sucesso"]]);
    expect(txt($("[data-saldo-lancamentos]"))).toBe("1 lançamento · + R$ 218,30");
    // o formulário volta ao começo
    expect($<HTMLInputElement>("[data-campo='horas']")!.value).toBe("");
  });

  it("bônus e desconto vão pelo valor; o campo vazio acusa no campo e nada é enviado; o erro do servidor cai no campo", async () => {
    respostas[GET] = { status: 200, corpo: ESTADO() };
    respostas["POST /api/folha/lancamentos"] = { status: 400, corpo: { erro: "A data não pode passar do fim do mês da folha", campos: { data: "A data não pode passar do fim do mês da folha" } } };
    await componente();
    await digitar($("[data-campo='tipo']"), "DESCONTO");
    expect($("[data-modo='valor']")!.getAttribute("aria-checked")).toBe("true");
    await clicar($("[data-salvar-lancamento]"));
    expect(gravacoes()).toEqual([]);
    expect(txt(document.body)).toContain("Informe o valor");
    await digitar($("[data-campo='valor']"), "50,00");
    await digitar($("[data-campo='observacao']"), "Adiantamento");
    await clicar($("[data-salvar-lancamento]"));
    expect(gravacoes()[0].corpo).toMatchObject({ tipo: "DESCONTO", porHoras: false, valor: 50, horas: null, valorHora: null, observacao: "Adiantamento" });
    expect(txt(document.body)).toContain("A data não pode passar do fim do mês da folha");
    expect(await toasts()).toEqual([]);
  });
});

describe("Lançamentos do mês — a lista, editar e excluir", () => {
  it("quem lançou e quando; quem alterou; o excluído fica riscado, fora do saldo e sem ações", async () => {
    respostas[GET] = { status: 200, corpo: ESTADO([
      L({ alteradoPorNome: "Bruno Lima", alteradoEm: "2026-12-11T12:30:00.000Z" }),
      L({ id: "l2", tipo: "DESCONTO", valor: 999, excluidoPorNome: "Bruno Lima", excluidoEm: "2026-12-11T13:00:00.000Z" }),
    ]) };
    await componente();
    expect(txt($("[data-lancamento='l1'] [data-autoria]"))).toBe("Lançado por Ana Souza em 10/12/2026, 15:00 · alterado por Bruno Lima em 11/12/2026, 09:30");
    expect(txt($("[data-lancamento='l2'] [data-autoria]"))).toContain("excluído por Bruno Lima em 11/12/2026, 10:00");
    expect($("[data-lancamento='l2']")!.hasAttribute("data-excluido")).toBe(true);
    expect($("[data-excluir-lancamento='l2']")).toBeNull();
    expect($("[data-editar-lancamento='l2']")).toBeNull();
    expect(txt($("[data-saldo-lancamentos]"))).toBe("1 lançamento · + R$ 300,00");
  });

  it("editar: o formulário vem com o lançamento e faz PUT; excluir pergunta e faz POST …/excluir (nunca DELETE)", async () => {
    respostas[GET] = { status: 200, corpo: ESTADO([L()]) };
    await componente();
    await clicar($("[data-editar-lancamento='l1']"));
    expect($<HTMLSelectElement>("[data-campo='tipo']")!.value).toBe("BONUS");
    expect($<HTMLInputElement>("[data-campo='valor']")!.value).toBe("300");
    await digitar($("[data-campo='valor']"), "450");
    await clicar([...document.querySelectorAll("[data-salvar-lancamento]")].at(-1));
    expect(gravacoes()).toEqual([{ url: "/api/folha/lancamentos/l1", metodo: "PUT", corpo: {
      tipo: "BONUS", data: "2026-12-08", porHoras: false, valor: 450, horas: null, valorHora: null, observacao: "Meta",
    } }]);
    expect((await toasts()).at(-1)).toEqual(["Lançamento alterado.", "sucesso"]);

    chamadas.length = 0;
    await clicar($("[data-excluir-lancamento='l1']"));
    const { confirmar } = await import("@/components/ui/avisos");
    expect(vi.mocked(confirmar)).toHaveBeenCalled();
    expect(gravacoes()).toEqual([{ url: "/api/folha/lancamentos/l1/excluir", metodo: "POST", corpo: null }]);
    expect((await toasts()).at(-1)).toEqual(["Lançamento excluído da folha do mês.", "sucesso"]);
  });

  it("mês fechado: sem formulário e sem ações, com o motivo", async () => {
    respostas[GET] = { status: 200, corpo: ESTADO([L()], { aberta: false, fechada: true, motivo: "A folha de dezembro de 2026 já foi fechada: os lançamentos dela não mudam." }) };
    await componente();
    expect($("[data-form-lancamento]")).toBeNull();
    expect(txt($("[data-folha-fechada]"))).toContain("já foi fechada");
    expect($$("[data-editar-lancamento], [data-excluir-lancamento]")).toHaveLength(0);
  });
});

describe("o atalho da linha do Custo de pessoal", () => {
  it("mostra o saldo do mês (ou \"Lançar\"), abre a gaveta com o componente e, ao fechar depois de lançar, a lista refaz", async () => {
    respostas[GET] = { status: 200, corpo: ESTADO() };
    respostas["POST /api/folha/lancamentos"] = { status: 201, corpo: { id: "l9" } };
    const { BotaoLancamentos } = await import("@/components/folha/botao-lancamentos");
    await montar(createElement("div", null,
      createElement(BotaoLancamentos, { key: "a", colaboradorId: "t1", nome: "Carlos Dias", valorHoraExtra: 21.83, quantidade: 0, saldo: 0 }),
      createElement(BotaoLancamentos, { key: "b", colaboradorId: "t2", nome: "Dora", valorHoraExtra: 0, quantidade: 2, saldo: -50 })));
    expect(txt($("[data-abrir-lancamentos='t1']"))).toBe("Lançar");
    expect(txt($("[data-abrir-lancamentos='t2']"))).toBe("− R$ 50,00");
    expect($("[data-abrir-lancamentos='t2']")!.getAttribute("aria-label")).toBe("Lançamentos do mês de Dora (2 lançamentos)");

    await clicar($("[data-abrir-lancamentos='t1']"));
    expect($("[data-lancamentos-do-mes='t1']")).toBeTruthy();
    await digitar($("[data-campo='horas']"), "2");
    await clicar($("[data-salvar-lancamento]"));
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicar(document.querySelector('[role="dialog"] button[aria-label="Fechar"]'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});
