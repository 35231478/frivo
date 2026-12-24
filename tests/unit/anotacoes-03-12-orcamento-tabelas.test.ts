// @vitest-environment happy-dom
/**
 * Anotações 03/12 (Frivo) — Orçamento e tabelas de preço: as regras puras e a tela.
 *  - o que cada cliente vê nos seletores (lib/precos/catalogo-cliente): sem tabela, só o geral; com tabela, os dela
 *    primeiro (os que estão nela e os exclusivos dela) e depois o geral; o exclusivo de OUTRA tabela, nunca; a tabela
 *    inativa ainda decide os exclusivos; o valor já gravado fica (editar registro antigo);
 *  - a busca do orçamento: os dois grupos ("Tabela …" e "Catálogo geral") com o preço da tabela; sem o "Mostrar todos";
 *    acha pelo código de origem;
 *  - a marca da importação ("Cód. Field: … · categoria") sai da linha do item (novo, editar, ver/documento) e do texto
 *    gravado ao escolher do catálogo; o resto da descrição fica;
 *  - o painel de materiais não oferece no avulso o produto exclusivo de outra tabela.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { catalogoDoCliente, filtroDoCliente, itemDaTabelaDoCliente, itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { descricaoDoCatalogo, partesEditaveisDoItem, partesItemDocumento, semMarcaDeImportacao } from "@/lib/orcamentos/proposta";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
async function renderizar(el: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
}
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    (el as HTMLInputElement).focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}

// Catálogo fictício: tA = tabela do cliente A, tB = de outro cliente
const CATALOGO = [
  { id: "g1", nome: "Limpeza", tabelaExclusivaId: null },
  { id: "a1", nome: "Preventiva A", tabelaExclusivaId: "tA" },
  { id: "b1", nome: "Preventiva B", tabelaExclusivaId: "tB" },
  { id: "g2", nome: "Visita técnica" },
];
const ids = (l: { id: string }[]) => l.map((i) => i.id);

describe("o que cada cliente vê (lib/precos/catalogo-cliente)", () => {
  it("cliente SEM tabela: só o catálogo geral", () => {
    const r = catalogoDoCliente(CATALOGO, null);
    expect(ids(r.todos)).toEqual(["g1", "g2"]);
    expect(r.daTabela).toEqual([]);
    expect(itemDisponivelParaCliente({ tabelaExclusivaId: "tA" }, null)).toBe(false);
    expect(itemDisponivelParaCliente({ tabelaExclusivaId: "" }, null)).toBe(true);
  });

  it("cliente COM tabela: os da tabela dele primeiro (exclusivos + os que têm preço nela), depois o geral; o de outra tabela nunca", () => {
    const r = catalogoDoCliente(CATALOGO, "tA", { g2: { valorFinal: 99 } });
    expect(ids(r.daTabela)).toEqual(["a1", "g2"]);
    expect(ids(r.geral)).toEqual(["g1"]);
    expect(ids(r.todos)).toEqual(["a1", "g2", "g1"]);
    expect(r.todos.some((i) => i.id === "b1")).toBe(false);
    expect(itemDaTabelaDoCliente({ id: "g2" }, "tA", { g2: 1 })).toBe(true);
    expect(itemDaTabelaDoCliente({ id: "g2" }, null, { g2: 1 })).toBe(false);
  });

  it("tabela inativa: sem preço (sem itens), mas os exclusivos dela continuam do cliente", () => {
    expect(ids(catalogoDoCliente(CATALOGO, "tB", null).todos)).toEqual(["b1", "g1", "g2"]);
  });

  it("o valor já gravado fica mesmo fora da regra (editar registro antigo); o filtro do seletor faz o mesmo", () => {
    expect(ids(catalogoDoCliente(CATALOGO, null, null, ["b1"]).todos)).toEqual(["g1", "b1", "g2"]);
    expect(ids(filtroDoCliente(null)(CATALOGO, "b1"))).toEqual(["g1", "b1", "g2"]);
    expect(ids(filtroDoCliente(null)(CATALOGO, ""))).toEqual(["g1", "g2"]);
  });
});

describe("a marca da importação sai da linha do item", () => {
  const MARCA = "Cód. Field: PRD-DIV-090 · Peças de reposição e Materiais de Instalações";

  it("semMarcaDeImportacao: só a linha que é a marca (com ou sem categoria); o resto fica intocado", () => {
    expect(semMarcaDeImportacao(MARCA)).toBeNull();
    expect(semMarcaDeImportacao("Cód. Field: SECULTPC071")).toBeNull();
    expect(semMarcaDeImportacao(`${MARCA}\nMangueira de 1/2", rolo de 50 m`)).toBe("Mangueira de 1/2\", rolo de 50 m");
    expect(semMarcaDeImportacao("Até 12.000 BTU ")).toBe("Até 12.000 BTU "); // o espaço digitado não some
    expect(semMarcaDeImportacao("Código do cliente na nota: obrigatório informar o pedido")).toBe("Código do cliente na nota: obrigatório informar o pedido");
    expect(semMarcaDeImportacao(null)).toBeNull();
  });

  it("escolher do catálogo grava só o nome (o documento e o PDF saem limpos); descrição de verdade continua", () => {
    expect(descricaoDoCatalogo("Mangueira para dreno", MARCA)).toBe("Mangueira para dreno");
    expect(descricaoDoCatalogo("Instalação split", "Até 12.000 BTU")).toBe("Instalação split — Até 12.000 BTU");
  });

  it("orçamento antigo (texto gravado com a marca): editar e ver mostram só o nome", () => {
    const gravado = `Mangueira para dreno — ${MARCA}`;
    expect(partesEditaveisDoItem(gravado, "Mangueira para dreno")).toEqual({ nome: "Mangueira para dreno", detalhe: null });
    expect(partesItemDocumento(gravado, { vinculado: true, nome: "Mangueira para dreno" })).toEqual({ nome: "Mangueira para dreno", detalhe: null });
    expect(partesItemDocumento(gravado, { vinculado: true })).toEqual({ nome: "Mangueira para dreno", detalhe: null });
    // item digitado à mão não é separado (como sempre)
    expect(partesItemDocumento(gravado, { vinculado: false }).nome).toBe(gravado);
  });

  it("na tela: a linha do item não mostra a marca; o documento também não", async () => {
    const { ItensTabela } = await import("@/components/orcamento/itens-tabela");
    const html = renderToStaticMarkup(createElement(ItensTabela, {
      titulo: "Produtos", labelAdicionar: "Pesquisar", onChange: () => {},
      catalogo: [{ id: "p1", nome: "Mangueira para dreno", descricao: MARCA }],
      itens: [{ id: "l1", catalogoId: "p1", descricao: `Mangueira para dreno — ${MARCA}`, quantidade: 1, valorUnitario: 10 }],
    }));
    expect(html).not.toContain("Cód. Field");
    expect(html).not.toContain("data-descricao-cadastrada");
    expect(html).toMatch(/<textarea[^>]*>Mangueira para dreno<\/textarea>/);
    const { TextoItemDocumento } = await import("@/components/orcamento/orcamento-documento");
    const doc = renderToStaticMarkup(createElement(TextoItemDocumento, { item: { descricao: `Mangueira para dreno — ${MARCA}`, produtoId: "p1", produto: { nome: "Mangueira para dreno" } } as any }));
    expect(doc).not.toContain("Cód. Field");
    expect(doc).not.toContain("data-descricao-item");
  });
});

describe("a busca do orçamento", () => {
  const catalogo = [
    { id: "g1", codigo: "LIMP01", nome: "Limpeza", valorPadrao: 150 },
    { id: "a1", codigo: "PREV-A", nome: "Preventiva contrato A", valorPadrao: 90, tabelaExclusivaId: "tA" },
    { id: "b1", codigo: "PREV-B", nome: "Preventiva contrato B", valorPadrao: 80, tabelaExclusivaId: "tB" },
    { id: "p9", codigo: 9, nome: "Mangueira para dreno", valorPadrao: 12, codigoOrigem: "PRD-DIV-090" },
  ];
  async function abrirBusca(props: Record<string, unknown>) {
    const { ItensTabela } = await import("@/components/orcamento/itens-tabela");
    await renderizar(createElement(ItensTabela, { titulo: "Serviços", labelAdicionar: "Pesquisar serviço", catalogo, itens: [], onChange: () => {}, ...props }));
    const campo = $<HTMLInputElement>('input[placeholder="Pesquisar serviço"]')!;
    await act(async () => { campo.focus(); campo.dispatchEvent(new FocusEvent("focus")); });
    await esperar();
    return campo;
  }
  const opcoes = () => $$("[data-opcao-catalogo]").map((e) => e.getAttribute("data-opcao-catalogo"));

  it("cliente sem tabela: só o geral, sem grupos e sem o 'Mostrar todos'", async () => {
    const campo = await abrirBusca({ tabela: null, tabelaDoClienteId: null });
    await digitar(campo, "");
    expect(opcoes()).toEqual(["g1", "p9"]);
    expect($("[data-grupo-busca]")).toBeNull();
    expect(document.body.textContent).not.toContain("Mostrar todos");
  });

  it("cliente com tabela: 'Tabela …' primeiro, com o preço dela; depois 'Catálogo geral'; nunca o de outra tabela", async () => {
    const tabela = { id: "tA", nome: "Preços Cliente A", tipo: "CONTRATO", itens: { g1: { valorFinal: 120, tipoPreco: "VALOR_FIXO", descontoPercent: null } } };
    const campo = await abrirBusca({ tabela, tabelaDoClienteId: "tA" });
    await digitar(campo, "");
    // os da tabela (o exclusivo dela e o que tem preço nela, na ordem do catálogo), depois o geral; b1 (tabela B) nunca
    expect(opcoes()).toEqual(["g1", "a1", "p9"]);
    expect($$("[data-grupo-busca]").map((e) => [e.getAttribute("data-grupo-busca"), e.textContent])).toEqual([["tabela", "Tabela “Preços Cliente A”"], ["geral", "Catálogo geral"]]);
    // o preço da tabela (destacado) no item que está nela
    expect($('[data-opcao-catalogo="g1"] [data-preco-tabela]')!.textContent).toContain("120,00");
    expect(document.body.textContent).not.toContain("Mostrar todos");
  });

  it("acha pelo código de origem (o código continua na busca)", async () => {
    const campo = await abrirBusca({ tabela: null, tabelaDoClienteId: null });
    await digitar(campo, "prd-div-090");
    expect(opcoes()).toEqual(["p9"]);
  });
});

describe("painel de materiais: o avulso respeita a tabela do cliente", () => {
  it("cliente sem tabela não recebe o produto exclusivo de outra tabela no '+ Material avulso'", async () => {
    const { MateriaisLinha } = await import("@/components/orcamento/materiais-linha");
    const produtos = [
      { id: "m1", nome: "Fita isolante", uso: "MATERIAL", ativo: true },
      { id: "m2", nome: "Fita contrato A", uso: "MATERIAL", ativo: true, tabelaExclusivaId: "tA" },
    ];
    function Tela() {
      const [item] = useState({ id: "l1", descricao: "Instalação", quantidade: 1, valorUnitario: 100, materiais: [] });
      return createElement(MateriaisLinha, { item, clienteId: "c1", tabelaDoClienteId: null, catalogoProdutos: produtos, onChange: () => {}, abertoInicial: true, verCusto: false });
    }
    await renderizar(createElement(Tela));
    // abre o seletor do avulso e lê as opções oferecidas
    await act(async () => { $<HTMLButtonElement>("[name='material-avulso']")!.click(); });
    await esperar();
    const oferecidas = $$("[role='option']").map((o) => o.textContent ?? "");
    expect(oferecidas.some((t) => t.includes("Fita isolante"))).toBe(true);
    expect(oferecidas.some((t) => t.includes("Fita contrato A"))).toBe(false);
  });
});
