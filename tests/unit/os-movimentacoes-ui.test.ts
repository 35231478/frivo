// @vitest-environment happy-dom
/**
 * OS igual ao Field: a aba Movimentações.
 *  - regra pura (lib/os/movimentacoes): o que cada linha do razão quer dizer para a OS, o filtro Depósito/Inventário,
 *    a busca sem acento e o filtro que abre;
 *  - num DOM de verdade (happy-dom), API simulada: "Filtrar por" com o número de cada filtro, a busca, o vazio com o 0
 *    (o texto muda com o filtro e com a busca), o erro com "Tentar de novo" e os botões do Frivo no alto (cada um chama
 *    a sua ação; sem a permissão, não aparece).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  acaoDoMovimento, contarPorFiltro, filtrarMovimentacoes, filtroInicial, rotuloDoVeiculo, type LinhaMovimentacao,
} from "@/lib/os/movimentacoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const linha = (x: Partial<LinhaMovimentacao>): LinhaMovimentacao => ({
  id: "m", onde: "deposito", data: "2026-12-10T13:00:00.000Z", produto: "Produto", codigo: null, unidade: "un", quantidade: -1,
  acao: "Usado na OS", local: "Estoque da empresa", usuario: null, observacao: null, ...x,
});
const LINHAS: LinhaMovimentacao[] = [
  linha({ id: "m1", produto: "Válvula de serviço 1/4", codigo: 120, quantidade: -2, acao: "Separado para a OS", usuario: "Marina" }),
  linha({ id: "m2", produto: "Fita isolante", quantidade: 1, acao: "Devolvido ao estoque" }),
  linha({ id: "t1", onde: "inventario", produto: "Gás R-410A", unidade: "kg", quantidade: 3, acao: "Carregado no veículo", local: "ABC1D23 · Fiorino" }),
];

describe("regra da aba Movimentações", () => {
  it("cada linha do razão diz o que aconteceu com a OS, pelo tipo e pelo sinal", () => {
    expect(acaoDoMovimento("RESERVA", -2)).toBe("Separado para a OS");
    expect(acaoDoMovimento("RESERVA", 2)).toBe("Separação desfeita");
    expect(acaoDoMovimento("SAIDA", -1)).toBe("Usado na OS");
    expect(acaoDoMovimento("SAIDA", 1)).toBe("Uso desfeito");
    expect(acaoDoMovimento("DEVOLUCAO", 1)).toBe("Devolvido ao estoque");
    expect(acaoDoMovimento("DEVOLUCAO", -1)).toBe("Devolução desfeita");
    expect(rotuloDoVeiculo({ placa: "ABC1D23", modelo: "Fiorino" })).toBe("ABC1D23 · Fiorino");
    expect(rotuloDoVeiculo(null)).toBe("Veículo");
  });
  it("filtra por Depósito ou Inventário, busca sem acento (produto, código, quem) e abre no Depósito como o Field", () => {
    expect(filtrarMovimentacoes(LINHAS, "deposito", "").map((l) => l.id)).toEqual(["m1", "m2"]);
    expect(filtrarMovimentacoes(LINHAS, "inventario", "").map((l) => l.id)).toEqual(["t1"]);
    expect(filtrarMovimentacoes(LINHAS, "deposito", "valvula").map((l) => l.id)).toEqual(["m1"]);
    expect(filtrarMovimentacoes(LINHAS, "deposito", "120").map((l) => l.id)).toEqual(["m1"]);
    expect(filtrarMovimentacoes(LINHAS, "deposito", "marina").map((l) => l.id)).toEqual(["m1"]);
    expect(filtrarMovimentacoes(LINHAS, "deposito", "gás")).toEqual([]);
    expect(contarPorFiltro(LINHAS)).toEqual({ deposito: 2, inventario: 1 });
    expect(filtroInicial(LINHAS)).toBe("deposito");
    expect(filtroInicial([])).toBe("deposito");
    // só o veículo tem algo: abre no Inventário (não mostra o vazio com coisa ao lado)
    expect(filtroInicial(LINHAS.filter((l) => l.onde === "inventario"))).toBe("inventario");
  });
});

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let resposta: { status: number; corpo: unknown };

beforeAll(async () => { await import("@/components/os/ficha/movimentacoes-aba"); }, 120_000);
beforeEach(() => {
  resposta = { status: 200, corpo: { movimentacoes: LINHAS } };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); root = null; caixa = null;
  vi.unstubAllGlobals(); document.body.innerHTML = "";
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(props: { conferir?: (() => void) | null; solicitarCompra?: (() => void) | null } = {}) {
  const { MovimentacoesAba } = await import("@/components/os/ficha/movimentacoes-aba");
  const conferir = props.conferir === undefined ? vi.fn() : props.conferir;
  const solicitarCompra = props.solicitarCompra === undefined ? vi.fn() : props.solicitarCompra;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(MovimentacoesAba, { osId: "os1", conferir, solicitarCompra })); });
  await esperar();
  return { conferir, solicitarCompra };
}

describe("aba Movimentações (igual ao Field)", () => {
  it("Filtrar por com o número de cada filtro, a lista do Depósito, a troca para Inventário e a busca", async () => {
    await montar();
    expect((fetch as any).mock.calls[0][0]).toBe("/api/ordens/os1/movimentacoes");
    expect($$("[data-filtro-movimentacoes] option").map((o) => o.textContent)).toEqual(["Depósito (2)", "Inventário (1)"]);
    expect($$("[data-movimentacao]").length).toBe(2);
    expect(txt($("[data-lista-movimentacoes] li"))).toContain("120 · Válvula de serviço 1/4");
    expect(txt($("[data-lista-movimentacoes] li"))).toContain("Separado para a OS · Estoque da empresa · Marina");
    expect($$("[data-quantidade-movimentacao]").map(txt)).toEqual(["−2 un", "+1 un"]);
    await escolher($("[data-filtro-movimentacoes]"), "inventario");
    expect($$("[data-movimentacao]").map((l) => l.getAttribute("data-movimentacao"))).toEqual(["inventario"]);
    expect(txt($("[data-lista-movimentacoes]"))).toContain("Carregado no veículo · ABC1D23 · Fiorino");
    await escolher($("[data-filtro-movimentacoes]"), "deposito");
    await digitar($("[data-busca-movimentacoes]"), "fita");
    expect($$("[data-movimentacao]").length).toBe(1);
    await digitar($("[data-busca-movimentacoes]"), "compressor");
    expect(txt($("[data-movimentacoes-vazio]"))).toContain("Nenhum resultado para “compressor”.Limpar filtros");
  });

  it("sem nenhuma: o vazio do Field com o 0, e o texto do filtro", async () => {
    resposta = { status: 200, corpo: { movimentacoes: [] } };
    await montar();
    expect(txt($("[data-movimentacoes-vazio]"))).toBe("0Nenhuma movimentação registrada.O que sair ou voltar ao estoque por esta OS aparece aqui."); // título e uma frase, como no Field (linha 52)
    await escolher($("[data-filtro-movimentacoes]"), "inventario");
    expect(txt($("[data-movimentacoes-vazio]"))).toBe("0Nenhuma movimentação registrada.O que sair ou voltar ao estoque por esta OS aparece aqui.");
  });

  it("os botões do Frivo no alto chamam a sua ação; sem a permissão, não aparecem", async () => {
    const { conferir, solicitarCompra } = await montar();
    await clicar($("[data-conferir-materiais-aba]"));
    expect(conferir).toHaveBeenCalledTimes(1);
    await clicar($("[data-solicitar-compra-aba]"));
    expect(solicitarCompra).toHaveBeenCalledTimes(1);
    act(() => root!.unmount()); caixa!.remove();
    await montar({ conferir: null, solicitarCompra: null });
    expect($("[data-conferir-materiais-aba]")).toBeNull();
    expect($("[data-solicitar-compra-aba]")).toBeNull();
  });

  it("erro ao carregar: diz e oferece Tentar de novo (não finge que está vazio)", async () => {
    resposta = { status: 500, corpo: { erro: "x" } };
    await montar();
    expect(txt($("[data-erro-movimentacoes]"))).toContain("Não foi possível carregar as movimentações.");
    expect($("[data-movimentacoes-vazio]")).toBeNull();
    resposta = { status: 200, corpo: { movimentacoes: LINHAS } };
    await clicar($("[data-erro-movimentacoes] button"));
    expect($$("[data-movimentacao]").length).toBe(2);
  });
});
