// @vitest-environment happy-dom
/**
 * Conciliação como no Conta Azul, lote 2 — as telas (DOM de verdade): a Configuração da conciliação automática (as
 * chaves, a regra com condições, ordenar, as situações comuns), o aviso "N lançamentos conciliados sozinhos" com o
 * Desfazer num clique e as Movimentações por dia.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { Automacao } from "@/lib/financeiro/conciliacao";
import type { CartaoDia } from "@/lib/financeiro/movimentacoes-dia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(""),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root, caixa: HTMLDivElement, lista: Automacao[];
const corpos: { url: string; metodo: string; corpo: any }[] = [];
let resposta: (url: string) => { corpo: unknown; status?: number } | null;
let Cfg: typeof import("@/components/financeiro/conciliacao/configurar-conciliacao").ConfigurarConciliacao;
let Aviso: typeof import("@/components/financeiro/conciliacao/automaticas").AvisoAutomaticas;
let PorDia: typeof import("@/components/financeiro/conciliacao/movimentacoes-por-dia").MovimentacoesPorDia;
let Permissoes_: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;
beforeAll(async () => {
  ({ ConfigurarConciliacao: Cfg } = await import("@/components/financeiro/conciliacao/configurar-conciliacao"));
  ({ AvisoAutomaticas: Aviso } = await import("@/components/financeiro/conciliacao/automaticas"));
  ({ MovimentacoesPorDia: PorDia } = await import("@/components/financeiro/conciliacao/movimentacoes-por-dia"));
  ({ PermissoesProvider: Permissoes_ } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
beforeEach(() => {
  corpos.length = 0; lista = []; resposta = () => null;
  avisos.toast.mockClear(); refresh.mockClear(); localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo !== "GET") corpos.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = resposta(String(url)) ?? { corpo: String(url).endsWith("/automacoes") && metodo === "GET" ? { automacoes: lista } : String(url).includes("/api/cadastros/") ? [] : { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const perms = (conciliar = true): Permissoes => { const p = permissoesTotais(); p.financeiro.conciliar = conciliar; return p; };
async function montar(el: any, conciliar = true) {
  await act(async () => { root.render(createElement(Permissoes_, { permissoes: perms(conciliar), role: "OPERADOR" } as any, el)); });
  await esperar();
}
const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const qs = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: HTMLElement | null) => { await act(async () => { el!.click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};
const PREFS = { exata: true, aproximada: true, conciliarExata: false, conciliarAproximada: false };
const regra = (id: string, o: Partial<Automacao> = {}): Automacao => ({ id, tipo: "DESPESA", nome: id, texto: id, condicoes: [], ordem: 0, conciliar: false, descricao: null, categoriaId: null, contraparteId: null, centroCustoId: null, ativo: true, ...o });
const abrirCfg = (conciliar = true) => montar(createElement(Cfg, { aberto: true, onFechar: vi.fn(), preferencias: PREFS }), conciliar);

describe("Configuração da conciliação automática", () => {
  it("tela cheia, Automações primeiro; Preferências com as duas chaves de conciliar desligadas, que salvam", async () => {
    await abrirCfg();
    expect(q("[role=dialog]")!.getAttribute("aria-label")).toBe("Configuração da conciliação automática");
    expect(q("[data-tela-cheia]")).not.toBeNull();
    expect(qs("[role=tab]").map((t) => [t.textContent, t.getAttribute("aria-selected")])).toEqual([["Automações", "true"], ["Preferências", "false"]]);
    await clicar(q('[data-aba-configurar="preferencias"]'));
    const chave = (n: string) => q(`[data-chave="${n}"]`)!;
    expect(["exata", "conciliarExata", "aproximada", "conciliarAproximada"].map((n) => chave(n).getAttribute("aria-checked"))).toEqual(["true", "false", "true", "false"]);
    await clicar(chave("conciliarExata"));
    await clicar(q("[data-salvar-preferencias]"));
    expect(corpos.at(-1)).toMatchObject({ metodo: "PUT", corpo: { ...PREFS, conciliarExata: true } });
  });

  it("sem nenhuma regra, sugere três situações; a escolhida abre a regra começada", async () => {
    await abrirCfg();
    expect(qs("[data-modelo-automacao]")).toHaveLength(3);
    await clicar(q('[data-modelo-automacao="tarifa"]'));
    expect(q<HTMLInputElement>('[data-campo-automacao="nome"]')!.value).toBe("Tarifas do banco");
    expect(q<HTMLInputElement>("[data-condicao-valor]")!.value).toContain("tarifa");
  });

  it("a regra: até 10 condições, o operador segue o campo, e o que falta aparece no campo", async () => {
    await abrirCfg();
    await clicar(q("[data-nova-automacao]"));
    await clicar(q("[data-salvar-automacao]"));
    expect(qs("[data-erro-campo]").map((e) => e.dataset.erroCampo)).toEqual(["nome", "condicoes.0"]);
    await digitar(q<HTMLInputElement>('[data-campo-automacao="nome"]')!, "Posto");
    await digitar(q<HTMLInputElement>("[data-condicao-valor]")!, "posto, shell");
    await clicar(q("[data-adicionar-condicao]"));
    await digitar(qs("[data-condicao-campo]")[1] as HTMLSelectElement, "VALOR");
    expect([...(qs("[data-condicao-operador]")[1] as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["É igual a", "Maior que", "Menor que"]);
    for (let i = 0; i < 8; i++) await clicar(q("[data-adicionar-condicao]"));
    expect(q<HTMLButtonElement>("[data-adicionar-condicao]")!.disabled).toBe(true);
    for (let i = 0; i < 9; i++) await clicar(qs("[data-tirar-condicao]")[1]);
    // Criar e conciliar sozinha pede a categoria
    await clicar(q('[data-conciliar-sozinha] [role="switch"]'));
    await clicar(q("[data-salvar-automacao]"));
    expect(qs("[data-erro-campo]").map((e) => e.dataset.erroCampo)).toEqual(["categoriaId"]);
    await clicar(q('[data-conciliar-sozinha] [role="switch"]'));
    await clicar(q("[data-salvar-automacao]"));
    expect(corpos.at(-1)).toMatchObject({ metodo: "POST", corpo: { nome: "Posto", tipo: "DESPESA", conciliar: false, condicoes: [{ campo: "DESCRICAO", operador: "CONTEM", valor: "posto, shell" }] } });
  });

  it("a regra antiga aparece com a condição dela; Ordenar manda a lista inteira na ordem nova", async () => {
    lista = [regra("POSTO", { nome: null }), regra("Tarifas", { conciliar: true, condicoes: [{ campo: "DESCRICAO", operador: "COMECA", valor: "tarifa" }] })];
    await abrirCfg();
    const tabela = q("table")!.textContent!;
    expect(tabela).toContain("Descrição do banco contém POSTO");
    expect(tabela).toContain("Descrição do banco começa com tarifa");
    expect(tabela).toContain("Cria e concilia sozinha");
    await clicar(q("[data-ordenar]"));
    await clicar(qs("[data-descer]")[0]);
    await clicar(q("[data-salvar-ordem]"));
    expect(corpos.at(-1)).toMatchObject({ url: "/api/financeiro/conciliacao/automacoes/ordem", metodo: "PUT", corpo: { ids: ["Tarifas", "POSTO"] } });
  });

  it("sem Conciliar extrato, só vê", async () => {
    lista = [regra("A"), regra("B")];
    await abrirCfg(false);
    expect(q<HTMLButtonElement>("[data-nova-automacao]")!.disabled).toBe(true);
    expect(q<HTMLButtonElement>("[data-ordenar]")!.disabled).toBe(true);
  });
});

describe("o aviso das conciliações automáticas", () => {
  it("diz quantos; Desfazer num clique, sem perguntar; o que não deu aparece com o motivo", async () => {
    resposta = (u) => (u.endsWith("/automaticas/desfazer") ? { corpo: { desfeitas: 2, falhas: [{ itemId: "x", erro: "Conta em perda." }] } } : null);
    await montar(createElement(Aviso, { importacaoId: "i1", quantidade: 3 }));
    expect(q("[data-aviso-automaticas]")!.textContent).toContain("3 lançamentos conciliados sozinhos");
    await clicar(q("[data-desfazer-automaticas]"));
    expect(corpos).toEqual([{ url: "/api/financeiro/conciliacao/automaticas/desfazer", metodo: "POST", corpo: { importacaoId: "i1" } }]);
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(avisos.toast).toHaveBeenCalledWith("2 conciliações automáticas desfeitas. 1 não deu: Conta em perda.", "erro");
    expect(refresh).toHaveBeenCalled();
  });

  it("fechado, não volta para a mesma importação; volta para a próxima", async () => {
    await montar(createElement(Aviso, { importacaoId: "i1", quantidade: 1 }));
    expect(q("[data-aviso-automaticas]")!.textContent).toContain("1 lançamento conciliado sozinho");
    await clicar(q("[data-fechar-aviso]"));
    expect(q("[data-aviso-automaticas]")).toBeNull();
    await montar(createElement(Aviso, { importacaoId: "i1", quantidade: 1 }));
    expect(q("[data-aviso-automaticas]")).toBeNull();
    await montar(createElement(Aviso, { importacaoId: "i2", quantidade: 1 }));
    expect(q("[data-aviso-automaticas]")).not.toBeNull();
  });
});

describe("Movimentações por dia", () => {
  type L = { id: string; dia: string; tipo: "ENTRADA" | "SAIDA"; valor: number; descricao: string; origem: string };
  const lin = (id: string, dia: string): L => ({ id, dia, tipo: "ENTRADA", valor: 10, descricao: `Lançamento ${id}`, origem: "RECEBER" });
  const banco = (id: string, dia: string) => ({ id, dia, valor: -10, descricao: `Banco ${id}` });
  const DIAS: CartaoDia<L>[] = [
    { dia: "2026-12-01", pendentes: 0, saldoFrivo: 10, saldoBanco: 10, diferenca: 0, linhas: [{ chave: "b-1", linhas: [lin("r-1", "2026-12-01")], deFora: [], banco: banco("1", "2026-12-02"), conciliacao: "AUTOMATICA", pendente: false }] },
    { dia: "2026-12-05", pendentes: 2, saldoFrivo: 20, saldoBanco: 15, diferenca: -5, linhas: [
      { chave: "r-2", linhas: [lin("r-2", "2026-12-05")], deFora: [], banco: null, conciliacao: null, pendente: true },
      { chave: "b-3", linhas: [], deFora: [], banco: banco("3", "2026-12-05"), conciliacao: null, pendente: true },
    ] },
  ];
  const abrir = vi.fn();
  const tela = (o: object = {}) => montar(createElement(PorDia as any, {
    dias: DIAS, comBanco: true, hrefPendentes: "/pendentes", vazio: null, resumo: (l: L) => l.descricao, acoes: (l: { id: string }) => createElement("i", { "data-acoes": l.id }), aoAbrir: (l: L) => () => abrir(l.id), ...o,
  }));

  it("os dois lados, o selo de cada linha, o dia com diferença em destaque e o Conciliar da linha só do banco", async () => {
    await tela();
    expect(qs("[data-selo]").map((s) => s.textContent)).toEqual(["Automática", "Não conciliado", "Não conciliado"]);
    expect(q('[data-linha-dia="b-1"]')!.textContent).toMatch(/Lançamento r-1.*Banco 1.*No banco em 02\/12\/2026/);
    expect(q('[data-dia="2026-12-01"]')!.hasAttribute("data-diferenca")).toBe(false);
    expect(q('[data-dia="2026-12-05"] [data-valor-diferenca]')!.textContent).toMatch(/Diferença -R\$\s5,00/);
    expect(q('[data-linha-dia="b-3"] [data-ir-conciliar]')!.getAttribute("href")).toBe("/pendentes");
    expect(qs("[data-acoes]").map((a) => a.dataset.acoes)).toEqual(["r-1", "r-2"]);
    await clicar(q('[data-abrir-lancamento="r-1"]'));
    expect(abrir).toHaveBeenCalledWith("r-1");
  });

  it("a faixa filtra os dias com a contagem; cada dia, e todos, abrem e fecham", async () => {
    await tela();
    expect(qs("[data-filtro-dias]").map((b) => b.textContent)).toEqual(["Tudo2", "Dias sem pendências1", "Dias com pendências1"]);
    await clicar(q('[data-filtro-dias="COM"]'));
    expect(qs("[data-dia]").map((d) => d.dataset.dia)).toEqual(["2026-12-05"]);
    await clicar(q('[data-filtro-dias="TODOS"]'));
    await clicar(qs("[data-abrir-dia]")[0]);
    expect(qs("[data-linha-dia]").map((d) => d.dataset.linhaDia)).toEqual(["r-2", "b-3"]);
    await clicar(q("[data-fechar-dias]"));
    expect(qs("[data-linha-dia]")).toHaveLength(0);
    await clicar(q("[data-fechar-dias]"));
    expect(qs("[data-linha-dia]")).toHaveLength(3);
  });
});
