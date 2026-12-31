// @vitest-environment happy-dom
/**
 * MÊS FECHADO na tela, num DOM de verdade:
 *  - Nova receita e Nova despesa: a competência num mês fechado mostra o aviso antes de salvar, e o Salvar manda os meses
 *    que o aviso mostrou; em mês aberto, nada aparece nem vai no corpo;
 *  - o mês fechou com a tela aberta: a recusa vira o aviso, e salvar de novo grava;
 *  - Fechamento do mês: a lista do que entrou depois, com o aviso de reenviar o pacote; reaberto, some.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { fechadosDoLancamento, msgLancarEmMesFechado, type LancamentoDepois, type SituacaoDoMes } from "@/lib/financeiro/mes-fechado";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement;
let fechados: string[], recusar: object | null;
const enviados: any[] = [];
const respostas: Record<string, unknown> = {
  "/api/cadastros/contas-bancarias": [{ id: "cb1", nome: "Conta principal", ativo: true }],
  "/api/cadastros/categorias-financeiras": [{ id: "cat1", nome: "Tarifas", ativo: true }],
  "/api/tecnicos": [],
};
beforeAll(async () => {
  await Promise.all([import("@/components/providers/permissoes-provider"), import("@/components/financeiro/lancamento/form-lancamento"), import("@/components/contador/fechamento-mes")]);
}, 120_000);
beforeEach(() => {
  fechados = ["2026-11"]; recusar = null; enviados.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (init.method === "POST") {
      enviados.push(JSON.parse(String(init.body)));
      return recusar ? responder(recusar, 409) : responder({ id: "nova" }, 201);
    }
    if (url.startsWith("/api/financeiro/meses-fechados")) return responder({ meses: fechados });
    return responder(respostas[Object.keys(respostas).find((k) => url.startsWith(k)) ?? ""] ?? []);
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const aviso = () => $("[data-aviso-lancar-mes-fechado]")?.textContent ?? null;
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
/** A Nova já preenchida (Clonar), com a competência dada */
async function abrir(tipo: "receita" | "despesa", competencia: string) {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, { tipo, contaPadraoId: "cb1", copia: { contraparteId: "p1", competencia, descricao: "Peças", valor: 100, categoriaId: "cat1", vencimento: "2026-12-20", contaBancariaId: "cb1" } as any }));
}
const salvar = async () => { await act(async () => { $("[data-salvar]")!.click(); }); await esperar(); };
const NOV = "Novembro de 2026 está fechado: o resultado do mês muda. Reenvie o pacote do contador.";

describe("Nova receita e Nova despesa", () => {
  for (const tipo of ["receita", "despesa"] as const) {
    it(`${tipo}: a competência num mês fechado avisa, e o Salvar manda o mês visto`, async () => {
      await abrir(tipo, "2026-11-20");
      expect(aviso()).toBe(NOV);
      await salvar();
      expect(enviados).toHaveLength(1);
      expect(enviados[0]).toMatchObject({ dataCompetencia: "2026-11-20", mesesFechadosVistos: ["2026-11"] });
    });
  }
  it("em mês aberto não há aviso nem campo a mais", async () => {
    await abrir("despesa", "2026-12-01");
    expect(aviso()).toBeNull();
    await salvar();
    expect(enviados[0]).not.toHaveProperty("mesesFechadosVistos");
  });
  it("o mês fechou com a tela aberta: o aviso aparece e salvar de novo grava", async () => {
    fechados = [];
    await abrir("despesa", "2026-11-20");
    recusar = { erro: "x", codigo: "MES_FECHADO", meses: ["2026-11"], lancamento: true };
    await salvar();
    expect(aviso()).toBe(NOV);
    expect(document.body.textContent).toContain("O mês foi fechado. Confira o aviso e salve de novo.");
    recusar = null;
    await salvar();
    expect(enviados[1].mesesFechadosVistos).toEqual(["2026-11"]);
  });
});

it("os meses do aviso: só os fechados, em ordem, com o plural", () => {
  expect(fechadosDoLancamento(["2026-11-20", "2026-10-20", "2026-12-20", null], ["2026-11", "2026-10", "2026-09"])).toEqual(["2026-10", "2026-11"]);
  expect(msgLancarEmMesFechado(["2026-11", "2026-10"])).toBe("Meses fechados: Outubro de 2026, Novembro de 2026. O resultado deles muda. Reenvie os pacotes do contador.");
});

describe("Fechamento do mês", () => {
  const FECHADO: SituacaoDoMes = { mes: "2026-11", fechado: true, historico: [{ acao: "FECHAR", em: "2026-12-05T13:00:00.000Z", quem: "Helena" }] };
  const lancado = (id: string, tipo: LancamentoDepois["tipo"], valor: number): LancamentoDepois => ({ id, tipo, valor, numero: `N-${id}`, descricao: `Conta ${id}`, pessoa: "Loja Exemplo", em: "2026-12-08T13:00:00.000Z", quem: "Ana", href: `/x/${id}` });
  const abrirFechamento = async (depois: LancamentoDepois[], situacao = FECHADO) => {
    const { FechamentoMes } = await import("@/components/contador/fechamento-mes");
    await montar(createElement(FechamentoMes, { meses: [{ valor: "2026-11", rotulo: "Novembro de 2026" }], padrao: "2026-11", inicial: { mes: "2026-11", avisos: [], situacao, depois }, podeFechar: true, mesDeHoje: "2026-12" }));
  };
  it("mostra o que entrou depois, com os totais e o aviso", async () => {
    await abrirFechamento([lancado("1", "RECEITA", 1000.5), lancado("2", "DESPESA", 200.25), lancado("3", "DESPESA", 0.1)]);
    const t = $("[data-entrou-depois]")!.textContent!.replace(/\s+/g, " ");
    expect(t).toContain("Lançado depois do fechamento (3)");
    expect(t).toContain("O resultado de Novembro de 2026 mudou. Reenvie o pacote do contador.");
    expect($("[data-totais-depois]")!.textContent!.replace(/\s+/g, " ")).toBe("Receitas: R$ 1.000,50 · Despesas: R$ 200,35");
    expect(document.querySelectorAll("[data-lancado-depois]")).toHaveLength(3);
    expect($("[data-lancado-depois='1'] a")!.getAttribute("href")).toBe("/x/1");
  });
  it("sem lançamento novo, ou com o mês aberto, a lista não aparece", async () => {
    await abrirFechamento([]);
    expect($("[data-entrou-depois]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await abrirFechamento([lancado("1", "RECEITA", 10)], { ...FECHADO, fechado: false });
    expect($("[data-entrou-depois]")).toBeNull();
  });
});
