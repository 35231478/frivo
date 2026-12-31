// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F5: as ações do extrato num DOM de verdade (happy-dom).
 *  - cada lançamento tem a caixa de marcar; o saldo inicial não;
 *  - marcados, aparece a barra com "N registros selecionados" e o Ações em lote ▾, com as quatro ações do Conta Azul;
 *  - o resumo diz quantos entram e quantos ficam de fora, e o pedido leva só os que entram;
 *  - as ações da linha: Editar lançamento e Excluir lançamento (com o motivo).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/extrato", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
// O painel comum (docs/financeiro/detalhe-do-lancamento.md) tem os testes dele: aqui, só que a linha o abre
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
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ feitas: [], ignoradas: [], itens: [], valor: null }) }));
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; window.history.replaceState(null, "", "/financeiro/extrato"); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

const linha = (id: string, extra: Record<string, unknown> = {}) => ({
  id, origem: "RECEBER", tipo: "ENTRADA", dia: "2026-12-15", valor: 100, saldo: 1100, realizada: false, situacao: "EM_ABERTO",
  numero: `N-${id}`, descricao: `Lançamento ${id}`, nome: "Hospital", parcela: null, href: "/financeiro/contas-receber?conta=c1",
  categoriaId: null, categoria: null, centroCustoId: null, contaId: "c1", ...extra,
});
const t = { v: 0, q: 0 };
const props = {
  linhas: [
    linha("si-inter", { origem: "SALDO_INICIAL", situacao: "SALDO_INICIAL", numero: "", href: "", contaId: "inter", descricao: "Saldo inicial de Inter" }),
    linha("ar-c1"),
    linha("p-pg1", { origem: "PAGAMENTO", tipo: "SAIDA", realizada: true, situacao: "PAGO", contaId: "c2", href: "/financeiro/contas-pagar/c2", numero: "CP-1" }),
  ],
  totais: { receitasEmAberto: t, receitasRealizadas: t, despesasEmAberto: t, despesasRealizadas: t, total: t },
  periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, ref: null, dias: { de: "2026-12-01", ate: "2026-12-31" }, rotulo: "Dezembro de 2026" },
  filtros: { q: "", card: "", categoria: "", centro: "", pessoa: "", situacao: "", tipo: "" },
  contas: [{ id: "inter", nome: "Inter PJ" }], escolhidas: ["inter"], categorias: [], centros: [], pessoas: [],
  total: 3, pagina: 1, porPagina: 50, ordem: "asc", podeReceber: true, podeVerPagar: true, contasTransferencia: [], hoje: "2026-12-10",
};

