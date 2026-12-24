// @vitest-environment happy-dom
/**
 * Análise de inadimplentes num DOM de verdade: o resumo, as faixas (filtram e, clicadas de novo, soltam), a busca, o
 * Limpar filtro, abrir o cliente e o Expandir tudo, os links (as vencidas do cliente, a conta, Voltar) e o Exportar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { analisarInadimplentes, type ContaInadimplencia } from "@/lib/financeiro/inadimplentes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/relatorios/inadimplentes", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const digitar = async (el: Element | null, valor: string) => {
  await act(async () => {
    const i = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, valor);
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const conta = (id: string, dados: Partial<ContaInadimplencia>): ContaInadimplencia => ({
  id, numero: id.toUpperCase(), descricao: `Serviço ${id}`, status: "A_RECEBER", valor: 1000, valorRecebido: 0,
  dataVencimento: d("2026-12-01"), clienteId: "a", clienteNome: "Alfa Hospital", ...dados,
});
const ANALISE = analisarInadimplentes([
  conta("cr-1", {}),
  conta("cr-2", { valor: 500, dataVencimento: d("2026-10-01") }),
  conta("cr-3", { clienteId: "b", clienteNome: "Beta Shopping", valor: 2000, dataVencimento: d("2026-08-01") }),
], AGORA);

async function montar(extra: Record<string, unknown> = {}) {
  const { InadimplentesView } = await import("@/components/financeiro/inadimplentes-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(InadimplentesView, { analise: ANALISE, hoje: "2026-12-11", faixaInicial: null, buscaInicial: "", ...extra } as any));
  });
}
const clientes = () => $$("[data-cliente-inadimplente]").map((tr) => tr.getAttribute("data-cliente-inadimplente"));
const brl = (s: string) => s.replace(/ /g, " ");

async function escolher(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
}

describe("Análise de inadimplentes: a tela", () => {
  it("título, a data da posição, o resumo, as faixas e os clientes (quem mais deve primeiro) com o total", async () => {
    await montar();
    expect(txt($("h1"))).toBe("Inadimplentes");
    expect(txt($("[data-posicao]"))).toContain("11/12/2026");
    expect(brl(txt($("[data-numero=total]")))).toContain("R$ 3.500,00");
    // Como no Conta Azul: a chamada, o total à direita e a etiqueta de cada aba; as faixas são um filtro, não cartões
    expect(txt($("[data-resumo-inadimplentes] h2"))).toBe("Recuperar lançamentos atrasados");
    expect(txt($("[data-resumo-atraso]"))).toContain("2 clientes · 3 contas vencidas");
    expect(txt($("[data-aba=atrasadas] [data-numero-aba]"))).toBe("3");
    expect($("[data-linha-abas] [data-busca-inadimplentes]")).not.toBeNull();
    expect(brl(txt($("[data-filtro-atraso] option[value=mais90]")))).toContain("R$ 2.000,00 (1 conta)");
    expect(clientes()).toEqual(["b", "a"]);
    const beta = $("[data-cliente-inadimplente=b]")!;
    expect(brl(txt(beta))).toContain("R$ 2.000,00");
    expect(txt(beta)).toContain("132 dias");
    expect(txt(beta)).toMatch(/57,1%/);
    expect(brl(txt($("[data-total-inadimplentes]")))).toContain("R$ 3.500,00");
    // Item do menu Financeiro (23/12): sem a seta de volta aos Relatórios
    expect($("[data-voltar-relatorios]")).toBeNull();
    expect($("[data-cliente-inadimplente=a] [data-vencidas-cliente]")!.getAttribute("href")).toBe("/financeiro/contas-receber?clienteId=a&card=VENCIDO&periodo=todos");
  });

  it("os clientes já vêm abertos, a conta mais antiga primeiro, e cada uma abre a conta; fechar um, Recolher e Expandir tudo", async () => {
    await montar();
    expect($$("[data-parcela-vencida]").map((e) => e.getAttribute("data-parcela-vencida"))).toEqual(["cr-3", "cr-2", "cr-1"]);
    expect(txt($("[data-expandir-todos]"))).toBe("Recolher tudo");
    await clicar($("[data-cliente-inadimplente=b] [data-abrir-cliente]"));
    expect(txt($("[data-expandir-todos]"))).toBe("Expandir tudo");
    expect($$("[data-parcela-vencida]").map((e) => e.getAttribute("data-parcela-vencida"))).toEqual(["cr-2", "cr-1"]);
    expect($("[data-parcela-vencida=cr-2] [data-abrir-conta]")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr-2");
    expect(txt($("[data-parcela-vencida=cr-2]"))).toContain("01/10/2026");
    await clicar($("[data-expandir-todos]"));
    expect($$("[data-parcela-vencida]")).toHaveLength(3);
    expect(txt($("[data-expandir-todos]"))).toBe("Recolher tudo");
    await clicar($("[data-expandir-todos]"));
    expect($$("[data-parcela-vencida]")).toHaveLength(0);
  });

  it("a faixa filtra e guarda no endereço; Qualquer atraso solta", async () => {
    await montar();
    await escolher($("[data-filtro-atraso]"), "ate30");
    expect(clientes()).toEqual(["a"]);
    expect(brl(txt($("[data-total-inadimplentes]")))).toContain("Total do filtro");
    expect(brl(txt($("[data-total-inadimplentes]")))).toContain("R$ 1.000,00");
    expect(window.location.search).toBe("?faixa=ate30");
    await escolher($("[data-filtro-atraso]"), "");
    expect(clientes()).toEqual(["b", "a"]);
    expect(window.location.search).toBe("");
  });

  it("a busca e o Limpar filtro; sem resultado, o aviso", async () => {
    await montar();
    await digitar($("[data-busca-inadimplentes]"), "beta");
    expect(clientes()).toEqual(["b"]);
    await digitar($("[data-busca-inadimplentes]"), "ninguém");
    expect(txt($("[data-sem-inadimplentes]"))).toBe("Nenhuma conta vencida com estes filtros.Limpar filtros");
    await clicar($("[data-limpar-filtro]"));
    expect(clientes()).toEqual(["b", "a"]);
    expect(($("[data-busca-inadimplentes]") as HTMLInputElement).value).toBe("");
    expect($("[data-limpar-filtro]")).toBeNull();
  });

  it("abre com a faixa e a busca do endereço", async () => {
    await montar({ faixaInicial: "mais90", buscaInicial: "" });
    expect(clientes()).toEqual(["b"]);
  });

  it("sem vencidas: o aviso e o Exportar apagado", async () => {
    await montar({ analise: analisarInadimplentes([], AGORA) });
    expect(txt($("[data-sem-inadimplentes]"))).toBe("Nenhuma conta a receber vencida.");
    expect(($("[data-exportar-relatorio]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Exportar leva a aba, a faixa e a busca da tela, em PDF, Excel ou CSV", async () => {
    await montar({ faixaInicial: "ate90", buscaInicial: "alfa" });
    await clicar($("[data-exportar-relatorio]"));
    expect($$("[data-exportar]").map((e) => e.getAttribute("href"))).toEqual(["pdf", "xlsx", "csv"].map((f) => `/api/financeiro/relatorios/inadimplentes?aba=atrasadas&formato=${f}&faixa=ate90&busca=alfa`));
  });

  it("período e pílulas: a tela mostra os filtros, o Exportar leva o recorte e, sem conta no período, a mensagem é de filtro", async () => {
    const recorte = {
      periodo: { tipo: "intervalo", mes: null, de: "2026-10-01", ate: "2026-12-31", ref: null, dias: { de: "2026-10-01", ate: "2026-12-31" }, rotulo: "01/10/2026 a 31/12/2026" }, base: "competencia",
      filtros: [{ id: "cliente", titulo: "Cliente", opcoes: [{ valor: "a", rotulo: "Alfa Hospital" }, { valor: "b", rotulo: "Beta Shopping" }], marcados: ["a"] }],
    };
    await montar({ recorte });
    expect($$("[data-base-periodo] option").map(txt)).toEqual(["Vencimento", "Competência"]);
    expect(txt($("[data-pilulas-relatorio]"))).toContain("Cliente");
    await clicar($("[data-exportar-relatorio]"));
    const q = new URL($<HTMLAnchorElement>("[data-exportar='pdf']")!.href, "http://x").searchParams;
    expect(["de", "ate", "base", "f_cliente"].map((k) => q.get(k))).toEqual(["2026-10-01", "2026-12-31", "competencia", "a"]);
    act(() => root.unmount()); caixa.remove();
    await montar({ analise: analisarInadimplentes([], AGORA), recorte });
    expect(txt($("[data-sem-inadimplentes]"))).toContain("Nenhuma conta vencida com estes filtros.");
  });
});
