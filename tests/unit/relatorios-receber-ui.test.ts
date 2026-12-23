// @vitest-environment happy-dom
/**
 * Contas a receber, PR 8 (proposta, Parte 4), num DOM de verdade:
 *  - topo: Relatórios ▾, Importar ▾ (PR 9), Exportar e Imprimir, na ordem do Conta Azul;
 *  - Relatórios ▾ abre com "Relação de contas a receber/pagar" (o nome do Conta Azul), que abre a tela da relação só do
 *    receber, no mês da lista (o relatório é mensal, como o do CA);
 *  - Imprimir chama window.print; o CSS de impressão esconde os botões, a barra de filtros, a seleção, as caixas de
 *    marcar, as ações da linha, os cartões e a paginação, e mostra o filtro em texto;
 *  - no celular, os três ficam no "Mais opções".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
const imprimir = vi.fn();

beforeAll(async () => {
  for (const m of [
    () => import("@/components/ui/avisos"),
    () => import("@/components/financeiro/contas-receber-view"),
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
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Fictício São Lucas", clienteCnpj: null, clienteLogo: null,
  whatsapp: null, email: null, notificacaoEnviadaEm: null,
  boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: null, contaBancariaId: null, notas: [], valorRecebido: 0,
};
const FILTROS = {
  q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "",
  contas: "", origem: "", lancDe: "", lancAte: "", prevDe: "", prevAte: "", ordem: "", dir: "",
};
async function tela(o: Record<string, unknown> = {}) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = {
    contas: [base, { ...base, id: "cr2", numero: "CR-2026-0043", descricao: "Instalação", valor: 500 }],
    clientes: [{ id: "c1", nome: "Hospital Fictício São Lucas" }], categorias: [], centros: [], interAtivo: true,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1734.56, q: 2 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 1734.56, q: 2 } },
    contasBancarias: [{ id: "cb1", nome: "Inter PJ", ativo: true }], contasEscolhidas: null,
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 2, totalFiltrado: 1734.56, pagina: 1, porPagina: 25,
    ...o, filtros: { ...FILTROS, ...(o.filtros as object | undefined) },
  };
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), usuarioId: "u1", children: createElement(ContasReceberView, props as any) } as any)); });
  await esperar();
}

describe("topo: Relatórios ▾, Exportar e Imprimir", () => {
  it("na ordem do Conta Azul, depois do Nova receita (o Importar ▾ entrou no PR 9)", async () => {
    await tela();
    const topo = $("[data-botoes-topo]")!;
    expect([...topo.children].map((b) => txt(b))).toEqual(["Relatórios", "Importar", "Exportar", "Imprimir", "Sincronizar boletos"]);
  });

  it("Relatórios ▾ abre com 'Relação de contas a receber/pagar', que abre a tela da relação só do receber, no mês da lista", async () => {
    nav.qs = "mes=2026-11&contas=cb1%2Cbranco&q=PED-9&ordem=total&dir=desc&conta=cr1&pagina=2";
    await tela();
    await clicar($("[data-relatorios]"));
    const itens = $$("[data-menu-acoes] [data-item]");
    // Na ordem do Conta Azul: a Análise de inadimplentes, a relação e a página dos relatórios (docs/financeiro/relatorios.md)
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["inadimplentes", "Análise de inadimplentes"], ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"],
    ]);
    expect(itens[0].getAttribute("href")).toBe("/financeiro/relatorios/inadimplentes");
    expect(itens[2].getAttribute("href")).toBe("/financeiro/relatorios");
    const link = itens[1] as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("target")).toBeNull();
    expect(link.hasAttribute("download")).toBe(false);
    // A tela (não mais o PDF da lista): só o mês e o lado; os outros filtros da lista não existem nela
    expect(link.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?mes=2026-11&lados=receber");
    // O clique leva à tela e fecha o menu
    const impedir = (e: Event) => e.preventDefault();
    document.addEventListener("click", impedir, { capture: true });
    await clicar(link);
    document.removeEventListener("click", impedir, { capture: true });
    expect($("[data-menu-acoes]")).toBeNull();
  });

  it("o mês é o do começo do período da lista; em todo o período, o mês de hoje (sem mês no endereço)", async () => {
    await tela({ periodo: { tipo: "intervalo", mes: null, de: "2026-10-15", ate: "2026-11-14", dias: { de: "2026-10-15", ate: "2026-11-14" }, rotulo: "15/10/2026 a 14/11/2026" } });
    await clicar($("[data-relatorios]"));
    expect($("[data-menu-acoes] [data-item=relacao]")!.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?mes=2026-10&lados=receber");
    await tela({ periodo: { tipo: "todos", mes: null, de: null, ate: null, dias: null, rotulo: "Todo o período" } });
    await clicar($("[data-relatorios]"));
    expect($("[data-menu-acoes] [data-item=relacao]")!.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?lados=receber");
  });

  it("Imprimir chama a impressão do navegador", async () => {
    await tela();
    await clicar($("[data-botoes-topo] [data-imprimir]"));
    expect(imprimir).toHaveBeenCalledTimes(1);
  });
});

describe("impressão: a lista como está na tela", () => {
  it("o filtro em texto só no papel, com os nomes (não os ids); a folha deitada; janelas fora", async () => {
    await tela({ filtros: { contas: "cb1,branco", clienteId: "c1", status: "VENCIDO", q: "PED" } });
    const filtro = $("[data-filtro-impressao]")!;
    expect(classes(filtro)).toEqual(expect.arrayContaining(["hidden", "print:block"]));
    expect(txt(filtro)).toBe('Vencimento: Novembro de 2026 · Pesquisa: "PED" · Conta: Inter PJ, (Em branco) · Cliente: Hospital Fictício São Lucas · Situação: Vencido');
    const css = $$("[data-lista-receber] style").map((s) => s.textContent).join("");
    expect(css).toContain("@media print");
    expect(css).toContain("size: A4 landscape");
    expect(css).toContain("[role=dialog] { display: none !important; }");
  });

  it("esconde os botões do topo, a barra de filtros, a seleção e o 'Colunas', as caixas de marcar, as ações da linha, os cartões e a paginação", async () => {
    await tela();
    expect(classes($("[data-topo-botoes]"))).toContain("print:hidden");
    expect(classes($("[data-barra-filtros-receber]"))).toContain("print:hidden");
    // A faixa de cima da tabela (seleção, Ações em lote, Colunas)
    expect(classes($("[data-tabela-receber] [data-barra-selecao]")!.closest(".border-b"))).toContain("print:hidden");
    // Caixa de marcar e ações: cabeçalho, células e a coluna
    for (const col of ["sel", "acoes"]) {
      expect(classes($(`[data-tabela-receber] th[data-coluna=${col}]`))).toContain("print:hidden");
      expect(classes($(`[data-tabela-receber] col[data-col=${col}]`))).toContain("print:hidden");
      for (const td of $$(`[data-tabela-receber] td[data-celula=${col}]`)) expect(classes(td)).toContain("print:hidden");
    }
    // As colunas de dados vão ao papel
    expect(classes($("[data-tabela-receber] th[data-coluna=resumo]"))).not.toContain("print:hidden");
    // A tabela sai mesmo na folha mais estreita que o "md"; os cartões do celular não
    expect(classes($("[data-tabela-receber] table")!.closest(".md\\:block"))).toContain("print:block");
    expect(classes($("[data-cartoes-receber]"))).toContain("print:hidden");
    expect(classes($("[data-paginacao]")?.closest(".print\\:hidden") ?? null)).toContain("print:hidden");
    // A faixa do resumo e o título ficam
    expect(classes($("[data-faixa-resumo]"))).not.toContain("print:hidden");
    expect(classes($("h1"))).not.toContain("print:hidden");
  });
});

describe("celular", () => {
  it("Relação de contas a receber, Exportar e Imprimir no 'Mais opções'", async () => {
    nav.qs = "periodo=todos&origem=CONTRATO";
    await tela();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["faturar-mes", "Faturar o mês"], ["inadimplentes", "Análise de inadimplentes"], ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"], ["importar-ia", "Importar com ajuda da IA"], ["importar-planilha", "Importar por planilha"], ["exportar", "Exportar"], ["imprimir", "Imprimir"], ["sincronizar-boletos", "Sincronizar boletos"],
    ]);
    expect($("[data-menu-acoes] [data-item=relacao]")!.getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?mes=2026-11&lados=receber");
    await clicar($("[data-menu-acoes] [data-item=imprimir]"));
    expect(imprimir).toHaveBeenCalledTimes(1);
    expect($("[data-menu-acoes]")).toBeNull();
  });
});