async function montar(extra: Record<string, unknown> = {}) {
  const { ExtratoView } = await import("@/components/financeiro/extrato-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(ExtratoView, { ...props, ...extra } as any)); });
  await act(async () => {});
}

describe("a etiqueta da conta com rateio", () => {
  it("duas categorias: \"2 categorias\", e não só a maior", async () => {
    await montar({
      linhas: [linha("ap-c3", { categoriaId: "mat", categoria: "Material", rateio: { categorias: ["mat", "esc"], centros: [] } })],
      categorias: [{ id: "mat", nome: "Material" }, { id: "esc", nome: "Escritório" }],
    });
    expect(txt($("[data-etiqueta]"))).toBe("2 categorias");
  });

  it("toda página que monta a lista do extrato leva o rateio da linha", async () => {
    const { readFileSync } = await import("node:fs");
    for (const p of ["extrato/page.tsx", "contas-financeiras/[id]/page.tsx"]) {
      expect(readFileSync(`app/(dashboard)/financeiro/${p}`, "utf8"), p).toMatch(/rateio: l\.rateio/);
    }
  });
});

describe("Relatórios ▾ do extrato", () => {
  it("em janeiro, olhando dezembro, o Fluxo de caixa mensal abre o ano de dezembro", async () => {
    await montar({ hoje: "2027-01-05" });
    await clicar($("[data-relatorios]"));
    expect($('[data-item="fluxo-mensal"]')!.getAttribute("href")).toBe("/financeiro/fluxo-caixa?visao=mensal&ano=2026");
  });
});

describe("F5: marcar e o lote do extrato", () => {
  it("o saldo inicial não se marca; marcados, a barra conta e mostra as seis ações na ordem do Conta Azul", async () => {
    await montar();
    expect($('[data-selecao-linha="si-inter"]')).toBeNull();
    expect($('[data-selecao-linha="ar-c1"]')).toBeTruthy();
    // Auditoria CA (22/12): a barra fica no topo da tabela, sempre à vista, e as Ações em lote abrem com os itens apagados
    expect(txt($("[data-barra-selecao] [data-barra-contagem]"))).toBe("0 registros selecionados");
    await clicar($("[data-barra-selecao] [data-acoes-lote]"));
    expect($$("[data-menu-lote] [data-acao-lote]").map((b) => [b.getAttribute("aria-disabled"), b.getAttribute("title")])).toEqual(Array(6).fill(["true", "Selecione os lançamentos."]));
    await clicar($("[data-barra-selecao] [data-acoes-lote]"));
    await clicar($('[data-selecao-pagina]'));
    expect(txt($("[data-barra-contagem]"))).toBe("2 registros selecionados");
    await clicar($("[data-acoes-lote]"));
    expect($$("[data-acao-lote]").map(txt)).toEqual([
      "Definir como quitado", "Definir como em aberto", "Marcar como agendado", "Desmarcar como agendado",
      "Alterar data prevista", "Alterar conta",
    ]);
  });

  it("Marcar como agendado: só a despesa em aberto entra; a receita fica de fora, com o motivo", async () => {
    const ap = linha("ap-c3", { origem: "PAGAR", tipo: "SAIDA", contaId: "c3", href: "/financeiro/contas-pagar/c3", numero: "CP-3", contaBancariaId: "inter" });
    await montar({ linhas: [...props.linhas, ap] });
    await clicar($('[data-selecao-linha="ar-c1"]'));
    await clicar($('[data-selecao-linha="ap-c3"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-lote="agendar"]'));
    expect($("[data-texto-agendado]")).toBeTruthy();
    expect(txt($("[data-resumo-lote]"))).toMatch(/^1 lançamento; 1 de fora\./);
    expect(txt($('[data-ignorada="ar-c1"]'))).toMatch(/Agendado só existe na despesa/);
    await clicar($("[data-confirmar-lote]"));
    const corpo = JSON.parse(fetchMock.mock.calls.find(([u]) => u === "/api/financeiro/extrato/lote")![1].body);
    expect([corpo.acao, corpo.linhas]).toEqual(["agendar", ["ap-c3"]]);
  });

  it("Definir como quitado sem conta escolhida: o lançamento sem conta fica de fora antes de confirmar (pergunta 7)", async () => {
    await montar({ linhas: [props.linhas[0], linha("ar-c1", { contaBancariaId: null })] });
    await clicar($('[data-selecao-linha="ar-c1"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-lote="quitar"]'));
    expect(txt($('[data-ignorada="ar-c1"]'))).toMatch(/Sem conta de recebimento: escolha a conta no lote/);
    expect(($("[data-confirmar-lote]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Definir como quitado: o resumo deixa o pago de fora e o pedido leva só o em aberto", async () => {
    await montar();
    await clicar($('[data-selecao-pagina]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-lote="quitar"]'));
    expect(txt($("[data-resumo-lote]"))).toMatch(/^1 lançamento \(R\$\s?100,00\); 1 de fora\./);
    expect(txt($('[data-ignorada="p-pg1"]'))).toMatch(/Já está quitado/);
    await clicar($("[data-confirmar-lote]"));
    const chamada = fetchMock.mock.calls.find(([u]) => u === "/api/financeiro/extrato/lote")!;
    const corpo = JSON.parse(chamada[1].body);
    expect([corpo.acao, corpo.linhas, corpo.data]).toEqual(["quitar", ["ar-c1"], expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)]);
    expect($("[data-resultado-lote]")).toBeTruthy();
  });

  it("Definir como em aberto só confirma, como em Contas a receber e a pagar: vai sem motivo", async () => {
    await montar();
    await clicar($('[data-selecao-linha="p-pg1"]'));
    await clicar($("[data-acoes-lote]"));
    await clicar($('[data-acao-lote="abrir"]'));
    await clicar($("[data-confirmar-lote]"));
    expect($("[data-motivo-lote]")).toBeNull();
    const corpo = JSON.parse(fetchMock.mock.calls.find(([u]) => u === "/api/financeiro/extrato/lote")![1].body);
    expect([corpo.acao, corpo.linhas, corpo.motivo]).toEqual(["abrir", ["p-pg1"], undefined]);
  });
});

describe("F5: as ações da linha", () => {
  it("receita e despesa: os itens do Conta Azul; Editar lançamento da receita abre o painel comum; o saldo inicial não tem ações", async () => {
    await montar();
    const menus = $$('button[aria-label="Ações do lançamento"]');
    expect(menus.length).toBeGreaterThanOrEqual(2);
    await clicar(menus[0]);
    expect($$('[data-item]').map((e) => e.getAttribute("data-item"))).toEqual(["editar-lancamento", "ver-detalhes", "clonar-lancamento", "excluir-lancamento"]);
    await clicar($('[data-item="editar-lancamento"]'));
    expect(nav.push).not.toHaveBeenCalled();
    // O detalhe e, por cima, o Editar empilhado (Voltar cai no detalhe)
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-painel-comum")).toBe("c1");
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-nivel")).toBe("editar");
    expect(window.location.search).toContain("conta=c1");
    expect(window.location.search).toContain("painel=editar");
    expect($("[data-painel-despesa]")).toBeNull();
  });

  it("clicar na linha da receita abre o painel comum no lugar", async () => {
    await montar();
    const tr = $('[data-tabela-extrato] tr[data-linha="ar-c1"]');
    expect(tr?.getAttribute("data-abrir")).toBe("/financeiro/contas-receber?conta=c1");
    await clicar(tr!.querySelector("td:nth-child(3)") ?? tr);
    expect(document.querySelector("[data-painel-comum]")?.getAttribute("data-painel-comum")).toBe("c1");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("clicar na linha da despesa abre o painel da despesa (?despesa=ID), e não o da receita", async () => {
    await montar();
    const trP = $('[data-tabela-extrato] tr[data-linha="p-pg1"]');
    expect(trP?.getAttribute("data-abrir")).toBe("/financeiro/contas-pagar/c2");
    await clicar(trP!.querySelector("td:nth-child(3)") ?? trP);
    expect($("[data-painel-despesa]")?.getAttribute("data-painel-despesa")).toBe("c2");
    expect($("[data-painel-comum]")).toBeNull();
    expect(window.location.search).toContain("despesa=c2");
    expect(window.location.search).not.toContain("conta=");
    expect(nav.push).not.toHaveBeenCalled();
  });

  const menuDespesa = () => $('[data-tabela-extrato] tr[data-linha="p-pg1"] button[aria-label="Ações do lançamento"]');
  it("despesa: Ver detalhes abre o painel da despesa", async () => {
    await montar();
    await clicar(menuDespesa());
    await clicar($('[data-item="ver-detalhes"]'));
    expect($("[data-painel-despesa]")?.getAttribute("data-painel-despesa")).toBe("c2");
    expect($("[data-painel-despesa]")?.getAttribute("data-nivel")).toBe("");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("despesa: Editar lançamento abre o detalhe com o Editar por cima", async () => {
    await montar();
    await clicar(menuDespesa());
    await clicar($('[data-item="editar-lancamento"]'));
    expect($("[data-painel-despesa]")?.getAttribute("data-nivel")).toBe("editar");
    expect(window.location.search).toContain("despesa=c2");
    expect(window.location.search).toContain("painel=editar");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("despesa paga: Excluir vem apagado, com o porquê, em vez de pedir o motivo e recusar", async () => {
    await montar();
    await clicar($$('button[aria-label="Ações do lançamento"]')[1]);
    const i = $('[data-item="excluir-lancamento"]')!;
    expect([i.getAttribute("aria-disabled"), i.getAttribute("title")]).toEqual(["true", "Despesa paga: estorne o pagamento antes."]);
    await clicar(i);
    expect($("[data-excluir-lancamento]")).toBeNull();
  });

  it("Excluir lançamento abre a janela das listas, pede o motivo e exclui a despesa de vez", async () => {
    const previa = { id: "c2", numero: "CP-1", descricao: "Aluguel", pessoa: "Imobiliária", valor: 90, parcelas: [], impede: null };
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(previa), { status: 200, headers: { "Content-Type": "application/json" } }));
    await montar({ linhas: [linha("ar-c1"), linha("ap-c2", { origem: "PAGAR", tipo: "SAIDA", contaId: "c2", href: "/financeiro/contas-pagar/c2", numero: "CP-1" })] });
    const menus = $$('button[aria-label="Ações do lançamento"]');
    await clicar(menus[1]);
    await clicar($('[data-item="excluir-lancamento"]'));
    expect(txt($('[data-excluir-parcelado="inteiro"]'))).toContain("O lançamento sai das listas e dos totais.");
    await clicar($("[data-confirmar-excluir]"));
    expect(txt($("[data-erro-excluir]"))).toBe("Informe o motivo da exclusão.");
    const campo = $<HTMLTextAreaElement>("[data-motivo-exclusao]")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(campo, "Lançada em duplicidade");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar($("[data-confirmar-excluir]"));
    const chamada = fetchMock.mock.calls.find(([u, o]) => u === "/api/contas-pagar/c2/exclusao?lancamento=1" && o?.method === "DELETE")!;
    expect([chamada[1].method, JSON.parse(chamada[1].body).motivo]).toEqual(["DELETE", "Lançada em duplicidade"]);
    expect(nav.refresh).toHaveBeenCalled();
  });
});
