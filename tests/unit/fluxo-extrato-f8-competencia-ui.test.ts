// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F8: a Visão de competência num DOM de verdade (happy-dom).
 *  - as colunas do Conta Azul, a origem, a condição com a repetição e o valor da despesa com sinal;
 *  - marcados, a barra com "N registros selecionados", a soma no rodapé e o Excluir lançamento(s), um por um, pela
 *    rota da lista de cada um, com o motivo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/competencia", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
// O painel comum (docs/financeiro/detalhe-do-lancamento.md) tem os testes dele: aqui, só que a linha da receita o abre
vi.mock("@/components/financeiro/detalhe/detalhe-conta-receber", async () => {
  const { createElement: h } = await import("react");
  return { DetalheContaReceber: ({ id, painel }: { id: string | null; painel?: string | null }) => (id ? h("div", { "data-painel-comum": id, "data-nivel": painel ?? "" }) : null) };
});
vi.mock("@/components/financeiro/detalhe/detalhe-conta-pagar", async () => {
  const { createElement: h } = await import("react");
  return { DetalheContaPagar: ({ id, painel }: { id: string | null; painel?: string | null }) => (id ? h("div", { "data-painel-despesa": id, "data-nivel": painel ?? "" }) : null) };
});

let caixa: HTMLDivElement; let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  nav.push.mockClear(); nav.refresh.mockClear();
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; window.history.replaceState(null, "", "/financeiro/competencia"); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").replace(/ /g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

const linha = (id: string, extra: Record<string, unknown> = {}) => ({
  id, lista: "receber", tipo: "ENTRADA", dia: "2026-12-10", valor: 900, origem: "VENDA", numero: `N-${id}`, descricao: `Lançamento ${id}`,
  nome: "Hospital", condicao: "1x", repeticao: false, categoriaId: null, categoria: null, centroCustoId: null,
  href: `/financeiro/contas-receber?conta=${id.slice(3)}`, origemFrivo: null, ...extra,
});
const props = {
  linhas: [
    linha("cr-r1", { condicao: "3x", origemFrivo: { rotulo: "Orçamento ORC-7", href: "/orcamentos/o7" } }),
    linha("cp-p1", { lista: "pagar", tipo: "SAIDA", valor: 250, origem: "LANCAMENTO", repeticao: true, href: "/financeiro/contas-pagar/p1", numero: "CP-1" }),
  ],
  totais: { receitas: { v: 900, q: 1 }, despesas: { v: -250, q: 1 }, total: { v: 650, q: 2 } },
  periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, ref: null, dias: { de: "2026-12-01", ate: "2026-12-31" }, rotulo: "Dezembro de 2026" },
  filtros: { q: "", categoria: "", centro: "", pessoa: "", origem: "" },
  categorias: [], centros: [], pessoas: [],
  total: 2, pagina: 1, porPagina: 50, ordem: "competencia", dir: "asc", podeReceber: true, podeVerPagar: true, contasTransferencia: [], hoje: "2026-12-10",
};

async function montar(extra: Record<string, unknown> = {}) {
  const { CompetenciaView } = await import("@/components/financeiro/competencia-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(CompetenciaView, { ...props, ...extra } as any)); });
  await act(async () => {});
}
const escrever = async (el: HTMLTextAreaElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("Relatórios ▾ (print do Conta Azul de 11/12)", () => {
  it("a relação de contas a receber/pagar e os relatórios financeiros; a relação abre a tela dela pela competência, no mês da tela", async () => {
    await montar();
    await clicar($("[data-relatorios]"));
    const itens = $$("[data-menu-acoes] [data-item]");
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"],
    ]);
    expect(itens[1].getAttribute("href")).toBe("/financeiro/relatorios");
    // A tela da relação (não mais "Qual relação?" e o PDF de um lado): os dois lados, pela competência, no mês do período
    expect(itens[0].tagName).toBe("A");
    expect(itens[0].getAttribute("href")).toBe("/financeiro/relatorios/relacao-contas?filtro=competencia&mes=2026-12");
    const impedir = (e: Event) => e.preventDefault();
    document.addEventListener("click", impedir, { capture: true });
    await clicar(itens[0]);
    document.removeEventListener("click", impedir, { capture: true });
    expect($("[data-menu-acoes]")).toBeNull();
    expect($("[data-relacao-competencia]")).toBeNull();
  });
});

