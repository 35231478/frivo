// @vitest-environment happy-dom
/**
 * Contas a pagar, P8 (proposta, Parte 4), num DOM de verdade:
 *  - topo: Nova despesa, Relatórios ▾, Importar ▾, Exportar e Imprimir, na ordem do Conta Azul;
 *  - Relatórios ▾ abre com o gráfico de despesas por categoria e a "Relação de contas a receber/pagar", que baixa o PDF com a query atual (sem a página);
 *  - Importar ▾ abre com "Por planilha manualmente" (a importação de despesas, com a permissão da Nova despesa) e
 *    "Nota de compra (XML)" (o "Lançar a partir de NF" de antes, só com a permissão de Estoque);
 *  - Imprimir chama window.print; o CSS de impressão esconde os botões, a barra de filtros, a seleção, as caixas de
 *    marcar, as ações da linha, os cartões e a paginação, e mostra o filtro em texto;
 *  - no celular, tudo no "Mais opções".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
const imprimir = vi.fn();

beforeAll(async () => {
  for (const m of [
    () => import("@/components/ui/avisos"),
    () => import("@/components/financeiro/contas-pagar-view"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  nav.qs = ""; imprimir.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
  window.print = imprimir;
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const classes = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);

const base = {
  id: "cp1", numero: "CP-2026-0101", descricao: "Peças do compressor", valorTotal: 1200, valorPago: 0, saldoRestante: 1200,
  dataVencimento: "2026-11-20T00:00:00.000Z", status: "PENDENTE", categoriaId: null, categoria: null, centroCusto: null,
  fornecedor: { id: "fA", nome: "Elétrica Central", documento: "33444555000166", ativo: true, semCadastro: false },
  temBoleto: false, notaCompra: null, pedidoCompra: null,
};
async function tela(o: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = {
    contas: [base, { ...base, id: "cp2", numero: "CP-2026-0102", descricao: "Frete", valorTotal: 500, saldoRestante: 500 }],
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1700, q: 2 }, PAGO: { v: 0, q: 0 }, TOTAL: { v: 1700, q: 2 } },
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    categorias: [], centros: [], fornecedores: [{ id: "fA", nome: "Elétrica Central", ativo: true }],
    contasBancarias: [{ id: "cb1", nome: "Inter PJ", ativo: true }], contasEscolhidas: null,
    total: 2, pagina: 1, porPagina: 25, totalFiltrado: 1700, totalAberto: 1700, podeImportarNf: true,
    ...o, filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "", ...(o.filtros as object | undefined) },
  };
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ContasPagarView, props as any) } as any)); });
  await esperar();
}

describe("topo: Relatórios ▾, Importar ▾, Exportar e Imprimir", () => {
  it("na ordem do Conta Azul, depois do Nova despesa", async () => {
    await tela();
    expect(txt($("[data-topo-botoes] [data-nova-conta]"))).toBe("Nova despesa");
    expect([...$("[data-botoes-topo]")!.children].map((b) => txt(b))).toEqual(["Relatórios", "Importar", "Exportar", "Imprimir"]);
  });

  it("Relatórios ▾ abre com os três do Conta Azul: o gráfico de despesas, a relação (a tela dela, só do pagar, no mês da lista) e a página", async () => {
    nav.qs = "mes=2026-11&contas=cb1%2Cbranco&fornecedor=PED-9&agendado=SIM&ordem=total&dir=desc&pagina=2&por=50";
    await tela();
    await clicar($("[data-relatorios]"));
    const itens = $$("[data-menu-acoes] [data-item]");
    // Na ordem do print do Conta Azul (11/12)
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["grafico-despesas", "Gráfico de despesas por categoria"], ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"],
    ]);
    // O gráfico: a Análise por categorias no mês da lista, pelo previsto, aberta nas despesas (só o período passa)
    expect(itens[0].getAttribute("href")).toBe("/financeiro/fluxo-caixa/categorias?mes=2026-11&lado=previsto#despesas");
    expect(itens[2].getAttribute("href")).toBe("/financeiro/relatorios");
    const link = itens[1] as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.hasAttribute("download")).toBe(false);
    // A tela da relação (não mais o PDF da lista), só do pagar, no mês da lista
    expect(link.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?mes=2026-11&lados=pagar");
    const impedir = (e: Event) => e.preventDefault();
    document.addEventListener("click", impedir, { capture: true });
    await clicar(link);
    document.removeEventListener("click", impedir, { capture: true });
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("Importar ▾: 'Por planilha manualmente' (como no CA, com a permissão da Nova despesa) e a Nota de compra (XML) (com a de Estoque)", async () => {
    await tela();
    await clicar($("[data-importar]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([["importar-ia", "Com ajuda da IA"], ["importar-planilha", "Por planilha manualmente"], ["lancar-nf", "Nota de compra (XML)"], ["importar-comprovantes", "Comprovantes de pagamento (PDF)"]]);
    expect($("[data-menu-acoes] [data-item=importar-ia]")!.getAttribute("href")).toBe("/financeiro/contas-pagar/importar?modo=ia");
    expect($("[data-menu-acoes] [data-item=importar-planilha]")!.getAttribute("href")).toBe("/financeiro/contas-pagar/importar");
    expect($("[data-menu-acoes] [data-item=lancar-nf]")!.getAttribute("href")).toBe("/estoque/notas?de=contas-pagar");
    // Sem a permissão de Estoque: só a planilha
    await tela({ podeImportarNf: false });
    await clicar($("[data-importar]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual(["importar-ia", "importar-planilha", "importar-comprovantes"]);
    // Sem lançar despesa e sem Estoque: o Importar some
    await tela({ podeImportarNf: false }, montarPermissoes({ financeiro: ["visualizar"] }));
    expect($("[data-importar]")).toBeNull();
    expect([...$("[data-botoes-topo]")!.children].map((b) => txt(b))).toEqual(["Relatórios", "Exportar", "Imprimir"]);
  });

  it("Imprimir chama a impressão do navegador", async () => {
    await tela();
    await clicar($("[data-botoes-topo] [data-imprimir]"));
    expect(imprimir).toHaveBeenCalledTimes(1);
  });
});

describe("impressão: a lista como está na tela", () => {
  it("o filtro em texto só no papel, com os nomes (não os ids); a folha deitada; janelas fora", async () => {
    await tela({ filtros: { contas: "cb1,branco", fornecedorId: "fA", status: "VENCIDO", fornecedor: "PED", agendado: "NAO" } });
    const filtro = $("[data-filtro-impressao]")!;
    expect(classes(filtro)).toEqual(expect.arrayContaining(["hidden", "print:block"]));
    expect(txt(filtro)).toBe('Vencimento: Novembro de 2026 · Pesquisa: "PED" · Conta: Inter PJ, (Em branco) · Fornecedor: Elétrica Central · Situação: Vencido · Situação do agendamento: Não agendadas');
    const css = $$("[data-lista-pagar] style").map((s) => s.textContent).join("");
    expect(css).toContain("@media print");
    expect(css).toContain("size: A4 landscape");
    expect(css).toContain("[role=dialog] { display: none !important; }");
  });

  it("esconde os botões do topo, a barra de filtros, a seleção, as caixas de marcar, as ações da linha, os cartões e a paginação", async () => {
    await tela();
    expect(classes($("[data-topo-botoes]"))).toContain("print:hidden");
    expect(classes($("[data-barra-filtros-pagar]"))).toContain("print:hidden");
    for (const col of ["sel", "acoes"]) {
      expect(classes($(`[data-tabela-pagar] th[data-coluna=${col}]`))).toContain("print:hidden");
      for (const td of $$(`[data-tabela-pagar] td[data-celula=${col}]`)) expect(classes(td)).toContain("print:hidden");
    }
    expect(classes($("[data-tabela-pagar] th[data-coluna=resumo]"))).not.toContain("print:hidden");
    expect(classes($("[data-tabela-pagar] table")!.closest(".md\\:block"))).toContain("print:block");
    expect(classes($("[data-cartoes-pagar]"))).toContain("print:hidden");
    expect(classes($("[data-paginacao]")?.closest(".print\\:hidden") ?? null)).toContain("print:hidden");
    expect(classes($("[data-faixa-resumo]"))).not.toContain("print:hidden");
    expect(classes($("h1"))).not.toContain("print:hidden");
  });
});

describe("celular", () => {
  it("Relação, Importar nota, Exportar e Imprimir no 'Mais opções'", async () => {
    nav.qs = "periodo=todos&origem=NF";
    await tela();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["grafico-despesas", "Gráfico de despesas por categoria"], ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"], ["importar-ia", "Importar com ajuda da IA"], ["importar-planilha", "Importar por planilha"], ["lancar-nf", "Importar nota de compra (XML)"], ["importar-comprovantes", "Importar comprovantes (PDF)"], ["exportar", "Exportar"], ["imprimir", "Imprimir"],
    ]);
    expect($("[data-menu-acoes] [data-item=relacao]")!.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?mes=2026-11&lados=pagar");
    await clicar($("[data-menu-acoes] [data-item=imprimir]"));
    expect(imprimir).toHaveBeenCalledTimes(1);
    expect($("[data-menu-acoes]")).toBeNull();
  });
});
