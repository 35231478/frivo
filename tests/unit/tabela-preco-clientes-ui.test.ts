// @vitest-environment happy-dom
/**
 * "Clientes desta tabela" no editor da tabela de preços (pedido do Edione, 07/12), num DOM de verdade, API simulada:
 *  - os ligados aparecem (o inativo marcado), com X para tirar;
 *  - a busca mostra quem está em outra tabela ("Hoje em …") e adicionar é um clique;
 *  - Salvar grava a tabela e depois a lista completa (PUT); sem mudança nos clientes, não chama o PUT;
 *  - tabela nova: o PUT vai para o id que o POST devolveu; se os clientes falham, salvar de novo edita a mesma tabela;
 *  - quem não edita clientes vê a lista sem X e sem busca; quem não vê clientes não vê a seção.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes/tabelas-preco", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: () => {}, confirmar: vi.fn(async () => true) }));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const cli = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({ id, nome, nomeFantasia: null, cpfCnpj: null, ativo: true, tabelaAtual: null, ...extra });
const LIGADOS = [cli("c-hosp", "Hospital Central", { tabelaAtual: { id: "tb1", nome: "Hospital" } }), cli("c-anexo", "Hospital Anexo", { ativo: false, tabelaAtual: { id: "tb1", nome: "Hospital" } })];
const BUSCA = [cli("c-hosp", "Hospital Central"), cli("c-shop", "Shopping Norte", { tabelaAtual: { id: "tb9", nome: "Contrato Shopping" } }), cli("c-sem", "Padaria Pão Quente")];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/cadastros/editores/editor-tabela-preco");
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = {
    "GET /api/cadastros/servicos": { status: 200, corpo: [] },
    "GET /api/cadastros/produtos": { status: 200, corpo: [] },
    "GET /api/cadastros/tabelas-preco/tb1": { status: 200, corpo: { id: "tb1", itens: [] } },
    "GET /api/cadastros/tabelas-preco/tb1/clientes": { status: 200, corpo: { clientes: LIGADOS } },
    "GET /api/cadastros/tabelas-preco/tb1/clientes?q=": { status: 200, corpo: { clientes: BUSCA } },
    "GET /api/cadastros/tabelas-preco/nova/clientes?q=": { status: 200, corpo: { clientes: BUSCA } },
    "PATCH /api/cadastros/tabelas-preco/": { status: 200, corpo: { id: "tb1", nome: "Hospital" } },
    "POST /api/cadastros/tabelas-preco": { status: 201, corpo: { id: "tbNova", nome: "Belma" } },
    "PUT /api/cadastros/tabelas-preco/": { status: 200, corpo: { ok: true, adicionados: 1, removidos: 0 } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas)
      .filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; document.body.style.overflow = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = (ms = 0) => act(async () => { if (ms) await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | string | null) => {
  const alvo = typeof el === "string" ? $(el) : el;
  expect(alvo, String(el)).toBeTruthy(); await act(async () => { (alvo as HTMLElement).click(); }); await esperar();
};
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo) ?? null;
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const enviados = (metodo: string, parte: string) => chamadas.filter((c) => c.metodo === metodo && c.url.includes(parte));
const ligados = () => $$("[data-cliente-tabela]").map((c) => c.getAttribute("data-cliente-tabela"));
/** Abre a busca e espera a consulta (250 ms) */
const buscar = async (q = "") => {
  const campo = $<HTMLInputElement>("[data-busca-cliente-tabela]");
  await act(async () => { campo!.focus(); campo!.dispatchEvent(new FocusEvent("focus", { bubbles: true })); });
  if (q) await digitar(campo, q);
  await esperar(300);
};

async function editor(item: Record<string, unknown> | null, permissoes: Permissoes = permissoesTotais()) {
  const [{ PermissoesProvider }, { EditorTabelaPreco }] = await Promise.all([
    import("@/components/providers/permissoes-provider"), import("@/components/cadastros/editores/editor-tabela-preco"),
  ]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(EditorTabelaPreco, { item: item as any, aberto: true, onFechar: () => {}, onSalvo: () => {} }) }));
  });
  await esperar();
}
const TB1 = { id: "tb1", nome: "Hospital", descricao: null, ativo: true };