describe("F8: a tela da competência", () => {
  it("título, os três totais, as colunas do Conta Azul e a linha", async () => {
    await montar();
    expect(txt($("h1"))).toBe("Competência");
    // Auditoria CA (22/12): a faixa de resumo comum, como no Conta Azul e no Contas a receber: "(R$)" no rótulo
    expect($$("[data-card-valor]").map(txt)).toEqual(["900,00", "-250,00", "650,00"]);
    expect($$("[data-card-rotulo]").map(txt)).toEqual(["Receitas (R$)", "Despesas (R$)", "Total do período (R$)"]);
    expect(txt($("[data-tabela-competencia] thead"))).toMatch(/Competência.*Origem do lançamento.*Resumo do lançamento.*Cond\. pagto.*Valor \(R\$\)/);
    const r = $('[data-linha-competencia="cr-r1"]')!;
    expect(txt(r.querySelector("[data-origem]"))).toBe("Venda");
    expect(txt(r.querySelector("[data-condicao]"))).toBe("3x");
    expect(r.querySelector("[data-origem-frivo]")?.getAttribute("href")).toBe("/orcamentos/o7");
    const p = $('[data-linha-competencia="cp-p1"]')!;
    expect(txt(p.querySelector("[data-origem]"))).toBe("Lançamento financeiro");
    // O ícone da repetição vem antes da descrição, como no Conta Azul (auditoria, linha 692)
    expect(p.querySelector("[data-resumo-lancamento] p > [data-repeticao]:first-child")).toBeTruthy();
    expect(p.querySelector("[data-condicao] [data-repeticao]")).toBeNull();
    expect(txt(p.querySelector("[data-valor]"))).toBe("-250,00");
    expect(txt($("[data-total-periodo]"))).toBe("R$ 650,00");
  });

  it("marcados: a contagem, a soma com sinal e o Excluir lançamento(s), um por um, pela rota de cada lista", async () => {
    await montar();
    await clicar($("[data-selecao-pagina]"));
    expect(txt($("[data-barra-contagem]"))).toBe("2 registros selecionados");
    expect(txt($("[data-total-selecionados]"))).toBe("R$ 650,00");
    await clicar($("[data-excluir-selecionados]"));
    expect($('[data-excluir-lancamento="receber pagar"]')).toBeTruthy();
    expect(txt($("[data-resumo-excluir]"))).toMatch(/^2 lançamentos\./);
    await clicar($("[data-confirmar-excluir]"));
    expect(txt($("[data-erro-excluir]"))).toBe("Informe o motivo.");
    await escrever($<HTMLTextAreaElement>("[data-motivo-excluir]")!, "Lançados em duplicidade");
    await clicar($("[data-confirmar-excluir]"));
    const exclusoes = fetchMock.mock.calls.filter(([, o]) => o?.method === "DELETE");
    expect(exclusoes.map(([u, o]) => [u, o.method, JSON.parse(o.body).motivo])).toEqual([
      ["/api/contas-receber/r1", "DELETE", "Lançados em duplicidade"],
      ["/api/contas-pagar/p1/exclusao?lancamento=1", "DELETE", "Lançados em duplicidade"],
    ]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("a despesa \"3x\" é um lançamento só na exclusão: sai inteira, com as parcelas", async () => {
    const tresVezes = linha("cp-p1", { lista: "pagar", tipo: "SAIDA", valor: 300, condicao: "3x", numero: "CP-1", parcelas: [{ id: "p1", numero: "CP-1" }, { id: "p2", numero: "CP-2" }, { id: "p3", numero: "CP-3" }] });
    await montar({ linhas: [props.linhas[0], tresVezes] });
    await clicar($("[data-selecao-pagina]"));
    await clicar($("[data-excluir-selecionados]"));
    await escrever($<HTMLTextAreaElement>("[data-motivo-excluir]")!, "Lançados em duplicidade");
    await clicar($("[data-confirmar-excluir]"));
    expect(fetchMock.mock.calls.filter(([, o]) => o?.method === "DELETE").map(([u]) => u)).toEqual(["/api/contas-receber/r1", "/api/contas-pagar/p1/exclusao?lancamento=1"]);
  });

  it("Editar lançamento(s): apagado sem seleção; com receita e despesa, a edição em lote das listas, cada conta uma vez", async () => {
    const conta2 = linha("cr-r1~RENEGOCIADA~x", { valor: -900 });
    await montar({ linhas: [...props.linhas, conta2, linha("cr-r9", { encargo: true })] });
    expect($$("[data-barra-selecao] button").map(txt)).toEqual(["Editar lançamento(s)", "Excluir lançamento(s)"]);
    expect($<HTMLButtonElement>("[data-editar-selecionados]")!.disabled).toBe(true);
    await clicar($("[data-selecao-pagina]"));
    await clicar($("[data-editar-selecionados]"));
    const form = $('[data-form-lote="editar"]')!;
    for (const r of ["Cliente", "Fornecedor", "Categoria das receitas", "Categoria das despesas", "Data de competência", "Centro de custo", "Observações"]) expect(txt(form)).toContain(r);
    const salvar = $<HTMLButtonElement>("[data-confirmar-lote]")!;
    expect([txt(salvar), salvar.disabled]).toEqual(["Salvar (2)", true]);
    await escrever($<HTMLTextAreaElement>("[data-observacao-lote]")!, "Conferido");
    await clicar(salvar);
    expect(fetchMock.mock.calls.filter(([, o]) => o?.method === "PUT").map(([u, o]) => [u, JSON.parse(o.body)])).toEqual([
      ["/api/contas-receber/r1", { observacao: "Conferido" }], ["/api/contas-pagar/p1", { observacao: "Conferido" }],
    ]);
    expect(nav.refresh).toHaveBeenCalled();
    expect($('[data-form-lote="editar"]')).toBeNull();
  });

  it("Editar lançamento(s) com uma conta só abre o Editar dela", async () => {
    await montar({ podeVerPagar: false });
    await clicar($("[data-selecao-pagina]"));
    await clicar($("[data-editar-selecionados]"));
    expect($('[data-form-lote="editar"]')).toBeNull();
    expect($("[data-painel-comum]")?.getAttribute("data-nivel")).toBe("editar");
  });

  it("Ações da linha: Editar lançamento da receita abre o painel comum; sem a permissão da lista, a linha não abre nem exclui", async () => {
    await montar({ podeVerPagar: false });
    const menus = $$('[data-tabela-competencia] button[aria-label="Ações do lançamento"]');
    expect(menus.length).toBe(1);
    await clicar(menus[0]);
    await clicar($('[data-item="editar-lancamento"]'));
    expect(nav.push).not.toHaveBeenCalled();
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-painel-comum")).toBe("r1");
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-nivel")).toBe("editar");
    expect(window.location.search).toContain("conta=r1");
    expect(window.location.search).toContain("painel=editar");
    expect($('[data-linha-competencia="cp-p1"]')!.getAttribute("data-abrir")).toBeNull();
  });

  it("cartão do celular: sem <a> dentro de <a> (erro de hidratação), a origem segue link e o toque abre o painel", async () => {
    await montar({ podeVerPagar: false });
    const cartao = $('[data-cartoes-competencia] [data-cartao-linha="cr-r1"]')!;
    expect(cartao).toBeTruthy();
    expect($$("[data-cartoes-competencia] a a")).toEqual([]);
    expect(cartao.querySelector("[data-origem-frivo]")?.getAttribute("href")).toBe("/orcamentos/o7");
    expect(cartao.querySelector("[data-origem-frivo]")?.closest("[data-abrir-cartao]")).toBeNull();
    // Sem a permissão do pagar, o cartão da despesa não abre
    expect($('[data-cartoes-competencia] [data-cartao-linha="cp-p1"] [data-abrir-cartao]')).toBeNull();
    const abrir = cartao.querySelector("[data-abrir-cartao]")!;
    expect(abrir.getAttribute("aria-label")).toBe("Abrir Lançamento cr-r1");
    await clicar(abrir);
    expect(nav.push).not.toHaveBeenCalled();
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-painel-comum")).toBe("r1");
  });

  it("despesa: o clique na linha abre o painel da despesa (?despesa=ID), e não a página", async () => {
    await montar();
    const tr = $('[data-tabela-competencia] tr[data-linha-competencia="cp-p1"]');
    await clicar(tr!.querySelector("td:nth-child(3)") ?? tr);
    expect(nav.push).not.toHaveBeenCalled();
    expect($("[data-painel-despesa]")?.getAttribute("data-painel-despesa")).toBe("p1");
    expect($("[data-painel-comum]")).toBeNull();
    expect(window.location.search).toContain("despesa=p1");
  });

  it("despesa: Ações › Editar lançamento abre o detalhe com o Editar por cima", async () => {
    await montar();
    await clicar($('[data-tabela-competencia] tr[data-linha-competencia="cp-p1"] button[aria-label="Ações do lançamento"]'));
    await clicar($('[data-item="editar-lancamento"]'));
    expect(nav.push).not.toHaveBeenCalled();
    expect($("[data-painel-despesa]")?.getAttribute("data-nivel")).toBe("editar");
    expect(window.location.search).toContain("despesa=p1");
    expect(window.location.search).toContain("painel=editar");
  });
});
