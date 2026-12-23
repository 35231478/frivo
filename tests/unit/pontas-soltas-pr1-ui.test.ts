// @vitest-environment happy-dom
/**
 * PONTAS SOLTAS DO ESCRITÓRIO (auditoria 05/12), PR 1: as telas que perdiam dado ou ficavam sem saída quando a leitura
 * falhava. DOM de verdade, API simulada, dados fictícios.
 *
 *  C2  Configurações › E-mail transacional: leitura com erro mostra a mensagem e "Tentar de novo"; o formulário com os
 *      padrões não aparece (o Salvar gravaria por cima da configuração guardada);
 *  C3  Tipo de equipamento › Checklist: leitura com erro não vira checklist vazio editável (salvar apagaria os itens);
 *  F2  Financeiro › Despesas de campo: erro na lista não vira "Nenhuma despesa esperando aprovação"; sem conexão o
 *      botão não fica preso; prévia do reembolso que falha não fica em "Calculando…" para sempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (o) => ({
  ...(await o<object>()),
  toast: (m: string) => { avisos.toasts.push(m); },
  confirmar: async () => true,
}));

type Resposta = { status: number; corpo: unknown } | "sem-conexao";
let respostas: Record<string, Resposta>;
let pedidos: { url: string; metodo: string }[];
let root: Root | undefined; let caixa: HTMLDivElement | undefined;

beforeEach(() => {
  respostas = {}; pedidos = []; avisos.toasts = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const u = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo });
    const chave = Object.keys(respostas).filter((k) => { const [m, p] = k.split(" "); return m === metodo && u.startsWith(p); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    if (r === "sem-conexao") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (sel: string) => { const el = $(sel); expect(el, sel).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(); };
const responder = (chave: string, r: Resposta) => { respostas[chave] = r; };

async function montar(elemento: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: elemento })); });
  await esperar();
}

/* ───────────────────────── C2 ───────────────────────── */

describe("C2: E-mail transacional com a leitura falhando", () => {
  const abrir = async () => {
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    await montar(createElement(EmailConfigClient));
  };

  it("erro do servidor: a mensagem dele e Tentar de novo; nada de formulário nem Salvar", async () => {
    responder("GET /api/email/config", { status: 500, corpo: { erro: "Falha ao ler a configuração." } });
    await abrir();
    expect(texto($("[data-email-config-erro]"))).toContain("Falha ao ler a configuração.");
    expect($("[data-email-config]")).toBeNull();
    expect($("[data-salvar-email]")).toBeNull();
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
  });

  it("sem conexão: avisa; Tentar de novo lê outra vez e abre o formulário com o que está guardado", async () => {
    responder("GET /api/email/config", "sem-conexao");
    await abrir();
    expect(texto($("[data-email-config-erro]"))).toContain("Sem conexão");
    responder("GET /api/email/config", { status: 200, corpo: { ativo: true, remetente: "contato@exemplo.com.br", temApiKey: true } });
    await clicar("[data-tentar-de-novo]");
    expect($("[data-email-config-erro]")).toBeNull();
    expect($("[data-email-config]")).toBeTruthy();
    expect(pedidos.filter((p) => p.url === "/api/email/config" && p.metodo === "GET")).toHaveLength(2);
  });
});

/* ───────────────────────── C3 ───────────────────────── */

describe("C3: checklist do tipo de equipamento com a leitura falhando", () => {
  const abrir = async () => {
    const { ChecklistTipo } = await import("@/components/cadastros/editores/checklist-tipo");
    await montar(createElement(ChecklistTipo, { tipoId: "te1", podeEditar: true }));
  };
  const item = (id: string, t: string) => ({ id, texto: t, tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false, unidade: null, grandeza: null, valorMin: null, valorMax: null });

  it("erro: a mensagem e Tentar de novo; sem editor, sem Adicionar item e sem Salvar", async () => {
    responder("GET /api/tipos-equipamento/te1/checklist", { status: 500, corpo: {} });
    await abrir();
    expect(texto($("[data-checklist-erro]"))).toContain("Não foi possível carregar o checklist. Tente de novo.");
    expect($("[data-checklist-tipo]")).toBeNull();
    expect($("[data-checklist-vazio]")).toBeNull();
    expect($("[data-adicionar-item]")).toBeNull();
    expect($("[data-salvar-checklist]")).toBeNull();
  });

  it("Tentar de novo lê outra vez e mostra os itens guardados", async () => {
    responder("GET /api/tipos-equipamento/te1/checklist", "sem-conexao");
    await abrir();
    expect(texto($("[data-checklist-erro]"))).toContain("Sem conexão");
    responder("GET /api/tipos-equipamento/te1/checklist", { status: 200, corpo: { itens: [item("i1", "Limpeza dos filtros")], modelos: [], tiposOs: [], sugestao: [] } });
    await clicar("[data-tentar-de-novo]");
    expect($("[data-checklist-erro]")).toBeNull();
    expect($("[data-item-checklist='1']")).toBeTruthy();
  });
});

/* ───────────────────────── F2 ───────────────────────── */

describe("F2: Despesas de campo com a leitura falhando", () => {
  const CATS = { mapa: {}, ativas: [], efetivas: {} };
  const abrir = async () => {
    responder("GET /api/despesas-campo/categorias", { status: 200, corpo: CATS });
    responder("GET /api/tecnicos", { status: 200, corpo: [] });
    const { DespesasCampoView } = await import("@/components/financeiro/despesas-campo-view");
    await montar(createElement(DespesasCampoView, { podeDecidir: true }));
  };

  it("erro na lista: a mensagem e Tentar de novo, não \"Nenhuma despesa esperando aprovação\"", async () => {
    responder("GET /api/despesas-campo?", { status: 500, corpo: { erro: "Falha ao listar." } });
    await abrir();
    expect(texto($("[data-despesas-erro]"))).toContain("Falha ao listar.");
    expect($("[data-vazio]")).toBeNull();
    responder("GET /api/despesas-campo?", { status: 200, corpo: { despesas: [] } });
    await clicar("[data-tentar-de-novo]");
    expect($("[data-despesas-erro]")).toBeNull();
    expect(texto($("[data-vazio]"))).toContain("Nenhuma despesa esperando aprovação.");
  });

  it("sem conexão na lista: avisa, sem carregando infinito", async () => {
    responder("GET /api/despesas-campo?", "sem-conexao");
    await abrir();
    expect(texto($("[data-despesas-erro]"))).toContain("Sem conexão");
    expect(document.body.querySelector(".animate-spin")).toBeNull();
  });

  it("enviar sem conexão devolve a mensagem (o botão do modal não fica preso)", async () => {
    responder("POST /api/despesas-campo/d1/aprovar", "sem-conexao");
    const { enviar } = await import("@/components/financeiro/despesas-campo-view");
    await expect(enviar("/api/despesas-campo/d1/aprovar", {})).resolves.toBe("Sem conexão. Tente de novo.");
    responder("POST /api/despesas-campo/d1/aprovar", { status: 409, corpo: { erro: "Já decidida." } });
    await expect(enviar("/api/despesas-campo/d1/aprovar", {})).resolves.toBe("Já decidida.");
  });
});
