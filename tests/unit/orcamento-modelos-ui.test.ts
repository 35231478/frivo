// @vitest-environment happy-dom
/** Modelos de orçamento na tela: começar por um modelo, a tabela do cliente, o aviso do item sem preço e a janela. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

const MODELO = {
  id: "m1", nome: "Instalação", prazoExecucao: "5 dias úteis", garantiaServico: "90 dias", garantiaPecas: null, naoIncluso: "Obra civil", normas: [], materiaisFora: ["Fita antiga"],
  servicos: [{ catalogoId: "sInst", descricao: "Instalação", quantidade: 2, valorUnitario: 400, valorPadraoCadastro: 400, observacao: null, pavimento: null, ambiente: null, ordem: 0,
    materiais: [{ produtoId: "tubo", descricao: "Tubo", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 6, quantidadePadrao: 6, valorVendaUnit: 40, custoUnit: null, origem: "SOLTO" }] }],
  produtos: [{ catalogoId: null, descricao: "Suporte", quantidade: 1, valorUnitario: 0, observacao: null, pavimento: null, ambiente: null, ordem: 1 }],
};
const BASE = {
  mode: "novo", clientes: [{ id: "c1", nome: "Hospital" }], tecnicos: [], termoTemplates: [], issAliquota: 0, iaDisponivel: false,
  catalogoServicos: [{ id: "sInst", nome: "Instalação", descricao: null, unidade: "UN", valorPadrao: 400 }], catalogoProdutos: [],
  padroes: { validadeDias: 15, garantiaServico: "30 dias", garantiaPecas: "3 meses", naoIncluso: "", normas: [], responsavelTecnicoId: null },
};
let root: Root, chamadas: string[], rotas: Record<string, unknown>;
beforeAll(async () => { await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  chamadas = []; push.mockClear(); localStorage.clear(); sessionStorage.clear();
  rotas = { "/api/orcamentos/modelos": [{ id: "m1", nome: "Instalação", itens: 2 }], "/api/orcamentos/modelos/m1/usar": MODELO };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push(`${init.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify(rotas[url.split("?")[0]] ?? []), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const um = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const clicar = async (s: string) => { expect(um(s), s).toBeTruthy(); await act(async () => um(s)!.click()); await esperar(20); };

async function montar(Tela: any, props: object, permissoes = montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"] })) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement(Tela, { key: "t", ...props }), createElement(Avisos, { key: "a" })] } as any)); });
  await esperar(320);
}
const form = async () => (await import("@/components/forms/orcamento-form")).OrcamentoForm;
const valores = () => [...document.querySelectorAll<HTMLInputElement>('[data-campo="unitario"]')].map((e) => e.value);

describe("modelos de orçamento na tela", () => {
  it("começar por um modelo preenche itens e condições e avisa o que falta", async () => {
    await montar(await form(), BASE);
    expect(um<HTMLInputElement>("[data-garantia-servico]")!.value).toBe("30 dias");
    await clicar("[data-comecar-por-modelo]"); await clicar("[data-usar-modelo]");
    expect(um("[data-modelo-usado]")!.textContent).toContain("Instalação");
    expect(um<HTMLInputElement>("[data-garantia-servico]")!.value).toBe("90 dias");
    expect(um<HTMLInputElement>("[data-garantia-pecas]")!.value).toBe("");
    expect(valores()[0]).toMatch(/400,00/);
    expect(um("[data-modelo-sem-preco]")!.textContent).toBe("1 item sem preço no cadastro. Informe o valor.");
    expect(um("[data-modelo-material-fora]")!.textContent).toContain("Fita antiga");
  });

  it("com itens na tela, pergunta antes de trocar; Cancelar mantém", async () => {
    await montar(await form(), { ...BASE, modeloInicial: "m1" });
    expect(chamadas).toContain("GET /api/orcamentos/modelos/m1/usar");
    expect(valores()[0]).toMatch(/400,00/);
    const antes = chamadas.length;
    await clicar("[data-comecar-por-modelo]"); await clicar("[data-usar-modelo]");
    expect(document.body.textContent).toContain("Trocar os itens?");
    expect(chamadas.slice(antes).some((c) => c.includes("/usar"))).toBe(false);
  });

  it("no orçamento que já existe e na cópia, o botão não aparece", async () => {
    await montar(await form(), { ...BASE, copiaDe: { id: "o1", codigo: "ORC-1" } });
    expect(um("[data-comecar-por-modelo]")).toBeNull();
  });

  it("da lista, Usar abre o orçamento novo com o modelo; sem editar, as ações ficam apagadas", async () => {
    const { JanelaModelos } = await import("@/components/orcamento/modelos-de-orcamento");
    await montar(JanelaModelos, { onFechar: () => {} }, montarPermissoes({ orcamentos: ["visualizar", "criar"] }));
    await clicar('[data-acoes-modelo="m1"]');
    expect([...document.querySelectorAll('[role="menuitem"]')].every((b) => b.getAttribute("aria-disabled") === "true" || (b as HTMLButtonElement).disabled)).toBe(true);
    await clicar("[data-usar-modelo]");
    expect(push).toHaveBeenCalledWith("/orcamentos/novo?modelo=m1");
  });

  it("sem modelos, diz de onde eles saem", async () => {
    rotas["/api/orcamentos/modelos"] = [];
    const { JanelaModelos } = await import("@/components/orcamento/modelos-de-orcamento");
    await montar(JanelaModelos, { onFechar: () => {} });
    expect(um("[data-sem-modelos]")!.textContent).toContain("Salvar como modelo");
  });
});