describe("Clientes desta tabela, no editor da tabela de preços", () => {
  it("mostra os ligados (o inativo marcado) e a busca diz em que tabela o cliente está hoje", async () => {
    await editor(TB1);
    expect(texto($("[data-clientes-tabela] h5"))).toBe("Clientes desta tabela (2)");
    expect(ligados()).toEqual(["c-hosp", "c-anexo"]);
    expect(texto($("[data-cliente-tabela='c-anexo']"))).toContain("inativo");
    await buscar();
    // Quem já está na lista não aparece de novo; quem está em outra tabela diz qual
    expect($$("[data-opcao-cliente-tabela]").map((o) => o.getAttribute("data-opcao-cliente-tabela"))).toEqual(["c-shop", "c-sem"]);
    expect(texto($("[data-opcao-cliente-tabela='c-shop'] [data-tabela-atual]"))).toBe("Hoje em Contrato Shopping");
    expect($("[data-opcao-cliente-tabela='c-sem'] [data-tabela-atual]")).toBeNull();
  });

  it("adicionar e tirar, e o Salvar grava a tabela e depois a lista completa", async () => {
    await editor(TB1);
    await buscar("shop");
    expect(enviados("GET", "/clientes?q=shop")).toHaveLength(1);
    await clicar("[data-opcao-cliente-tabela='c-shop']");
    await clicar($("[data-cliente-tabela='c-hosp'] button"));
    expect(ligados()).toEqual(["c-anexo", "c-shop"]);
    await clicar(botao("Salvar"));
    const ordem = chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url}`);
    expect(ordem).toEqual(["PATCH /api/cadastros/tabelas-preco/tb1", "PUT /api/cadastros/tabelas-preco/tb1/clientes"]);
    expect(enviados("PUT", "/clientes")[0].corpo).toEqual({ clienteIds: ["c-anexo", "c-shop"], clienteIdsAntes: ["c-hosp", "c-anexo"] });
  });

  it("sem mudança nos clientes, o Salvar não chama o PUT", async () => {
    await editor(TB1);
    await clicar(botao("Salvar"));
    expect(enviados("PATCH", "/tabelas-preco/tb1")).toHaveLength(1);
    expect(enviados("PUT", "/clientes")).toHaveLength(0);
  });

  it("tabela nova: o PUT vai para o id criado; se os clientes falham, salvar de novo edita a mesma tabela", async () => {
    respostas["PUT /api/cadastros/tabelas-preco/"] = { status: 500, corpo: { erro: "falhou" } };
    await editor(null);
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Belma");
    await buscar();
    await clicar("[data-opcao-cliente-tabela='c-sem']");
    await clicar(botao("Salvar e ativar"));
    expect(enviados("POST", "/api/cadastros/tabelas-preco")).toHaveLength(1);
    expect(enviados("PUT", "/tabelas-preco/tbNova/clientes")[0].corpo).toEqual({ clienteIds: ["c-sem"] });
    expect(texto($("[role='alert']"))).toContain("Tabela salva, mas os clientes não: falhou");
    respostas["PUT /api/cadastros/tabelas-preco/"] = { status: 200, corpo: { ok: true, adicionados: 1, removidos: 0 } };
    respostas["PATCH /api/cadastros/tabelas-preco/"] = { status: 200, corpo: { id: "tbNova", nome: "Belma" } };
    await clicar(botao("Salvar e ativar"));
    expect(enviados("POST", "/api/cadastros/tabelas-preco")).toHaveLength(1); // não cria outra
    expect(enviados("PATCH", "/tabelas-preco/tbNova")).toHaveLength(1);
    expect(enviados("PUT", "/tabelas-preco/tbNova/clientes")).toHaveLength(2);
  });

  it("quem só vê clientes vê a lista sem X e sem busca; quem não vê clientes não vê a seção", async () => {
    await editor(TB1, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], clientes: ["visualizar"] }));
    expect(ligados()).toEqual(["c-hosp", "c-anexo"]);
    expect($("[data-busca-cliente-tabela]")).toBeNull();
    expect($("[data-cliente-tabela='c-hosp'] button")).toBeNull();
    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    await editor(TB1, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    expect($("[data-clientes-tabela]")).toBeNull();
    expect(enviados("GET", "/clientes")).toHaveLength(0);
  });
});
