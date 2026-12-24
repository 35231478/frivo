// @vitest-environment happy-dom
/**
 * Nova movimentação, Movimentações manuais e o menu Ações do produto num DOM de verdade, com a API simulada:
 *  - duas etapas (Dados, Produtos), com vários produtos numa gravação só, e o que cada tipo pede;
 *  - recusa do servidor: o que foi digitado fica, sem aviso de sucesso;
 *  - lista: Detalhes, Editar e Excluir; quem só vê tem só Detalhes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LinhaManual } from "@/lib/estoque/movimentacoes-lista-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rota = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: rota.push, refresh: rota.refresh, replace: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/estoque/movimentacoes", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], confirmar: vi.fn(async (_o?: any) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); }, confirmar: avisos.confirmar,
}));

const LOCAIS = [
  { id: "l1", nome: "Almoxarifado", tipo: "LOCAL" as const, principal: true, padrao: true, ativo: true, descricao: null },
  { id: "l2", nome: "Filial", tipo: "LOCAL" as const, principal: false, padrao: false, ativo: true, descricao: null },
];
const PRODUTOS = [{ id: "gas", nome: "Gás R410A", unidade: "kg", ativo: true }, { id: "fita", nome: "Fita", unidade: "un", ativo: true }];
let root: Root, caixa: HTMLDivElement;
let gravacao: { status: number; corpo: unknown };
const enviados: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  avisos.lista.length = 0; enviados.length = 0; avisos.confirmar.mockClear(); rota.push.mockClear(); rota.refresh.mockClear();
  gravacao = { status: 201, corpo: { produtos: 1, avisos: [] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (metodo === "GET" && url.startsWith("/api/cadastros/produtos")) return json(PRODUTOS);
    if (metodo === "GET" && /\/api\/estoque\/\w+\/locais/.test(url)) return json({ unidade: "kg", controlaEstoque: true, locais: [{ localId: "l1", quantidade: 6 }, { localId: "l2", quantidade: 0 }], custoMedio: 50 });
    enviados.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    return json(gravacao.corpo, gravacao.status);
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const texto = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function mudar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  const p = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(p.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar();
}
async function montarForm(props: Record<string, unknown> = {}) {
  const { FormMovimentacao } = await import("@/components/estoque/form-movimentacao");
  await act(async () => { root.render(createElement(FormMovimentacao, { locais: LOCAIS, veCusto: true, ...props } as any)); });
  await esperar();
}
describe("Transferência com um local só", () => {
  it("diz onde criar outro local e onde o veículo entra, com os dois links", async () => {
    await montarForm({ locais: LOCAIS.slice(0, 1), tipoInicial: "TRANSFERENCIA" });
    const aviso = $("[data-um-local]")!;
    expect(aviso.textContent!.replace(/\s+/g, " ").trim()).toBe("Só há um local de estoque. Outro se cria em Locais de estoque; os veículos entram em Conferência e estoque.");
    expect([...aviso.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/configuracoes/locais-estoque", expect.stringMatching(/^\/configuracoes\?aba=.+&secao=materiais-campo$/)]);
  });
});
const quantidade = (n = 0) => $(`[data-linha-produto="${n}"] [data-campo="quantidade"]`);

describe("Nova movimentação", () => {
  it("entrada: Dados, depois Produtos; Salvar envia o local, o produto e o custo, e volta para a lista com o aviso", async () => {
    await montarForm({ produtoInicial: "gas" });
    expect($("[data-etapa-dados]")).toBeTruthy();
    expect($("[data-etapa-produtos]")).toBeNull();
    expect($<HTMLSelectElement>("[data-local]")!.value).toBe("l1");
    await clicar($("[data-avancar]"));
    expect($("[data-resumo-dados]")!.textContent).toContain("Almoxarifado");
    expect($("[data-saldo-local]")!.textContent).toContain("6");
    await mudar(quantidade(), "2,5");
    await clicar($("[data-salvar-movimentacao]"));
    // Sem mexer na data, ela não vai: vale a hora em que foi salva
    expect(enviados).toEqual([{ url: "/api/estoque/movimentacoes", metodo: "POST", corpo: { tipo: "ENTRADA", localId: "l1", observacao: null, itens: [{ produtoId: "gas", quantidade: 2.5 }] } }]);
    expect(avisos.lista).toEqual([["Entrada lançada", "sucesso"]]);
    expect(rota.push).toHaveBeenCalledWith("/estoque/movimentacoes");
  });

  it("vários produtos: Adicionar produto põe outra linha; sem produto ou sem quantidade, não envia", async () => {
    await montarForm({ produtoInicial: "gas" });
    await clicar($("[data-avancar]"));
    await clicar($("[data-adicionar-produto]"));
    expect($$("[data-linha-produto]")).toHaveLength(2);
    await clicar($("[data-salvar-movimentacao]"));
    expect(enviados).toEqual([]);
    expect(texto()).toContain("Informe a quantidade.");
    // A linha em branco no fim não conta (o Tab da última linha cria uma); com a quantidade e sem o produto, conta
    expect(texto()).not.toContain("Escolha o produto.");
    await mudar(quantidade(1), "3");
    await clicar($("[data-salvar-movimentacao]"));
    expect(enviados).toEqual([]);
    expect(texto()).toContain("Escolha o produto.");
  });

  it("saída sem motivo e transferência sem destino não passam da primeira etapa", async () => {
    await montarForm({ tipoInicial: "SAIDA", produtoInicial: "gas" });
    await clicar($("[data-avancar]"));
    expect($("[data-etapa-produtos]")).toBeNull();
    expect(texto()).toContain("Informe o motivo.");
    await mudar($("[data-tipo-movimentacao]"), "TRANSFERENCIA");
    await clicar($("[data-avancar]"));
    expect(texto()).toContain("Escolha o local de entrada.");
    await mudar($("[data-para-local]"), "l2");
    await clicar($("[data-avancar]"));
    await mudar(quantidade(), "2");
    await clicar($("[data-salvar-movimentacao]"));
    expect(enviados[0].corpo).toEqual({ tipo: "TRANSFERENCIA", localId: "l1", paraLocalId: "l2", observacao: null, itens: [{ produtoId: "gas", quantidade: 2 }] });
  });

  it("recusa do servidor: o motivo aparece, o que foi digitado fica e não há aviso de sucesso", async () => {
    gravacao = { status: 400, corpo: { erro: "Gás R410A: Almoxarifado tem 6 kg e a saída é de 9 kg." } };
    await montarForm({ tipoInicial: "SAIDA", produtoInicial: "gas" });
    await mudar($("textarea[data-observacao], [data-observacao] textarea"), "Vazou");
    await clicar($("[data-avancar]"));
    await mudar(quantidade(), "9");
    await clicar($("[data-salvar-movimentacao]"));
    expect(texto()).toContain("Almoxarifado tem 6 kg e a saída é de 9 kg.");
    expect((quantidade() as HTMLInputElement).value).toBe("9");
    expect(avisos.lista).toEqual([]);
    expect(rota.push).not.toHaveBeenCalled();
  });

  it("quem não vê custo não tem o ajuste de custo médio nem o custo da entrada", async () => {
    await montarForm({ produtoInicial: "gas", veCusto: false });
    expect([...$<HTMLSelectElement>("[data-tipo-movimentacao]")!.options].map((o) => o.value)).toEqual(["ENTRADA", "SAIDA", "TRANSFERENCIA", "AJUSTE"]);
    await clicar($("[data-avancar]"));
    expect($('[data-campo="custo"]')).toBeNull();
  });

  it("editar: uma página só, tipo e produto fixos, PUT com o que mudou", async () => {
    gravacao = { status: 200, corpo: { ok: true } };
    await montarForm({ edicao: { id: "mov_1", tipo: "ENTRADA", dia: "2026-12-20", hora: "10:00", localId: "l1", paraLocalId: null, observacao: "", quantidade: 3, custo: 40, produto: { id: "gas", nome: "Gás R410A", codigo: 1, unidade: "kg" } } });
    expect($<HTMLSelectElement>("[data-tipo-movimentacao]")!.disabled).toBe(true);
    await mudar(quantidade(), "5");
    await clicar($("[data-salvar-movimentacao]"));
    expect(enviados).toEqual([{ url: "/api/estoque/movimentacoes/mov_1", metodo: "PUT", corpo: { tipo: "ENTRADA", localId: "l1", observacao: null, quantidade: 5, custo: 40 } }]);
    expect(avisos.lista).toEqual([["Movimentação alterada", "sucesso"]]);
  });
});

const linha = (p: Partial<LinhaManual>): LinhaManual => ({
  id: "mov_1", tipo: "ENTRADA", data: new Date("2026-12-20T13:00:00Z"), produtoId: "gas", produto: "Gás R410A", unidade: "kg", quantidade: 3, custo: 40, local: "Almoxarifado", paraLocal: null, observacao: null, por: "Ana", ...p,
} as LinhaManual);
const itens = () => $$("[data-menu-acoes] [data-item]").map((e) => e.getAttribute("data-item"));

describe("Movimentações manuais", () => {
  async function montar(linhas: LinhaManual[], podeLancar = true) {
    const { MovimentacoesManuais } = await import("@/components/estoque/movimentacoes-manuais");
    const { lerPeriodo } = await import("@/lib/periodo") as any;
    const periodo = lerPeriodo ? lerPeriodo({ periodo: "todos" }) : { tipo: "todos", rotulo: "Todo o período", de: null, ate: null };
    await act(async () => { root.render(createElement(MovimentacoesManuais, {
      linhas, contagem: { entradas: 1, saidas: 0, transferencias: 0, custo: 0, todos: linhas.length }, aba: "todos", total: linhas.length, pagina: 1, porPagina: 25,
      periodo, q: "", produtoId: "", locais: LOCAIS, podeLancar, veCusto: true,
    } as any)); });
    await esperar();
  }
  const abrirMenu = () => clicar($("[data-tabela-planilha] tbody [aria-haspopup='menu']"));

  it("Ações: Detalhes, Editar e Excluir; Excluir pergunta antes e atualiza a lista", async () => {
    gravacao = { status: 200, corpo: { ok: true } };
    await montar([linha({})]);
    await abrirMenu();
    expect(itens()).toEqual(["detalhes", "editar", "excluir"]);
    expect($('[data-item="editar"]')!.getAttribute("href")).toBe("/estoque/movimentacoes/mov_1/editar");
    await clicar($('[data-item="excluir"]'));
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect(enviados.filter((e) => e.url.startsWith("/api/estoque"))).toEqual([{ url: "/api/estoque/movimentacoes/mov_1", metodo: "DELETE", corpo: null }]);
    expect(rota.refresh).toHaveBeenCalled();
  });

  it("o ajuste de saldo não se edita; quem só vê tem só Detalhes", async () => {
    await montar([linha({ tipo: "AJUSTE" })]);
    await abrirMenu();
    expect(itens()).toEqual(["detalhes", "excluir"]);
    act(() => root.unmount()); document.body.innerHTML = ""; caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await montar([linha({})], false);
    await abrirMenu();
    expect(itens()).toEqual(["detalhes"]);
    expect($("[data-nova-movimentacao]")).toBeNull();
    await clicar($('[data-item="detalhes"]'));
    expect($("[data-detalhes-movimentacao]")!.textContent).toContain("Lançado porAna");
  });
});

describe("Ações do produto", () => {
  it("como no Conta Azul, com a transferência e o ajuste de saldo do Frivo; quem só vê tem o histórico", async () => {
    const { AcoesProdutoEstoque } = await import("@/components/estoque/acoes-produto");
    const montar = async (podeLancar: boolean, veCusto: boolean) => {
      await act(async () => { root.render(createElement(AcoesProdutoEstoque, { key: String(podeLancar) + veCusto, id: "gas", nome: "Gás", podeLancar, veCusto })); });
      await clicar($("[data-acoes-produto]"));
      return itens();
    };
    expect(await montar(true, true)).toEqual(["entrada", "saida", "transferencia", "custo", "ajuste", "historico"]);
    expect($('[data-item="saida"]')!.getAttribute("href")).toBe("/estoque/movimentacoes/nova?tipo=SAIDA&produto=gas");
    expect(await montar(true, false)).not.toContain("custo");
    expect(await montar(false, false)).toEqual(["historico"]);
  });
});
