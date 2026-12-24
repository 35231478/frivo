// @vitest-environment happy-dom
/**
 * Estoque E2 — telas num DOM de verdade (happy-dom), API simulada:
 *  - upload: manda o arquivo; sucesso abre a nota; nota repetida mostra o aviso com o link; PDF recusado;
 *  - conciliação: aprendido já vinculado; buscar e escolher produto; criar novo (nome editável);
 *    unidade diferente pede o fator; "criar para todos"; o corpo enviado para lançar (com o fator);
 *    botão travado sem vínculo/fator/permissão. (Conversão, preço e aviso de custo: estoque-e2-ajuste-ui.test.ts)
 *
 * Leva 7B mudou de propósito o aviso de sucesso destas duas telas: era texto na própria tela, virou
 * toast da casa (o padrão do sistema). Daí o mock de @/components/ui/avisos e as expectativas em
 * `avisos.lista`; o erro de validação continua na tela, onde sempre esteve.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }) }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  chamadas.length = 0; avisos.lista.length = 0;
  nav.push.mockClear(); nav.refresh.mockClear();
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo });
    const r = Object.entries(respostas).find(([k]) => url.startsWith(k))?.[1] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function montar(el: any) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const passar = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
async function digitar(el: HTMLInputElement, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function escolherArquivo(f: File) {
  const input = $<HTMLInputElement>("[data-input-xml]")!;
  Object.defineProperty(input, "files", { value: [f], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await passar(0);
}

describe("upload do XML", () => {
  it("envia o arquivo e abre a nota importada", async () => {
    const { ImportarNota } = await import("@/components/compras/importar-nota");
    await montar(createElement(ImportarNota));
    respostas["/api/compras/notas"] = { status: 201, corpo: { nota: { id: "n1", numero: "4521", serie: "1", status: "IMPORTADA" }, preVinculados: 1, totalItens: 3 } };
    await escolherArquivo(new File(["<nfeProc/>"], "35261011222333000181550010000045211000045217-nfe.xml", { type: "text/xml" }));
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].metodo).toBe("POST");
    expect((chamadas[0].corpo as FormData).get("xml")).toBeInstanceOf(File);
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/n1");
    expect(avisos.lista).toEqual([["NF 4521/1 importada: 1 de 3 itens já com produto.", "sucesso"]]);
  });

  it("nota repetida: aviso com link para a que já existe; arquivo que não é XML nem PDF é recusado sem enviar", async () => {
    const { ImportarNota } = await import("@/components/compras/importar-nota");
    await montar(createElement(ImportarNota));
    respostas["/api/compras/notas"] = { status: 409, corpo: { erro: "Esta NF já foi importada em 15/10/2026 (NF 4521 · FRIGELAR · Lançada). Nada foi lançado de novo.", notaId: "n0" } };
    await escolherArquivo(new File(["<x/>"], "nfe.xml", { type: "text/xml" }));
    expect($('[role="alert"]')!.textContent).toContain("Esta NF já foi importada em 15/10/2026");
    expect($('[role="alert"] a')!.getAttribute("href")).toBe("/estoque/notas/n0");
    expect(nav.push).not.toHaveBeenCalled();
    chamadas.length = 0;
    await escolherArquivo(new File(["x"], "nota.docx"));
    expect($('[role="alert"]')!.textContent).toBe("Envie o XML ou o PDF da NF-e.");
    expect(chamadas).toEqual([]);
    expect(avisos.lista).toEqual([]);
  });
});

describe("upload do PDF", () => {
  it("vai no campo do PDF; sem o XML no sistema, oferece digitar a compra", async () => {
    const { ImportarNota } = await import("@/components/compras/importar-nota");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ compras: ["visualizar", "gerenciar"] }) } as any, createElement(ImportarNota)));
    respostas["/api/compras/notas"] = { status: 422, corpo: { erro: "NF 4501/1 de Frigelar: o PDF não traz os itens para o lançamento. Envie o XML ou digite a compra.", digitar: "/compras/pedidos/novo?movimento=COMPRA&referencia=NF+4501%2F1" } };
    await escolherArquivo(new File(["%PDF"], "danfe.pdf", { type: "application/pdf" }));
    expect((chamadas[0].corpo as FormData).get("pdf")).toBeInstanceOf(File);
    expect((chamadas[0].corpo as FormData).get("xml")).toBeNull();
    expect($('[role="alert"]')!.textContent).toContain("NF 4501/1 de Frigelar");
    expect($("[data-digitar-nota]")!.getAttribute("href")).toBe("/compras/pedidos/novo?movimento=COMPRA&referencia=NF+4501%2F1");
  });
});

const SEM_FISCAL = { ncm: null, cest: null, gtin: null, origemMercadoria: null, unidadeTributavel: null };
const produto = (id: string, nome: string, unidade: string) => ({ id, nome, unidade, preco: null, margemVenda: null, custo: null, fiscal: SEM_FISCAL });
const ITENS = [
  { id: "i1", numeroItem: 1, codigoFornecedor: "R410A-11", descricaoFornecedor: "GAS R410A 11,35KG", unidade: "UN", quantidade: 2, valorUnitario: 689.9, valorTotal: 1379.8, custoUnitario: 689.9, fiscal: { ...SEM_FISCAL, ncm: "29037990" }, fator: 1, fatorAprendido: { unidade: "UN", fator: 1 }, produto: produto("pGas", "Gás R410A", "un"), aprendido: true },
  { id: "i2", numeroItem: 2, codigoFornecedor: "CAP-35UF", descricaoFornecedor: "CAPACITOR 35UF 440V", unidade: "PC", quantidade: 10, valorUnitario: 18.45, valorTotal: 184.5, custoUnitario: 18.45, fiscal: SEM_FISCAL, fator: 1, fatorAprendido: null, produto: null, aprendido: false },
  { id: "i3", numeroItem: 3, codigoFornecedor: "TUB-14-15", descricaoFornecedor: "TUBO COBRE 1/4", unidade: "M", quantidade: 15, valorUnitario: 12.3333, valorTotal: 185, custoUnitario: 12.3333, fiscal: SEM_FISCAL, fator: 1, fatorAprendido: null, produto: null, aprendido: false },
];
// E2.1: a parte financeira da central (as 3 duplicatas da NF 4521, boleto no pag/tPag)
const DUPS = [["001", "2026-11-14"], ["002", "2026-12-14"], ["003", "2027-01-13"]].map(([d, v]) => ({ duplicata: d, vencimento: v, valor: 583.1, boleto: null }));
const FIN = {
  categoriaId: null, centroCustoId: null, formaPagamento: "BOLETO", parcelas: DUPS, parcelasNf: DUPS, valorNota: 1749.3,
  pagamentosNf: [{ tPag: "15", descricao: "Boleto bancário", valor: 1749.3, aPrazo: true }], padrao: { categoriaId: null, centroCustoId: null }, hoje: "2026-10-20",
};
const FIN_CORPO = { categoriaId: null, centroCustoId: null, formaPagamento: "BOLETO", gerarFinanceiro: true, parcelas: null };
const props = (extra: Record<string, unknown> = {}) => ({
  notaId: "n1", itens: ITENS, pedidos: [{ id: "ped1", numero: "PC-0312" }], podeLancar: true, financeiro: FIN,
  ...extra,
}) as any;
const botao = (t: string) => [...caixa.querySelectorAll("button")].find((b) => b.textContent?.trim().endsWith(t)) as HTMLButtonElement;

describe("conciliação (de-para)", () => {
  it("aprendido já vinculado; busca + escolhe; cria novo; unidade diferente pede o fator; lança com o corpo certo", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    await montar(createElement(ConciliacaoNota, props()));
    expect($("[data-vinculados]")!.textContent).toBe("1");
    expect($('[data-item="1"] [data-aprendido]')).not.toBeNull();
    expect(($('[data-fator-item="1"]') as HTMLInputElement).disabled).toBe(true); // UN × un: 1, travado
    expect(($('[data-fator-item="1"]') as HTMLInputElement).value).toBe("1");
    expect(botao("Confirmar e lançar").disabled).toBe(true); // faltam 2
    // as 3 duplicatas viram 3 parcelas editáveis (vencimento e valor), como vieram na NF
    expect($$("[data-parcela]")).toHaveLength(3);
    ["2026-11-14", "2026-12-14", "2027-01-13"].forEach((v, k) => {
      expect(($(`input[name="vencimento-${k + 1}"]`) as HTMLInputElement).value).toBe(v);
      expect(($(`input[name="valor-${k + 1}"]`) as HTMLInputElement).value).toBe("583,10");
    });

    // 1 letra não busca
    const n0 = chamadas.length;
    await digitar($('[data-item="2"] [data-busca-produto]') as HTMLInputElement, "c");
    await passar(400);
    expect(chamadas.length).toBe(n0);
    // 1 dígito busca (é o código do produto)
    await digitar($('[data-item="2"] [data-busca-produto]') as HTMLInputElement, "6");
    await passar(300);
    expect(chamadas.at(-1)!.url).toBe("/api/compras/produtos?q=6");
    expect(($('[data-item="2"] [data-busca-produto]') as HTMLInputElement).placeholder).toBe("Pesquisar produto por nome ou código…");
    // item 2: busca "cap" (debounce) e escolhe o produto do cadastro
    respostas["/api/compras/produtos"] = { status: 200, corpo: { produtos: [{ ...produto("pCap", "Capacitor 35uF", "un"), saldo: 3 }] } };
    await digitar($('[data-item="2"] [data-busca-produto]') as HTMLInputElement, "cap");
    await passar(300);
    expect(chamadas.at(-1)!.url).toBe("/api/compras/produtos?q=cap");
    await clicar($('[data-opcao-produto="pCap"]'));
    expect($('[data-item="2"] [data-vinculo]')!.getAttribute("data-vinculo")).toBe("existente");
    // PC × un: o fator vem em branco e a pessoa informa (sem ele, não conta como vinculado)
    expect(($('[data-fator-item="2"]') as HTMLInputElement).value).toBe("");
    expect($('[data-item="2"] [data-falta-fator]')!.textContent).toBe("Informe quantos un vêm em 1 PC.");
    expect($("[data-vinculados]")!.textContent).toBe("1");
    await digitar($('[data-fator-item="2"]') as HTMLInputElement, "1");
    expect($('[data-item="2"] [data-entra]')!.textContent).toMatch(/Entra 10 un · custo R\$\s18,45\/un/);

    // item 3: produto novo com o nome da nota, editado
    await clicar($('[data-criar-novo="3"]'));
    const nome = $('input[name="novo-nome-3"]') as HTMLInputElement;
    expect(nome.value).toBe("TUBO COBRE 1/4");
    expect(($('input[name="novo-un-3"]') as HTMLInputElement).value).toBe("M");
    await digitar(nome, "Tubo de cobre 1/4");
    expect($("[data-vinculados]")!.textContent).toBe("3");

    // o pedido virou o campo COM BUSCA: escolher é abrir a lista e clicar
    await escolherNaBusca($("[data-pedido]"), "ped1");
    respostas["/api/compras/notas/n1/lancar"] = { status: 201, corpo: { entradas: [], contas: [] } };
    await clicar(botao("Confirmar e lançar"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/compras/notas/n1/lancar", metodo: "POST", corpo: {
      itens: [{ itemId: "i1", produtoId: "pGas", fator: 1 }, { itemId: "i2", produtoId: "pCap", fator: 1 }, { itemId: "i3", novo: { nome: "Tubo de cobre 1/4", unidade: "M" }, fator: 1 }],
      financeiro: FIN_CORPO,
      pedidoCompraId: "ped1",
    } });
    expect(avisos.lista).toEqual([["Nota lançada: entrada no estoque e conta a pagar criadas.", "sucesso"]]);
    expect($('[role="status"]')).toBeNull();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("produto parecido: um clique liga; os pedidos sugeridos são refeitos com o produto, sem salvar", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    const itens = [ITENS[0], { ...ITENS[1], unidade: "UN", parecido: produto("pCap", "Capacitor 35uF", "un") }, ITENS[2]];
    respostas["/api/compras/notas/n1/sugestoes"] = { status: 200, corpo: { automaticoId: null, sugestoes: [{ pedidoId: "ped1", numero: "PC-0312", pontos: 80, identico: false, motivos: ["Mesmo fornecedor da NF"], divergencias: ["Capacitor: a NF traz 3 un e o pedido espera 2 un"] }] } };
    await montar(createElement(ConciliacaoNota, props({ itens })));
    await passar(1000);
    const pedidas = () => chamadas.filter((c) => c.url.includes("/sugestoes"));
    expect(pedidas()).toEqual([]); // nada mudou na tela: valem as sugestões da página
    expect($('[data-item="2"] [data-vinculo]')!.getAttribute("data-vinculo")).toBe("pendente"); // só sugere, não liga sozinho
    await clicar($('[data-usar-parecido="2"]'));
    expect($('[data-item="2"] [data-vinculo]')!.getAttribute("data-vinculo")).toBe("existente");
    await passar(500);
    expect(pedidas()).toHaveLength(1);
    expect(pedidas()[0]).toMatchObject({ url: "/api/compras/notas/n1/sugestoes", metodo: "POST" });
    expect(pedidas()[0].corpo.itens[1]).toEqual({ itemId: "i2", produtoId: "pCap", fator: 1 });
    expect($('[data-sugestao-pedido="ped1"] [data-divergencias-pedido]')!.textContent).toBe("Capacitor: a NF traz 3 un e o pedido espera 2 un");
  });

  it("a conversão do XML vem preenchida para conferir, só quando a unidade é a do produto; nada é gravado sozinho e o cadastro vale antes", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    const caixaDe12 = { unidade: "CX", fatorDoXml: { unidade: "UN", fator: 12 } };
    const itens = [
      ITENS[0],
      { ...ITENS[1], ...caixaDe12, produto: produto("pCap", "Capacitor 35uF", "un") },
      { ...ITENS[2], ...caixaDe12, produto: produto("pTubo", "Tubo", "m") },
      { ...ITENS[1], ...caixaDe12, id: "i4", numeroItem: 4, produto: { ...produto("pX", "Fita", "un"), conversoes: [{ unidade: "CX", fator: 10, fornecedorId: null }] } },
    ];
    await montar(createElement(ConciliacaoNota, props({ itens })));
    const campo = (n: number) => $(`[data-fator-item="${n}"]`) as HTMLInputElement;
    expect([2, 3, 4].map((n) => campo(n).value)).toEqual(["12", "", "10"]);
    expect($('[data-item="2"] [data-fator-xml]')!.textContent).toBe("Veio do XML: confira");
    expect($('[data-item="2"] [data-entra]')!.textContent).toContain("Entra 120 un");
    expect(caixa.querySelectorAll("[data-fator-xml]")).toHaveLength(1);
    await passar(1000);
    expect(chamadas.filter((c) => c.metodo !== "GET" && !c.url.includes("/sugestoes"))).toEqual([]);
    // A pessoa corrige: vale o que ela digitou
    await digitar(campo(2), "10");
    expect($("[data-fator-xml]")).toBeNull();
    expect($('[data-item="2"] [data-entra]')!.textContent).toContain("Entra 100 un");
  });

  it("ES-04: com o Financeiro desligado, o aviso de lançada não fala em conta a pagar", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    await montar(createElement(ModulosProvider, { desligados: ["financeiro"], children: createElement(ConciliacaoNota, props({ itens: [ITENS[0]], pedidos: [] })) }));
    respostas["/api/compras/notas/n1/lancar"] = { status: 201, corpo: { entradas: [], contas: [] } };
    await clicar(botao("Confirmar e lançar"));
    expect(chamadas.at(-1)!.corpo.financeiro).toBeUndefined();
    expect(avisos.lista).toEqual([["Nota lançada: entrada no estoque registrada.", "sucesso"]]);
  });

  it("salvar rascunho parcial; 'criar para todos'; trocar volta a pendente; erro da API aparece", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    await montar(createElement(ConciliacaoNota, props()));
    respostas["/api/compras/notas/n1/conciliacao"] = { status: 200, corpo: { status: "IMPORTADA", faltam: 2 } };
    await clicar(botao("Salvar rascunho"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/compras/notas/n1/conciliacao", metodo: "PUT", corpo: { itens: [{ itemId: "i1", produtoId: "pGas", fator: 1 }], financeiro: FIN_CORPO } });
    expect(avisos.lista.at(-1)).toEqual(["Rascunho salvo. Faltam 2 itens sem produto.", "sucesso"]);
    await clicar($("[data-criar-todos]"));
    expect($$('[data-vinculo="novo"]')).toHaveLength(2);
    expect($("[data-criar-todos]")).toBeNull();
    await clicar($('[data-item="1"] button[aria-label="Trocar produto"]'));
    expect($('[data-item="1"] [data-vinculo]')!.getAttribute("data-vinculo")).toBe("pendente");
    expect(botao("Confirmar e lançar").disabled).toBe(true);
    await clicar($('[data-criar-novo="1"]'));
    nav.refresh.mockClear(); // o "Salvar rascunho" acima atualizou a página (certo); daqui em diante, não
    respostas["/api/compras/notas/n1/lancar"] = { status: 409, corpo: { erro: "Esta nota já foi lançada: o estoque e as contas não são lançados de novo." } };
    await clicar(botao("Confirmar e lançar"));
    expect($('[role="alert"]')!.textContent).toBe("Esta nota já foi lançada: o estoque e as contas não são lançados de novo.");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("sem Financeiro: lançar travado com o motivo; sem pedidos, sem o seletor", async () => {
    const { ConciliacaoNota } = await import("@/components/compras/conciliacao-nota");
    await montar(createElement(ConciliacaoNota, props({ podeLancar: false, motivoSemLancar: "Lançar gera conta a pagar: precisa de Financeiro › fluxo de caixa.", pedidos: [], itens: ITENS.map((i) => ({ ...i, produto: produto("p", "P", i.unidade) })) })));
    expect($("[data-vinculados]")!.textContent).toBe("3");
    expect(botao("Confirmar e lançar").disabled).toBe(true);
    expect($("[data-sem-lancar]")!.textContent).toContain("Financeiro › fluxo de caixa");
    expect($("[data-pedido]")).toBeNull();
    expect(botao("Salvar rascunho").disabled).toBe(false);
  });
});
