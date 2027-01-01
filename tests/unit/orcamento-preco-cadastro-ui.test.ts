// @vitest-environment happy-dom
/**
 * "Salvar no cadastro" do preço digitado no orçamento (decisão de 01/01/2027): aparece só no preço digitado agora, só para
 * quem edita o preço no cadastro, e nada é gravado lá sem o clique.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { precoParaOCadastro } from "@/lib/orcamentos/preco-cadastro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1/editar", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const INICIAL = {
  id: "o1", nome: "Climatização", codigo: "ORC-0001", clienteId: "c1", tipo: "SERVICO", descricao: null, observacao: null,
  validadeEm: null, prazoExecucao: null, formaPagamento: null, garantiaServico: null, garantiaPecas: null, naoIncluso: null, normas: [],
  unidadeId: null, contatoClienteId: null, descontoServicos: 0, tipoDescontoServicos: "VALOR", descontoProdutos: 0, tipoDescontoProdutos: "VALOR",
  issAliquota: 0, proposta: {},
  servicos: [{ id: "s1", catalogoId: "sInst", descricao: "Instalação", quantidade: 1, valorUnitario: 400, valorTotal: 400, observacao: null, valorManual: false }],
  produtos: [{ id: "p1", catalogoId: "filtro", descricao: "Filtro G4", quantidade: 4, valorUnitario: 89.9, valorTotal: 359.6, observacao: null }],
  ordensServicoIds: [], osPreCarregadas: [],
};
const BASE = {
  mode: "editar",
  clientes: [{ id: "c1", nome: "Hospital" }],
  catalogoServicos: [{ id: "sInst", nome: "Instalação", descricao: null, unidade: "UN", valorPadrao: 400 }],
  catalogoProdutos: [{ id: "filtro", nome: "Filtro G4", descricao: null, unidade: "un", valorPadrao: 89.9 }],
  tecnicos: [], termoTemplates: [], issAliquota: 0, iaDisponivel: false,
  padroes: { validadeDias: 15, garantiaServico: "", garantiaPecas: "", naoIncluso: "", normas: [], responsavelTecnicoId: null },
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body && typeof init.body === "string" ? JSON.parse(init.body) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
const desmontar = () => { act(() => root?.unmount()); document.body.innerHTML = ""; };
afterEach(() => { desmontar(); vi.unstubAllGlobals(); });

const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const botoes = () => [...document.querySelectorAll("[data-salvar-no-cadastro]")] as HTMLButtonElement[];
const gravacoes = () => chamadas.filter((c) => c.metodo === "PATCH");

async function montar(permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { OrcamentoForm } = await import("@/components/forms/orcamento-form");
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OrcamentoForm as any, { ...BASE, inicial: INICIAL }) })); });
  await esperar(320);
}
async function digitar(id: string, campo: "unitario" | "total" | "quantidade", v: string) {
  const el = document.querySelector(`[data-linha="${id}"] [data-campo="${campo}"]`) as HTMLInputElement;
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const clicar = async (b: HTMLButtonElement) => { await act(async () => b.click()); await esperar(); };

const ORC = { orcamentos: ["visualizar", "criar", "editar"] } as const;
const GESTOR = () => montarPermissoes({ orcamentos: [...ORC.orcamentos], configuracoes: ["visualizar", "gerenciar"] });
const ESTOQUISTA = () => montarPermissoes({ orcamentos: [...ORC.orcamentos], estoque: ["visualizar", "cadastrarProdutos"] });
const VENDEDOR = () => montarPermissoes({ orcamentos: [...ORC.orcamentos] });

describe("precoParaOCadastro", () => {
  const l = { catalogoId: "s1", valorUnitario: 450, precoDigitado: true };
  it("só o digitado, de item do cadastro e diferente do preço de lá", () => {
    expect(precoParaOCadastro(l, 400)).toBe(450);
    expect(precoParaOCadastro(l, null)).toBe(450);
    expect(precoParaOCadastro({ ...l, valorUnitario: 400.004 }, 400)).toBeNull();
    for (const x of [{ precoDigitado: false }, { catalogoId: null }, { valorUnitario: 0 }, { origemPreco: "contrato" }, { derivada: { deServico: "x" } }]) {
      expect(precoParaOCadastro({ ...l, ...x }, 400)).toBeNull();
    }
  });
});

describe("Salvar no cadastro, no orçamento", () => {
  it("o botão só existe no preço digitado; nada vai ao cadastro sem o clique; salvo, o botão sai", async () => {
    await montar(GESTOR());
    expect(botoes()).toHaveLength(0);
    await digitar("s1", "quantidade", "2");
    expect(botoes()).toHaveLength(0);
    await digitar("s1", "unitario", "450");
    await digitar("p1", "unitario", "95,5");
    expect(botoes()).toHaveLength(2);
    expect(gravacoes()).toHaveLength(0);
    await clicar(botoes()[0]);
    expect(gravacoes()).toEqual([{ url: "/api/servicos/sInst", metodo: "PATCH", corpo: { valorPadrao: 450, antes: { valorPadrao: 400 } } }]);
    expect(botoes()).toHaveLength(1);
    await clicar(botoes()[0]);
    expect(gravacoes()[1]).toEqual({ url: "/api/produtos/filtro", metodo: "PATCH", corpo: { valorPadrao: 95.5, antes: { valorPadrao: 89.9 } } });
    expect(botoes()).toHaveLength(0);
  });

  it("recusado pelo servidor: o botão continua", async () => {
    await montar(GESTOR());
    await digitar("s1", "unitario", "450");
    respostas["PATCH /api/servicos/sInst"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar(botoes()[0]);
    expect(gravacoes()).toHaveLength(1);
    expect(botoes()).toHaveLength(1);
    expect(botoes()[0].disabled).toBe(false);
  });

  it("quem só cadastra produtos vê no produto; quem só vende não vê em nenhum", async () => {
    await montar(ESTOQUISTA());
    await digitar("s1", "unitario", "450");
    await digitar("p1", "unitario", "95");
    expect(botoes().map((b) => b.getAttribute("aria-label"))).toEqual(["Salvar no cadastro o preço de Filtro G4"]);
    desmontar();
    await montar(VENDEDOR());
    await digitar("s1", "unitario", "450");
    await digitar("p1", "unitario", "95");
    expect(botoes()).toHaveLength(0);
  });
});
