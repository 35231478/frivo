// @vitest-environment happy-dom
/**
 * TabelaPro cabe na tela (anotação do Edione, 17/12: a lista de OS em 1366 rolava na horizontal, com o Status cortado
 * e o Cliente fora da vista). Pela largura medida da área da tabela:
 *  - não cabe: primeiro as colunas de texto encolhem até o piso (22/12, zoom de 110 e 125%); se nem assim couber, as
 *    colunas com `saiSemEspaco` saem na ordem, só as necessárias, e ficam desmarcadas no menu "Colunas";
 *  - cabe: nenhuma sai;
 *  - quem liga a coluna no menu passa a vê-la (a escolha da pessoa manda, mesmo sem caber).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let caixa: HTMLDivElement;
let larguraArea = 0;
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
  // A área que rola (overflow-x-auto) mede `larguraArea`; o resto, 0 (o happy-dom não faz layout)
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement) { return this.classList?.contains("overflow-x-auto") ? larguraArea : 0; },
  });
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
});
afterEach(() => {
  act(() => raiz?.unmount()); raiz = null; caixa.parentNode?.removeChild(caixa); vi.unstubAllGlobals(); document.body.innerHTML = "";
  if (original) Object.defineProperty(HTMLElement.prototype, "clientWidth", original);
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) { raiz = createRoot(caixa); await act(async () => { raiz!.render(el); }); await esperar(); }
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const cabecalhos = () => [...document.querySelectorAll("th[data-coluna]")].map((th) => th.getAttribute("data-coluna"));

// 40 + 160 (elástica) + 200 + 200 + 100 = 700; encolhidas Responsável e Local até o piso (110 cada): 520
const COLUNAS = [
  { id: "sel", titulo: "Sel", fixa: true, largura: 40 },
  { id: "cliente", titulo: "Cliente", obrigatoria: true },
  { id: "responsavel", titulo: "Responsável", largura: 200, saiSemEspaco: 1 },
  { id: "local", titulo: "Local", largura: 200, saiSemEspaco: 2 },
  { id: "status", titulo: "Status", largura: 100 },
];

async function tabela() {
  const { TabelaPro } = await import("@/components/listagem/tabela-pro");
  await montar(createElement(TabelaPro, {
    tela: "teste-caber",
    colunas: COLUNAS,
    linhas: [{ id: "a", celulas: { sel: null, cliente: "Escola", responsavel: "Ana", local: "Bloco A", status: "Agendada" } }],
  } as any));
}

describe("TabelaPro: as colunas que não cabem saem (saiSemEspaco)", () => {
  it("falta 100 px: as de texto encolhem e nenhuma sai; a soma das colunas cabe", async () => {
    larguraArea = 600;
    await tabela();
    expect(cabecalhos()).toEqual(["sel", "cliente", "responsavel", "local", "status"]);
    const larg = (id: string) => parseInt(($(`col[data-col="${id}"]`) as HTMLElement).style.width || "160", 10);
    expect(larg("responsavel")).toBeLessThan(200);
    expect(larg("local")).toBeLessThan(200);
    expect(larg("status")).toBeGreaterThanOrEqual(96); // texto também, mas nunca abaixo do piso
    expect(larg("sel")).toBe(40); // a fixa não encolhe
    expect(["sel", "cliente", "responsavel", "local", "status"].reduce((t, id) => t + larg(id), 0)).toBeLessThanOrEqual(600);
  });

  it("nem encolhidas cabem: só a primeira da fila sai, e fica desmarcada no menu", async () => {
    larguraArea = 450;
    await tabela();
    expect(cabecalhos()).toEqual(["sel", "cliente", "local", "status"]);
    await clicar($("[data-colunas-menu]"));
    const item = [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((b) => /Responsável/.test(b.textContent ?? ""));
    expect(item?.getAttribute("aria-checked")).toBe("false");
  });

  it("falta mais: saem na ordem até caber; a que cabe fica", async () => {
    larguraArea = 350;
    await tabela();
    expect(cabecalhos()).toEqual(["sel", "cliente", "status"]);
  });

  it("cabe: nenhuma sai", async () => {
    larguraArea = 1366;
    await tabela();
    expect(cabecalhos()).toEqual(["sel", "cliente", "responsavel", "local", "status"]);
  });

  it("lista sem ordem declarada: o corte é automático, texto da direita para a esquerda, valor por último", async () => {
    const { TabelaPro } = await import("@/components/listagem/tabela-pro");
    // 40 + 160 + 200 + 200 + 140 (valor) = 740; o piso de Obra e Conta é 110, o do Saldo 112
    larguraArea = 430;
    await montar(createElement(TabelaPro, {
      tela: "teste-corte-automatico",
      colunas: [
        { id: "sel", titulo: "Sel", fixa: true, largura: 40 },
        { id: "nome", titulo: "Nome" },
        { id: "obra", titulo: "Obra", largura: 200 },
        { id: "conta", titulo: "Conta", largura: 200 },
        { id: "saldo", titulo: "Saldo", largura: 140, alinhar: "direita" },
      ],
      linhas: [{ id: "a", celulas: { sel: null, nome: "Escola", obra: "Bloco A", conta: "Inter", saldo: "10,00" } }],
    } as any));
    // Sai a Conta (texto mais à direita); a Obra, o Saldo e o Nome (a 1ª coluna) ficam
    expect(cabecalhos()).toEqual(["sel", "nome", "obra", "saldo"]);
  });

  it("a pessoa liga a coluna no menu: ela aparece, mesmo sem caber", async () => {
    larguraArea = 450;
    await tabela();
    await clicar($("[data-colunas-menu]"));
    const item = [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((b) => /Responsável/.test(b.textContent ?? ""));
    await clicar(item);
    expect(cabecalhos()).toContain("responsavel");
  });
});
