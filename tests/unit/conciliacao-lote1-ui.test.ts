// @vitest-environment happy-dom
/**
 * Conciliação como no Conta Azul, lote 1 — a barra e os cartões (DOM de verdade):
 *  - "0 registros selecionados" à vista; o menu Selecionar lançamentos; a barra muda com a seleção;
 *  - Editar em lote preenche as linhas novas e o Conciliar em lote leva os pares e as linhas novas preenchidas;
 *  - o selo Encontramos / Quase lá, os dados do lançamento encontrado, Editar e Desvincular no rodapé;
 *  - o raio some quando a pessoa muda o campo; o cliente é opcional.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { CandidatoFrivo } from "@/lib/financeiro/conciliacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(""),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const perms = (contasReceber = true): Permissoes => {
  const p = permissoesTotais();
  p.financeiro.contasReceber = contasReceber;
  return p;
};

const candidato = (o: Partial<CandidatoFrivo>): CandidatoFrivo => ({
  chave: "cr:x", origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: "2026-12-05", valor: 100, descricao: "Serviço R-1", nome: "João", numero: "R-1", href: "/x", contaBancariaId: "c1", ...o,
});

let root: Root;
let caixa: HTMLDivElement;
const corpos: { url: string; corpo: any }[] = [];
let resposta: (url: string, metodo: string) => Response;
let AbaPendentes: typeof import("@/components/financeiro/conciliacao/aba-pendentes").AbaPendentes;
let JanelasConciliacao: typeof import("@/components/financeiro/conciliacao/janelas").JanelasConciliacao;
let PermissoesProvider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ AbaPendentes } = await import("@/components/financeiro/conciliacao/aba-pendentes"));
  ({ JanelasConciliacao } = await import("@/components/financeiro/conciliacao/janelas"));
  ({ PermissoesProvider } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  corpos.length = 0;
  avisos.toast.mockClear();
  avisos.confirmar.mockReset();
  avisos.confirmar.mockImplementation(async () => true);
  resposta = (url) => json(url.endsWith("/lote") ? { feitos: ["i1"], falhas: [] } : url.includes("categorias-financeiras") ? CADASTROS : url.includes("/api/cadastros/") ? [] : { ok: true });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    if (metodo !== "GET") corpos.push({ url: String(url), corpo: init.body ? JSON.parse(String(init.body)) : null });
    return resposta(String(url), metodo);
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const CONTA = { id: "c1", nome: "Inter", tipo: "CORRENTE", ativo: true };
const L = (id: string, valor: number, descricao: string, dia = "2026-12-05") => ({ id, dia, valor, descricao, documento: null });
const PARES = [
  { linha: L("i1", 100, "PIX JOAO"), par: candidato({ chave: "cr:x", lancamentoId: "x", categoria: "Serviços", contaNome: "Inter", jurosMulta: 0, desconto: 0 }) },
  { linha: L("i2", 100, "PIX MARIA", "2026-12-07"), par: candidato({ chave: "cr:y" }) },
  { linha: L("i3", 45, "PIX AVULSO"), par: null },
  { linha: L("i4", -6.5, "TARIFA PACOTE"), par: null },
];
const CADASTROS = [{ id: "catR", nome: "Serviços", tipo: "RECEITA", ativo: true }, { id: "catD", nome: "Tarifas", tipo: "DESPESA", ativo: true }];
const SUG = { i4: { origem: "HISTORICO" as const, descricao: null, categoriaId: "catD", contraparteId: null, centroCustoId: null } };

async function montar(p = perms(), sugestoes: any = SUG, comJuros: any = undefined, pares: any[] = PARES) {
  const aba = createElement(AbaPendentes, {
    conta: CONTA, pares, resumo: { todos: 4, recebimentos: 3, pagamentos: 1 }, sugestoes, comJuros,
    aviso: null, importou: true, hoje: "2026-12-10", contas: [CONTA, { ...CONTA, id: "c2", nome: "Caixinha" }],
  });
  const janelas = createElement(JanelasConciliacao, { conta: CONTA, mes: "2026-12", preferencias: { exata: true, aproximada: true, conciliarExata: false, conciliarAproximada: false }, children: aba as ReactNode });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: p, children: janelas })); });
  await esperar();
}
const clicar = async (sel: string) => { await act(async () => { $<HTMLButtonElement>(sel)!.click(); }); await esperar(); };
const digitar = async (sel: string, v: string) => {
  await act(async () => { const el = $<HTMLInputElement>(sel)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const selecao = () => $("[data-texto-selecao]")!.textContent;
const marcados = () => [...document.querySelectorAll<HTMLInputElement>("[data-selecionar]")].filter((x) => x.checked).map((x) => x.dataset.selecionar);

describe("a barra de seleção", () => {
  it("sempre à vista; o menu escolhe por grau e Remover seleção limpa", async () => {
    await montar();
    expect(selecao()).toBe("0 registros selecionados");
    expect($("[data-barra-lote]")!.className).not.toContain("bg-primary-50");
    await clicar("[data-selecionar-menu]"); await clicar("[data-item='selecao-QUASE_LA']");
    expect(marcados()).toEqual(["i2"]);
    expect(selecao()).toBe("1 recebimento selecionado");
    expect($("[data-barra-lote]")!.className).toContain("bg-primary-50");
    await clicar("[data-selecionar-menu]"); await clicar("[data-item='selecao-SEM_LANCAMENTO']");
    expect(marcados()).toEqual(["i3", "i4"]);
    await clicar("[data-selecionar-menu]"); await clicar("[data-item='selecao-remover']");
    expect(selecao()).toBe("0 registros selecionados");
  });

  it("Conciliar em lote leva os pares e a linha nova já preenchida; a sem categoria fica de fora e é dita", async () => {
    await montar();
    await clicar("[data-selecionar-todos]");
    await clicar("[data-lote-conciliar]");
    expect(corpos.at(-1)).toEqual({ url: "/api/financeiro/conciliacao/lote", corpo: { pares: [
      { itemId: "i1", chave: "cr:x" },
      { itemId: "i4", novo: { descricao: "Tarifa pacote", categoriaId: "catD", contraparteId: null, centroCustoId: null } },
      { itemId: "i2", chave: "cr:y" },
    ] } });
    expect(avisos.toast.mock.calls.some(([m]) => String(m).startsWith("1 lançamento ficou de fora"))).toBe(true);
  });

  it("Editar em lote: Aplicar (N) preenche só as linhas sem lançamento encontrado", async () => {
    await montar();
    await clicar("[data-selecionar-todos]");
    await clicar("[data-lote-editar]");
    expect($("[data-editar-lote]")!.textContent).toContain("Recebimentos (1)");
    expect($("[data-editar-lote]")!.textContent).toContain("Pagamentos (1)");
    expect($("[data-lote-com-par]")!.textContent).toBe("2 selecionados já têm lançamento encontrado e não mudam.");
    expect($<HTMLButtonElement>("[data-aplicar-lote]")!.textContent).toBe("Aplicar (2)");
    expect($<HTMLButtonElement>("[data-aplicar-lote]")!.disabled).toBe(true);
    await digitar("[data-lote-descricao]", "Acerto de dezembro");
    await clicar("[data-aplicar-lote]");
    for (const i of ["i3", "i4"]) expect($<HTMLInputElement>(`[data-par=${i}] [data-campo-conc=descricao]`)!.value).toBe("Acerto de dezembro");
    expect(corpos).toEqual([]); // nada grava antes do Conciliar
  });

  it("sem Contas a receber: o lote leva só o que a pessoa pode", async () => {
    await montar(perms(false));
    await clicar("[data-selecionar-todos]");
    await clicar("[data-lote-conciliar]");
    expect(corpos.at(-1)!.corpo.pares.map((x: any) => x.itemId)).toEqual(["i4"]);
  });
});

describe("Criar regra na linha", () => {
  it("abre o formulário das Automações já preenchido e salvar fecha a janela", async () => {
    resposta = (url) => (url.endsWith("/automacoes") ? json({ id: "a1" }, 201) : json(url.includes("categorias-financeiras") ? CADASTROS : []));
    await montar();
    await clicar("[data-par='i4'] [data-criar-regra]");
    expect($("[data-regra-da-linha] [data-form-automacao]")).not.toBeNull();
    await clicar("[data-salvar-automacao]");
    expect(corpos).toEqual([{ url: "/api/financeiro/conciliacao/automacoes", corpo: {
      nome: "Tarifa pacote", tipo: "DESPESA", condicoes: [{ campo: "DESCRICAO", operador: "CONTEM", valor: "TARIFA PACOTE" }],
      descricao: null, categoriaId: "catD", contraparteId: null, centroCustoId: null, conciliar: true, ativo: true,
    } }]);
    expect($("[data-regra-da-linha]")).toBeNull();
    // Só a linha sem lançamento encontrado tem o botão
    expect($("[data-par='i1'] [data-criar-regra]")).toBeNull();
  });
});

describe("os cartões", () => {
  it("o selo e os dados do lançamento encontrado; Editar só com o lançamento e o poder de lançar", async () => {
    await montar();
    expect($("[data-par=i1] [data-selo-grau]")!.textContent).toBe("Encontramos");
    expect($("[data-par=i2] [data-selo-grau]")!.textContent).toBe("Quase lá");
    expect($("[data-par=i3] [data-selo-grau]")).toBeNull();
    const dados = $("[data-par=i1] [data-dados-encontrado]")!.textContent!;
    for (const t of ["Cliente", "João", "Categoria", "Serviços", "Juros e multa", "Desconto"]) expect(dados).toContain(t);
    expect($<HTMLButtonElement>("[data-par=i1] [data-editar-encontrado]")!.disabled).toBe(false);
    await clicar("[data-par=i1] [data-desvincular]");
    expect($("[data-par=i1] [data-lado-frivo]")!.dataset.ladoFrivo).toBe("novo");
  });

  it("o raio marca o que veio sugerido e some quando a pessoa muda", async () => {
    await montar();
    const raios = () => document.querySelectorAll("[data-par=i4] [title*='anco'], [data-par=i4] [data-sugestao=HISTORICO]").length;
    expect(raios()).toBe(2);
    // Linha 725: o raio da categoria mora dentro do campo, junto da seta (por cima dele, sobrava um vão)
    expect($("[data-par=i4] [data-busca-select] [data-sugestao=HISTORICO]")).toBeTruthy();
    await digitar("[data-par=i4] [data-campo-conc=descricao]", "Tarifa do mês");
    expect(raios()).toBe(1);
  });

  it("Novo lançamento sem cliente: Conciliar manda contraparteId nulo", async () => {
    await montar(perms(), { i3: { origem: "HISTORICO", descricao: null, categoriaId: "catR", contraparteId: null, centroCustoId: null } });
    await clicar("[data-par=i3] [data-conciliar]");
    expect(corpos.at(-1)).toEqual({ url: "/api/financeiro/conciliacao/i3/novo-lancamento", corpo: { descricao: "Pix avulso", categoriaId: "catR", contraparteId: null, centroCustoId: null } });
  });
});

describe("a linha conciliada sai na hora, sem esperar a releitura da página", () => {
  const linhas = () => [...document.querySelectorAll<HTMLElement>("[data-par]")].map((x) => x.dataset.par);
  const contador = (c: string) => $(`[data-contador='${c}']`)!.textContent;

  it("gravou: sai da lista e dos contadores; a releitura que já estava a caminho não a traz de volta, a seguinte vale", async () => {
    await montar();
    await clicar("[data-par=i1] [data-conciliar]");
    expect(linhas()).not.toContain("i1");
    expect(linhas()).toHaveLength(3);
    expect([contador("TODOS"), contador("RECEBIMENTOS"), contador("PAGAMENTOS")]).toEqual(["Todos3", "Recebimentos2", "Pagamentos1"]);
    await montar(perms(), SUG, undefined, [...PARES]);
    expect(linhas()).not.toContain("i1");
    await montar(perms(), SUG, undefined, [...PARES]); // desfeita: a conta relida depois traz a linha de novo
    expect(linhas()).toContain("i1");
    expect(contador("TODOS")).toBe("Todos4");
  });

  it("recusou: a linha fica e nada diz que conciliou", async () => {
    resposta = (url) => (url.includes("/api/financeiro/conciliacao/") ? json({ erro: "Este mês está fechado." }, 409) : json([]));
    await montar();
    await clicar("[data-par=i1] [data-conciliar]");
    expect(linhas()).toContain("i1");
    expect(contador("TODOS")).toBe("Todos4");
    expect(avisos.toast.mock.calls.map(([m]) => m)).toEqual(["Este mês está fechado."]);
  });

  it("em lote: saem só as que o servidor diz que gravou", async () => {
    await montar();
    await clicar("[data-selecionar-todos]");
    await clicar("[data-lote-conciliar]");
    expect(linhas()).not.toContain("i1");
    expect(linhas()).toEqual(expect.arrayContaining(["i2", "i3", "i4"]));
  });
});

describe("o débito que parece uma conta paga com juros", () => {
  const POLAR = candidato({ chave: "cp:z", origem: "PAGAR_ABERTA", tipo: "SAIDA", dia: "2026-12-01", valor: 6, nome: "Polar Peças", numero: "CP-9", lancamentoId: "z" });
  const JUROS = { i4: { conta: POLAR, juros: 0.5 } };

  it("mostra a conta e abre o Revisar valores com os juros; só o Conciliar de lá grava", async () => {
    await montar(perms(), {}, JUROS);
    const aviso = $("[data-par=i4] [data-com-juros='cp:z']")!;
    expect(aviso.textContent).toContain("CP-9 · Polar Peças");
    expect(aviso.textContent!.replace(/\u00a0/g, " ")).toContain("Venceu em 01/12/2026. R$ 6,00 + R$ 0,50 de juros");
    expect(document.querySelectorAll("[data-com-juros]").length).toBe(1);
    await clicar("[data-revisar-juros]");
    expect(corpos).toEqual([]);
    expect($("[data-janela-buscar='revisar']")).toBeTruthy();
    expect($<HTMLInputElement>("[data-revisar='cp:z'] [data-revisar-campo=juros]")!.value).toBe("0,50");
    await clicar("[data-buscar-conciliar]");
    expect(corpos).toHaveLength(1);
    expect(corpos[0]).toMatchObject({ url: "/api/financeiro/conciliacao/i4/conciliar", corpo: { chaves: ["cp:z"], revisoes: [{ chave: "cp:z", juros: 0.5 }] } });
  });

  it("o lote não lança a despesa de novo: a linha fica de fora, a não ser que a pessoa preencha", async () => {
    await montar(perms(), SUG, JUROS);
    await clicar("[data-selecionar-todos]"); await clicar("[data-lote-conciliar]");
    expect(corpos.at(-1)!.corpo.pares.map((x: any) => x.itemId)).toEqual(["i1", "i2"]);
    expect(avisos.toast.mock.calls.some(([m]) => String(m).includes("parece paga com juros"))).toBe(true);
    await digitar("[data-par=i4] [data-campo-conc=descricao]", "Tarifa nova");
    await clicar("[data-selecionar-todos]"); await clicar("[data-lote-conciliar]");
    expect(corpos.at(-1)!.corpo.pares.map((x: any) => x.itemId)).toEqual(["i4", "i2"]); // a i1 já saiu: o servidor confirmou no primeiro lote
  });

  it("sem o poder de lançar despesa, o botão fica travado", async () => {
    const p = perms(); p.financeiro.fluxoCaixa = false;
    await montar(p, {}, JUROS);
    expect($<HTMLButtonElement>("[data-revisar-juros]")!.disabled).toBe(true);
  });
});
