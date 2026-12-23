// @vitest-environment happy-dom
/**
 * Rateio na tela (docs/contas-receber/proposta.md, 1.6), num DOM de verdade:
 *  - Nova receita: "Habilitar rateio" troca Categoria e Centro de custo pelo bloco; a categoria escolhida vira a 1ª
 *    linha com o valor todo; valor e % andam juntos; o total diz quanto falta; o corpo leva o rateio e a categoria e o
 *    centro da maior linha;
 *  - não fecha: Salvar marca o campo "rateio" e não envia; remover a penúltima linha desliga a chave;
 *  - mudar o valor da conta leva o rateio junto, na proporção;
 *  - "Rateio de centro de custo" divide a linha entre centros;
 *  - despesa: a chave aparece também (o contas a pagar ligou no P3);
 *  - Editar: a conta com rateio abre com as linhas; o valor novo sem mexer nas linhas não manda o rateio (o servidor
 *    redistribui); desligar manda null e a categoria escolhida;
 *  - a etiqueta da lista: "2 categorias".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CATEGORIAS = [
  { id: "serv", nome: "Serviços avulsos", cor: "#0E7490", ativo: true, tipo: "RECEITA" },
  { id: "pecas", nome: "Venda de peças", cor: "#7C3AED", ativo: true, tipo: "RECEITA" },
];
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [{ id: "manut", nome: "Manutenção", ativo: true }, { id: "obras", nome: "Obras", ativo: true }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: CATEGORIAS },
  "GET /api/escolha-cadastro?papel=cliente": { status: 200, corpo: [{ valor: "c1", nome: "Hospital Santa Luzia", tipo: "Cliente", falta: false }] },
  "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Luzia" }] },
  "POST /api/contas-receber": { status: 201, corpo: { ok: true } },
  "PUT /api/contas-receber/": { status: 200, corpo: { ok: true } },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/financeiro/lancamento/form-lancamento"),
    () => import("@/components/financeiro/conta-receber-acoes"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const sair = async (el: Element | null) => { await act(async () => { (el as HTMLElement).dispatchEvent(new FocusEvent("focusout", { bubbles: true })); (el as HTMLElement).blur(); }); await esperar(); };
const escolherEm = async (escopo: string, id: string) => { await clicar($(`${escopo} [data-busca-select]`)); await clicar($(`[data-opcao="${id}"]`)); };
const posts = () => chamadas.filter((c) => c.metodo === "POST");
const linha = (i: number) => `[data-linha-rateio="${i}"]`;
const valorLinha = (i: number) => $<HTMLInputElement>(`[data-valor-rateio="${i}"]`)!.value;
const pctLinha = (i: number) => $<HTMLInputElement>(`[data-pct-rateio="${i}"]`)!.value;
const total = () => txt($("[data-total-rateio]"));

async function novaReceita(tipo: "receita" | "despesa" = "receita") {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, { tipo, contaPadraoId: "cb1" }));
}
async function preencherReceita(valor = "1850") {
  await act(async () => { $<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')!.focus(); });
  await esperar();
  await clicar($$("[role=option]").find((o) => txt(o).includes("Hospital Santa Luzia")) ?? null);
  await digitar($('[data-campo-nome="descricao"] input'), "Manutenção e peças");
  await digitar($("[data-input-dinheiro]"), valor);
  await escolherEm('[data-campo-nome="categoriaId"]', "serv");
  await clicar($('[data-busca-select][name="centroCustoId"]'));
  await clicar($('[data-opcao="manut"]'));
}

describe("Nova receita: Habilitar rateio", () => {
  it("o bloco troca Categoria e Centro de custo; a 1ª linha vem com a categoria, o centro e o valor todo; valor e % andam juntos", async () => {
    await novaReceita();
    await preencherReceita();
    expect($("[data-rateio]")).toBeNull();
    await clicar($("[data-habilitar-rateio] input"));
    expect($("[data-rateio]")).not.toBeNull();
    expect($('[data-campo-nome="categoriaId"]')).toBeNull();
    expect($('[name="centroCustoId"]')).toBeNull();
    expect($$("[data-linha-rateio]")).toHaveLength(2);
    expect(txt($(`${linha(0)} [data-busca-select]`))).toContain("Serviços avulsos");
    expect(txt($(`${linha(0)} [data-seletor-cadastro="centros-custo"]`) ?? $(`${linha(0)}`))).toContain("Manutenção");
    expect(valorLinha(0)).toBe("1.850,00");
    expect(pctLinha(0)).toBe("100,00");
    expect(total()).toBe("Total R$ 1.850,00 de R$ 1.850,00");

    // Linha 1 com 1.200: o % acompanha; a soma não fecha até a linha 2 ter 650
    await digitar($(`[data-valor-rateio="0"]`), "1200");
    expect(pctLinha(0)).toBe("64,86");
    expect(total()).toBe("Total R$ 1.200,00 de R$ 1.850,00");
    expect($("[data-total-rateio]")!.hasAttribute("data-fecha")).toBe(false);
    await escolherEm(linha(1), "pecas");
    // % digitado na linha 2: o valor acompanha (35,14 % de 1.850 = 650,09)
    await digitar($(`[data-pct-rateio="1"]`), "35,14");
    expect(valorLinha(1)).toBe("650,09");
    await digitar($(`[data-valor-rateio="1"]`), "650");
    await sair($(`[data-pct-rateio="1"]`));
    expect(pctLinha(1)).toBe("35,14");
    expect(total()).toBe("Total R$ 1.850,00 de R$ 1.850,00");

    await clicar($("[data-salvar]"));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].corpo).toMatchObject({
      valor: 1850, categoriaId: "serv", centroCustoId: "manut",
      rateio: [
        { categoriaId: "serv", valor: 1200, percentual: 64.8649, centros: [{ centroCustoId: "manut", valor: 1200, percentual: 100 }] },
        { categoriaId: "pecas", valor: 650, percentual: 35.1351, centros: [] },
      ],
    });
  });

  it("não fecha: Salvar marca o rateio e não envia; a categoria repetida também", async () => {
    await novaReceita();
    await preencherReceita("100");
    await clicar($("[data-habilitar-rateio] input"));
    await digitar($(`[data-valor-rateio="0"]`), "60");
    await escolherEm(linha(1), "pecas");
    await digitar($(`[data-valor-rateio="1"]`), "30");
    await clicar($("[data-salvar]"));
    expect(posts()).toHaveLength(0);
    const campo = $('[data-campo-nome="rateio"]');
    expect(campo?.hasAttribute("data-campo-com-erro")).toBe(true);
    expect(txt(campo)).toMatch(/O rateio soma R\$\s?90,00: tem que ser igual ao valor da conta \(R\$\s?100,00\)/);
  });

  it("+ Adicionar categoria abre outra linha; remover a penúltima desliga a chave e a categoria dela volta ao campo", async () => {
    await novaReceita();
    await preencherReceita("100");
    await clicar($("[data-habilitar-rateio] input"));
    await clicar($("[data-adicionar-categoria]"));
    expect($$("[data-linha-rateio]")).toHaveLength(3);
    await clicar($('[data-remover-linha-rateio="2"]'));
    expect($$("[data-linha-rateio]")).toHaveLength(2);
    await clicar($('[data-remover-linha-rateio="1"]'));
    expect($("[data-rateio]")).toBeNull();
    expect($<HTMLInputElement>("[data-habilitar-rateio] input")!.checked).toBe(false);
    expect(txt($('[data-campo-nome="categoriaId"] [data-busca-select]'))).toContain("Serviços avulsos");
  });

  it("mudar o valor da conta leva o rateio junto, na proporção (sem perder centavos ao digitar)", async () => {
    await novaReceita();
    await preencherReceita("1000");
    await clicar($("[data-habilitar-rateio] input"));
    await digitar($(`[data-valor-rateio="0"]`), "600");
    await escolherEm(linha(1), "pecas");
    await digitar($(`[data-valor-rateio="1"]`), "400");
    for (const v of ["5", "50", "500"]) await digitar($("[data-input-dinheiro]"), v);
    expect([valorLinha(0), valorLinha(1)]).toEqual(["300,00", "200,00"]);
    expect(total()).toBe("Total R$ 500,00 de R$ 500,00");
  });

  it("Rateio de centro de custo: a linha dividida entre centros; o seletor da linha vira \"2 centros\"", async () => {
    await novaReceita();
    await preencherReceita("1000");
    await clicar($("[data-habilitar-rateio] input"));
    await digitar($(`[data-valor-rateio="0"]`), "600");
    await escolherEm(linha(1), "pecas");
    await digitar($(`[data-valor-rateio="1"]`), "400");
    await clicar($('[data-abrir-rateio-centros="0"]'));
    expect($("[data-rateio-centros]")).not.toBeNull();
    // Abre com o centro da linha (todo o valor) e uma linha em branco
    expect($$("[data-centro-rateio]")).toHaveLength(2);
    await digitar($('[data-valor-centro="0"]'), "450");
    await escolherEm('[data-centro-rateio="1"]', "obras");
    await digitar($('[data-pct-centro="1"]'), "20");
    expect($<HTMLInputElement>('[data-valor-centro="1"]')!.value).toBe("120,00");
    await clicar($("[data-aplicar-centros]"));
    expect(txt($("[data-erro-centros]"))).toMatch(/somam R\$\s?570,00: têm que somar o valor da linha \(R\$\s?600,00\)/);
    await digitar($('[data-valor-centro="1"]'), "150");
    await clicar($("[data-aplicar-centros]"));
    expect($("[data-rateio-centros]")).toBeNull();
    expect(txt($('[data-centros-linha="0"]'))).toBe("2 centros");
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo.rateio[0].centros).toEqual([
      { centroCustoId: "manut", valor: 450, percentual: 75 },
      { centroCustoId: "obras", valor: 150, percentual: 25 },
    ]);
  });

  it("na página (não compacto) as linhas viram colunas a partir do lg", async () => {
    await novaReceita();
    await preencherReceita();
    await clicar($("[data-habilitar-rateio] input"));
    expect($$("[data-linha-rateio]").every((l) => l.className.includes("lg:grid-cols"))).toBe(true);
  });

  it("despesa: a chave aparece também (o contas a pagar ligou no P3)", async () => {
    await novaReceita("despesa");
    expect($("[data-habilitar-rateio]")).not.toBeNull();
  });
});

describe("Editar a conta com rateio", () => {
  const conta = {
    id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção e peças", valor: 1000, dataVencimento: "2026-12-20T00:00:00.000Z",
    status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: null, email: null,
    interAtivo: true, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
    categoriaId: "serv", categoria: "Serviços avulsos", formaPagamento: null, observacao: null, centroCustoId: "manut", contaBancariaId: null, notas: [], valorRecebido: 0,
    rateio: [
      { categoriaId: "serv", categoriaNome: "Serviços avulsos", valor: 600, percentual: 60, centros: [{ centroCustoId: "manut", nome: "Manutenção", valor: 600, percentual: 100 }] },
      { categoriaId: "pecas", categoriaNome: "Venda de peças", valor: 400, percentual: 40, centros: [] },
    ],
  };
  async function editar(c: Record<string, unknown> = conta) {
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    await montar(createElement(ContaReceberAcoes, { conta: c as any, categorias: CATEGORIAS, onDetalhes: vi.fn() }));
    await clicar($("[data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="editar"]'));
  }
  const puts = () => chamadas.filter((c) => c.metodo === "PUT");

  it("abre com as linhas; o valor novo sem mexer nas linhas mostra o rateio na proporção e não manda o rateio", async () => {
    await editar();
    expect($<HTMLInputElement>("[data-editar-conta] [data-habilitar-rateio] input")!.checked).toBe(true);
    expect($$("[data-linha-rateio]")).toHaveLength(2);
    expect([valorLinha(0), valorLinha(1)]).toEqual(["600,00", "400,00"]);
    // No modal as linhas ficam empilhadas (compacto): o breakpoint lg da tela não vale para a largura do modal
    expect($$("[data-linha-rateio]").every((l) => !l.className.includes("lg:grid-cols"))).toBe(true);
    await digitar($('[data-editar-conta] input[aria-label="Valor"]'), "500");
    expect([valorLinha(0), valorLinha(1)]).toEqual(["300,00", "200,00"]);
    await clicar($("[data-salvar-conta]"));
    expect(puts()).toHaveLength(1);
    expect(puts()[0].corpo).toMatchObject({ valor: 500 });
    expect(puts()[0].corpo).not.toHaveProperty("rateio");
    expect(puts()[0].corpo).not.toHaveProperty("categoriaId");
  });

  it("mexer nas linhas manda o rateio; desligar manda null com a categoria e o centro da maior linha", async () => {
    await editar();
    await digitar($(`[data-valor-rateio="0"]`), "700");
    await digitar($(`[data-valor-rateio="1"]`), "300");
    await clicar($("[data-salvar-conta]"));
    expect(puts()[0].corpo.rateio.map((l: any) => [l.categoriaId, l.valor, l.percentual])).toEqual([["serv", 700, 70], ["pecas", 300, 30]]);

    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    await editar();
    await clicar($("[data-editar-conta] [data-habilitar-rateio] input"));
    expect($("[data-rateio]")).toBeNull();
    await clicar($("[data-salvar-conta]"));
    expect(puts()[0].corpo).toMatchObject({ rateio: null, categoriaId: "serv", centroCustoId: "manut" });
  });

  it("conta sem rateio: ligar manda as duas linhas; a categoria do corpo não vai", async () => {
    await editar({ ...conta, rateio: null });
    expect($("[data-rateio]")).toBeNull();
    await clicar($("[data-editar-conta] [data-habilitar-rateio] input"));
    expect([valorLinha(0), valorLinha(1)]).toEqual(["1.000,00", ""]);
    await digitar($(`[data-valor-rateio="0"]`), "800");
    await escolherEm(linha(1), "pecas");
    await digitar($(`[data-valor-rateio="1"]`), "200");
    await clicar($("[data-salvar-conta]"));
    expect(puts()[0].corpo.rateio.map((l: any) => [l.categoriaId, l.valor])).toEqual([["serv", 800], ["pecas", 200]]);
    expect(puts()[0].corpo).not.toHaveProperty("categoriaId");
  });
});

describe("a etiqueta da lista", () => {
  it("conta com rateio: \"2 categorias\" no lugar do nome, com as categorias no title; sem rateio, o nome", async () => {
    const { CategoriaBadge } = await import("@/components/financeiro/categoria-badge");
    const com = renderToStaticMarkup(createElement(CategoriaBadge, {
      conta: { categoriaId: "serv", rateio: [{ categoriaId: "serv", categoriaNome: "Serviços avulsos" }, { categoriaId: "pecas", categoriaNome: "Venda de peças" }] },
      categorias: CATEGORIAS, linhaUnica: true,
    }));
    expect(com).toContain('data-categoria="rateio"');
    expect(com).toContain(">2 categorias<");
    expect(com).toContain('title="Serviços avulsos · Venda de peças"');
    const sem = renderToStaticMarkup(createElement(CategoriaBadge, { conta: { categoriaId: "serv", rateio: null }, categorias: CATEGORIAS }));
    expect(sem).toContain('data-categoria="serv"');
    expect(sem).toContain("Serviços avulsos");
  });
});
