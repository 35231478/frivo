// @vitest-environment happy-dom
/**
 * R5: o orçamento que NASCE da OS no construtor de verdade (API simulada, dados fictícios):
 *  - o nome já escrito do contexto da OS (editável);
 *  - os itens do catálogo que a OS pede entram como linhas editáveis, com o quadro do motivo; o serviço com
 *    composição traz os materiais, como na busca; "Tirar as sugestões" tira de uma vez;
 *  - a unidade do "Para:" é a da OS e não se troca (sem o lápis de editar);
 *  - o orçamento comum segue como antes.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const BASE = {
  clientes: [{ id: "c1", nome: "Supermercado Bom Preço Ltda", nomeFantasia: "Bom Preço" }],
  catalogoServicos: [
    { id: "sBandeja", nome: "Troca de bandeja de condensado", descricao: null, unidade: "un", valorPadrao: 220, temMateriais: true },
    { id: "sLimpeza", nome: "Limpeza", descricao: null, unidade: "un", valorPadrao: 150, temMateriais: false },
  ],
  catalogoProdutos: [{ id: "pBandeja", nome: "Bandeja de condensado split 18000 BTU", descricao: null, unidade: "un", valorPadrao: 160 }],
  tecnicos: [], termoTemplates: [], clienteIdInicial: "c1",
  destinatarioInicial: { unidadeId: "un1", contatoClienteId: null },
};
const DA_OS = {
  osOrigem: { id: "os1", numero: "OS-2024-0002" },
  nomeInicial: "Troca de bandeja de condensado +1 · Split sala de reunião — Bom Preço",
  itensDaOs: [
    { tipo: "SERVICO", catalogoId: "sBandeja", nome: "Troca de bandeja de condensado", quantidade: 1, valorUnitario: 220, motivo: "Pedido do técnico: “Bandeja do split da sala de reunião trincada”" },
    { tipo: "PRODUTO", catalogoId: "pBandeja", nome: "Bandeja de condensado split 18000 BTU", quantidade: 2, valorUnitario: 160, motivo: "Pedido do técnico: “trocar bandeja e dreno”" },
    // item que saiu do catálogo entre a leitura e a tela: não entra
    { tipo: "SERVICO", catalogoId: "sumiu", nome: "Antigo", quantidade: 1, valorUnitario: 1, motivo: "x" },
  ],
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [() => import("@/components/forms/orcamento-form"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = {
    "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null },
    "GET /api/orcamentos/destinatario": { status: 200, corpo: { unidades: [{ id: "un1", nome: "Matriz", cidade: "São Paulo", estado: "SP" }, { id: "un2", nome: "Filial", cidade: "Santos", estado: "SP" }], contatos: [] } },
    "GET /api/orcamentos/materiais-padrao?servicoId=sBandeja": { status: 200, corpo: { materiais: [] } },
    "GET /api/orcamentos/situacao-produtos": { status: 200, corpo: { estoque: false, verCusto: false, produtos: {} } },
    "GET /api/preferencias": { status: 200, corpo: { valor: null } },
    "POST /api/orcamentos": { status: 201, corpo: { id: "o1", codigo: "ORC-1" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const linhasServico = () => $$("[aria-label='Serviços'] [data-item-linha]");
const linhasProduto = () => $$("[aria-label='Produtos'] [data-item-linha]");
const nomes = (linhas: HTMLElement[]) => linhas.map((l) => l.querySelector<HTMLInputElement>("input[aria-label='Descrição do item']")?.value ?? "");
async function montarForm(props: Record<string, unknown> = {}) {
  const { OrcamentoForm } = await import("@/components/forms/orcamento-form");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { mode: "novo", ...BASE, ...props }) })); });
  await esperar();
}

describe("o orçamento que nasce da OS", () => {
  it("abre com o nome do contexto, os itens que a OS pede (com o motivo) e a unidade da OS travada", async () => {
    await montarForm(DA_OS);
    expect($<HTMLInputElement>("input[data-nome-orcamento]")!.value).toBe(DA_OS.nomeInicial);
    expect(nomes(linhasServico())).toEqual(["Troca de bandeja de condensado"]);
    expect(nomes(linhasProduto())).toEqual(["Bandeja de condensado split 18000 BTU"]);
    expect(linhasProduto()[0].querySelector<HTMLInputElement>("[data-campo='quantidade']")!.value).toBe("2");
    const quadro = $("[data-itens-sugeridos-os]")!;
    expect(txt(quadro)).toContain("Sugerido pelo que foi visto na OS");
    expect(txt(quadro)).toContain("Pedido do técnico: “Bandeja do split da sala de reunião trincada”");
    expect($$("[data-item-sugerido-os]").map((e) => e.getAttribute("data-item-sugerido-os"))).toEqual(["sBandeja", "pBandeja"]);
    // o serviço com composição traz os materiais, como quando é escolhido na busca
    expect(chamadas.some((c) => c.url.startsWith("/api/orcamentos/materiais-padrao?servicoId=sBandeja"))).toBe(true);
    // a unidade: a da OS, sem trocar nem editar
    const unidade = $<HTMLSelectElement>("select[data-unidade-orcamento]")!;
    expect(unidade.value).toBe("un1");
    expect(unidade.disabled).toBe(true);
    expect($("[data-campo-com-edicao='unidade'] button")).toBeNull();

    // salvar leva o nome, as linhas do catálogo e a OS de origem (a marca da sugestão não vai)
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    const corpo = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")!.corpo;
    expect(corpo).toMatchObject({ nome: DA_OS.nomeInicial, osOrigemId: "os1", unidadeId: "un1" });
    expect(corpo.servicos.map((s: any) => [s.catalogoId, s.quantidade, s.valorUnitario])).toEqual([["sBandeja", 1, 220]]);
    expect(corpo.produtos.map((p: any) => [p.catalogoId, p.quantidade, p.valorUnitario])).toEqual([["pBandeja", 2, 160]]);
    expect(JSON.stringify(corpo)).not.toContain("sugeridaDaOs");
  });

  it("“Tirar as sugestões” tira de uma vez as linhas sugeridas e o quadro", async () => {
    await montarForm(DA_OS);
    await act(async () => { $("[data-tirar-sugestoes]")!.click(); });
    await esperar();
    expect(nomes(linhasServico()).join(" ")).not.toContain("Troca de bandeja");
    expect(nomes(linhasProduto()).join(" ")).not.toContain("Bandeja de condensado");
    expect($("[data-itens-sugeridos-os]")).toBeNull();
  });

  it("o orçamento comum segue como antes: nome em branco (prévia), sem quadro, unidade livre", async () => {
    await montarForm();
    expect($<HTMLInputElement>("input[data-nome-orcamento]")!.value).toBe("");
    expect($("[data-itens-sugeridos-os]")).toBeNull();
    expect($<HTMLSelectElement>("select[data-unidade-orcamento]")!.disabled).toBe(false);
  });
});
