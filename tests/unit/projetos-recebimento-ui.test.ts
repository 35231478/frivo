// @vitest-environment happy-dom
/**
 * Projetos / obras (O-4, PR A) — a aba Financeiro com o plano de recebimento, num DOM de verdade (o servidor é um
 * substituto; as regras e o banco estão em projetos-recebimento-regras e projetos-recebimento-pg):
 *  - o plano escolhe as linhas; Tudo na entrega já traz o valor fechado no fim previsto; o aviso do total;
 *  - gerar a entrada e as parcelas (centavo na última); o que vai ao servidor;
 *  - a linha com conta travada não muda nem sai, e a conta aparece com o número e a situação;
 *  - faturamento separado: a divisão e a prévia na obra; erro no campo;
 *  - quem não tem Projetos › Medições só lê.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const BASE = "/api/projetos/p1/plano-recebimento";
const PLANO = (extra: Record<string, unknown> = {}) => ({
  plano: null, faturamento: "SERVICO", divisaoTipo: null, divisaoMateriais: null, recebimentoObs: null, formaRecebimentoAntiga: null, valorFechado: 486500,
  linhas: [], total: 0, aviso: null, pelasMedicoes: null, ...extra,
});
const CONTA = (id: string, numero: string, status: string, valor: number, documento: string | null = null, travada: string | null = null) => ({ id, numero, status, valor, valorRecebido: 0, vencimento: "2026-12-05", documento, travada });

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
  pedidos = []; respostas = { [`GET ${BASE}`]: { status: 200, corpo: PLANO() } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();
const partes = (el: Element | null) => [...(el?.querySelectorAll("li > *") ?? [])].map(texto).join(" ");
const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
const campo = <T extends Element = HTMLInputElement>(k: number, c: string) => (c === "vencimento"
  ? $<T>(`[data-campo-linha-vencimento="${k}"] [data-input-data]`) : $<T>(`[data-linha="${k}"] [data-campo-linha="${c}"]`));

async function montar(permissoes: Permissoes = permissoesTotais(), projeto: Record<string, unknown> = {}) {
  const { ProjetoFinanceiro } = await import("@/components/projetos/projeto-financeiro");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const p = { id: "p1", valorFechado: 486500, dataInicio: "2026-12-01", dataFim: "2027-03-30", ...projeto };
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoFinanceiro, { projeto: p as any, podeEditar: true }), createElement(Avisos)) })); });
  await esperar();
}

describe("o plano de recebimento", () => {
  it("Tudo na entrega traz o valor fechado no fim previsto; Por medição não tem linhas e mostra o que vem das medições", async () => {
    await montar();
    expect(($("[data-salvar-plano]") as HTMLButtonElement).disabled).toBe(true);
    await escolher($("[data-campo-plano]"), "ENTREGA");
    expect([campo(0, "vencimento")!.value, campo(0, "valor")!.value]).toEqual(["30/03/2027", "486.500,00"]);
    expect($("[data-nova-linha]")).toBeNull();
    expect($("[data-aviso-plano]")).toBeNull();
    await escolher($("[data-campo-plano]"), "MEDICAO");
    expect($("[data-linhas-plano]")).toBeNull();
    expect(texto($("[data-pelas-medicoes]"))).toBe("Pelas medições: R$ 486.500,00");
  });

  it("com aditivo aprovado e a entrada do orçamento: as linhas vêm prontas e a conta é contra o valor vigente", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ aditivos: { valor: 8000, vigente: 494500 }, doOrcamento: [{ vencimento: "2026-12-10", valor: 145950 }, { vencimento: "2027-01-10", valor: 340550 }] }) };
    await montar();
    await escolher($("[data-campo-plano]"), "MISTO");
    expect($$("[data-linha]").map((_, k) => campo(k, "valor")!.value)).toEqual(["145.950,00"]);
    expect(texto($("[data-pelas-medicoes]"))).toBe("Pelas medições: R$ 348.550,00");
    await escolher($("[data-campo-plano]"), "MEDICAO");
    await escolher($("[data-campo-plano]"), "ENTRADA_PARCELAS");
    expect($$("[data-linha]").map((_, k) => campo(k, "valor")!.value)).toEqual(["145.950,00", "340.550,00"]);
    expect(texto($("[data-aviso-plano]"))).toBe("O plano soma R$ 486.500,00: R$ 8.000,00 abaixo do valor vigente (contrato + aditivos).");
  });

  it("com aditivo aprovado, o plano usa o valor vigente: o bloco, Pelas medições, Tudo na entrega, Gerar parcelas e o aviso", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ aditivos: { valor: 8000, vigente: 494500 } }) };
    await montar();
    expect([texto($("[data-valor-fechado]")), texto($("[data-valor-original]"))]).toEqual(["R$ 494.500,00", "Original: R$ 486.500,00"]);
    await escolher($("[data-campo-plano]"), "MEDICAO");
    expect(texto($("[data-pelas-medicoes]"))).toBe("Pelas medições: R$ 494.500,00");
    await escolher($("[data-campo-plano]"), "ENTRADA_PARCELAS");
    await clicar($("[data-gerar-parcelas]"));
    expect($<HTMLInputElement>("[data-gerar-total]")!.value).toBe("494.500,00");
    await escolher($("[data-campo-plano]"), "ENTREGA");
    expect(campo(0, "valor")!.value).toBe("494.500,00");
    await digitar(campo(0, "valor"), "486.500,00");
    expect(texto($("[data-aviso-plano]"))).toBe("O plano soma R$ 486.500,00: R$ 8.000,00 abaixo do valor vigente (contrato + aditivos).");
  });

  it("gerar a entrada e as parcelas (o centavo na última); o aviso do total; o que vai ao servidor", async () => {
    respostas[`PUT ${BASE}`] = { status: 200, corpo: PLANO({ plano: "ENTRADA_PARCELAS" }) };
    await montar();
    await escolher($("[data-campo-plano]"), "ENTRADA_PARCELAS");
    await clicar($("[data-gerar-parcelas]"));
    await digitar($("[data-gerar-total]"), "100.000,00");
    await digitar($("[data-gerar-entrada]"), "30");
    await digitar($('[data-gerar-dialogo] [aria-label="Vencimento da entrada"]'), "05/12/2026");
    await digitar($("[data-gerar-parcelas-n]"), "3");
    await digitar($('[data-gerar-dialogo] [aria-label="Primeira parcela"]'), "31/01/2027");
    await clicar($("[data-confirmar-gerar-parcelas]"));
    expect($$("[data-linha]").map((_, k) => [campo<HTMLSelectElement>(k, "tipo")!.value, campo(k, "vencimento")!.value, campo(k, "valor")!.value])).toEqual([
      ["ENTRADA", "05/12/2026", "30.000,00"], ["PARCELA", "31/01/2027", "23.333,33"], ["PARCELA", "28/02/2027", "23.333,33"], ["PARCELA", "31/03/2027", "23.333,34"],
    ]);
    expect(texto($("[data-total-plano]"))).toBe("R$ 100.000,00");
    expect(texto($("[data-aviso-plano]"))).toBe("O plano soma R$ 100.000,00: R$ 386.500,00 abaixo do valor fechado.");
    await clicar($("[data-salvar-plano]"));
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo).toEqual({
      plano: "ENTRADA_PARCELAS", faturamento: "SERVICO", divisaoTipo: null, divisaoMateriais: null, recebimentoObs: null,
      linhas: [
        { id: null, tipo: "ENTRADA", vencimento: "2026-12-05", valor: "30.000,00" }, { id: null, tipo: "PARCELA", vencimento: "2027-01-31", valor: "23.333,33" },
        { id: null, tipo: "PARCELA", vencimento: "2027-02-28", valor: "23.333,33" }, { id: null, tipo: "PARCELA", vencimento: "2027-03-31", valor: "23.333,34" },
      ],
    });
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("a linha com conta travada não muda nem sai; a conta aparece com número e situação; erro no campo; erro do servidor no campo", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ plano: "ENTRADA_PARCELAS", total: 486500, linhas: [
      { id: "l1", tipo: "ENTRADA", vencimento: "2026-12-05", valor: 145950, contas: [CONTA("cr1", "CR-1", "RECEBIDO", 145950, null, "Conta recebida não pode ser cancelada.")], travada: "Conta recebida não pode ser cancelada." },
      { id: "l2", tipo: "PARCELA", vencimento: "2027-01-10", valor: 340550, contas: [CONTA("cr2", "CR-2", "PREVISTO", 340550)], travada: null },
    ] }) };
    await montar();
    expect(campo(0, "valor")!.disabled).toBe(true);
    expect(($('[data-linha="0"] [data-excluir-linha]') as HTMLButtonElement).disabled).toBe(true);
    expect($('[data-linha="0"]')!.getAttribute("title")).toBe("Conta recebida não pode ser cancelada.");
    expect(partes($('[data-linha="0"] [data-contas-linha]'))).toBe("CR-1 Recebido");
    expect($('[data-linha="0"] a')!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1");
    expect(($("[data-gerar-parcelas]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(campo(1, "valor"), "0");
    await clicar($("[data-salvar-plano]"));
    expect(campo(1, "valor")!.getAttribute("aria-invalid")).toBe("true");
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
    respostas[`PUT ${BASE}`] = { status: 409, corpo: { erro: "Esta linha não pode mudar.", campos: { "linhas.1.vencimento": "Esta linha não pode mudar." } } };
    await digitar(campo(1, "valor"), "340.550,00");
    await clicar($("[data-salvar-plano]"));
    expect($('[data-campo-linha-vencimento="1"]')!.getAttribute("aria-invalid")).toBe("true");
  });

  it("faturamento separado: a divisão em % ou valor, a prévia na obra e o erro no campo; as contas da linha por documento", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: 62, total: 145950, pelasMedicoes: 340550, linhas: [
      { id: "l1", tipo: "ENTRADA", vencimento: "2026-12-05", valor: 145950, contas: [CONTA("a", "CR-1", "PREVISTO", 90489, "MATERIAIS"), CONTA("b", "CR-2", "PREVISTO", 55461, "SERVICO")], travada: null },
    ] }) };
    await montar();
    expect(texto($("[data-pelas-medicoes]"))).toBe("Pelas medições: R$ 340.550,00");
    expect($$('[data-linha="0"] [data-contas-linha] li').map((li) => [...li.children].map(texto).join(" "))).toEqual(["CR-1 Previsto Materiais e equipamentos R$ 90.489,00", "CR-2 Previsto Serviços R$ 55.461,00"]);
    expect(texto($("[data-previa-divisao]"))).toBe("Na obra: Materiais e equipamentos R$ 301.630,00 · Serviços R$ 184.870,00");
    await escolher($("[data-divisao-tipo]"), "VALOR");
    await digitar($("[data-divisao-materiais]"), "97.300,00");
    expect(texto($("[data-previa-divisao]"))).toBe("Na obra: Materiais e equipamentos R$ 97.300,00 · Serviços R$ 389.200,00");
    await escolher($("[data-divisao-tipo]"), "PERCENTUAL");
    await digitar($("[data-divisao-materiais]"), "100");
    await clicar($("[data-salvar-plano]"));
    expect($("[data-divisao-materiais]")!.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-bloco-recebimento]"))).toContain("O percentual precisa ficar abaixo de 100%.");
  });

  it("a entrada do orçamento aprovado vem pronta: só ela no Misto; com as parcelas do saldo no plano com parcelas; nada por cima do que já existe", async () => {
    const doOrcamento = [{ vencimento: "2026-12-10", valor: 145950 }, { vencimento: "2027-01-10", valor: 340550 }];
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ doOrcamento }) };
    await montar();
    const linhas = () => $$("[data-linha]").map((_, k) => [campo(k, "vencimento")!.value, campo(k, "valor")!.value]);
    await escolher($("[data-campo-plano]"), "MISTO");
    expect(linhas()).toEqual([["10/12/2026", "145.950,00"]]);
    await escolher($("[data-campo-plano]"), "MEDICAO");
    expect($$("[data-linha]")).toHaveLength(0);
    await escolher($("[data-campo-plano]"), "ENTRADA_PARCELAS");
    expect(linhas()).toEqual([["10/12/2026", "145.950,00"], ["10/01/2027", "340.550,00"]]);
    await digitar(campo(0, "valor"), "100.000,00");
    await escolher($("[data-campo-plano]"), "MISTO");
    expect(linhas()).toEqual([["10/12/2026", "100.000,00"]]);
  });

  it("sem Projetos › Medições: só lê (sem salvar, sem mexer nas linhas)", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANO({ plano: "ENTREGA", total: 486500, linhas: [{ id: "l1", tipo: "ENTREGA", vencimento: "2027-03-30", valor: 486500, contas: [CONTA("a", "CR-9", "PREVISTO", 486500)], travada: null }] }) };
    await montar(montarPermissoes({ projetos: ["visualizar", "editar"] }));
    expect($("[data-salvar-plano]")).toBeNull();
    expect($("[data-excluir-linha]")).toBeNull();
    expect(($("[data-campo-plano]") as HTMLSelectElement).disabled).toBe(true);
    expect(campo(0, "valor")!.disabled).toBe(true);
    expect(partes($("[data-contas-linha]"))).toBe("CR-9 Previsto");
  });
});
