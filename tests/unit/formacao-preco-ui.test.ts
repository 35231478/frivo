// @vitest-environment happy-dom
/**
 * Formação de preço no cadastro do serviço, num DOM de verdade com API simulada: a conta aberta com os custos da empresa;
 * o Valor de venda só muda no "Usar preço sugerido"; sem custo, em branco com o que falta; o custo dos produtos se
 * informa ali mesmo; sem ver custo de compra, nada da conta aparece nem é pedido.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const COBRE = { id: "p1", codigo: 1, nome: "Tubo de cobre", unidade: "m", uso: "MATERIAL", ativo: true };
const CABO = { id: "p2", codigo: 2, nome: "Cabo PP", unidade: "m", uso: "MATERIAL", ativo: true };
const SERVICO = { id: "s1", codigo: "INST01", nome: "Instalação split", unidade: "un", valorPadrao: 350, horasPrevistas: "3", equipePessoas: 2, visitasPrevistas: null, ativo: true, _count: { materiais: 2 } };
const MATERIAIS = [COBRE, CABO].map((p) => ({ produtoId: p.id, kitId: null, quantidade: "2", comportamento: null, produto: p, kit: null }));
const COMPLETA = { config: { margemPct: 30, impostosPct: 10, custoKm: null, custoVisita: 50, custoHora: 38, kmVisita: null }, equipe: { custoHora: null, pessoas: 0 } };
const VAZIA = { config: { margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null }, equipe: { custoHora: null, pessoas: 0 } };
let falhaCustos = false, segurar: Promise<void> | null = null;
let custos: Record<string, number>, empresa: typeof COMPLETA | typeof VAZIA;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/config/telas/servicos");
  await import("@/components/providers/permissoes-provider");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; falhaCustos = false; segurar = null; custos = { p1: 10, p2: 3 }; empresa = COMPLETA;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET"), corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const u = new URL(url, "http://localhost");
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/configuracoes/preco-custo") return json(empresa);
    if (u.pathname === "/api/estoque/custos") { await segurar; return falhaCustos ? json({ erro: "x" }, 500) : json({ custos }); }
    if (u.pathname === "/api/cadastros/produtos") return json([COBRE, CABO]);
    if (u.pathname.startsWith("/api/cadastros/produtos/")) {
      if (corpo.custoInformado === "7") return json({ erro: "Produto alterado por outra pessoa." }, 409);
      custos = { ...custos, [u.pathname.split("/").at(-1)!]: Number(corpo.custoInformado.replace(",", ".")) };
      return json({ id: "p" });
    }
    if (u.pathname === "/api/cadastros/kits-material") return json([]);
    if (u.pathname === "/api/cadastros/servicos") return json({ itens: [SERVICO], total: 1, pagina: 1, porPagina: 50, contagens: { ativos: 1, inativos: 0, todos: 1 } });
    if (u.pathname === "/api/cadastros/servicos/s1") return json({ ...SERVICO, ...corpo, materiais: MATERIAIS });
    return json({ valor: null, servicos: [], itens: [] });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const campo = (nome: string) => $<HTMLInputElement>(`[data-campo-nome="${nome}"] input`)!;
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function abrir(permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { TelaServicos } = await import("@/components/config/telas/servicos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(TelaServicos) })); });
  await esperar(); await esperar();
  await clicar($('[data-linha] button[aria-label^="Editar"]')); await esperar();
}
const gravou = () => chamadas.filter((c) => c.metodo === "PATCH");

describe("Formação de preço no serviço", () => {
  it("a conta aberta: hora, materiais, deslocamento, impostos e margem; o Valor de venda só muda ao usar o sugerido", async () => {
    await abrir();
    // 3 h × 2 × 38 = 228; cobre 2 × 10 + cabo 2 × 3 = 26; 1 visita × 50 → 304 ÷ 0,6
    expect(txt($("[data-linha-preco=HORA]"))).toContain("3 h × 2 pessoas × R$ 38,00");
    expect(txt($("[data-linha-preco=CUSTO]"))).toContain("304,00");
    expect($("[data-conta-preco]")!.getAttribute("data-preco-sugerido")).toBe("506.67");
    expect(txt($("[data-margem-atual]"))).toBe("Valor de venda atual: R$ 350,00, margem de 3,1%");
    expect(campo("valorPadrao").value).toBe("350,00");
    // Mudar o tempo refaz a conta e não mexe no preço
    await digitar(campo("horasPrevistas"), "1,5");
    expect($("[data-conta-preco]")!.getAttribute("data-preco-sugerido")).toBe("316.67");
    expect(campo("valorPadrao").value).toBe("350,00");
    await clicar($("[data-usar-preco]"));
    expect(campo("valorPadrao").value).toBe("316,67");
    expect($("[data-preco-igual]")).not.toBeNull();
    expect(gravou()).toEqual([]);
  });
  it("sem os custos da empresa: em branco, o que falta e nenhum botão de usar; o custo do produto se informa ali", async () => {
    empresa = VAZIA; custos = {};
    await abrir();
    expect(txt($("[data-valor-sugerido]"))).toBe("Em branco");
    expect($("[data-usar-preco]")).toBeNull();
    expect(txt($("[data-falta=EMPRESA]"))).toContain("Custo da hora por pessoa, Custo por visita ou por km, Margem padrão");
    expect(txt($("[data-falta=PRODUTO]"))).toContain("Custo de 2 produtos");
    await clicar($("[data-abrir-custos]"));
    await digitar($("#custo-p1"), "12,50"); await digitar($("#custo-p2"), "0");
    await clicar($("[data-salvar-custos]"));
    expect(gravou()).toEqual([]);
    expect(txt($("[data-custo-produto=p2]"))).toContain("Informe um valor maior que zero.");
    // Um grava, o outro é recusado: o que gravou sai da lista, o recusado fica com o motivo
    await digitar($("#custo-p2"), "7");
    await clicar($("[data-salvar-custos]")); await esperar();
    expect(gravou().map((c) => [c.url, c.corpo])).toEqual([["/api/cadastros/produtos/p1", { custoInformado: "12,50" }], ["/api/cadastros/produtos/p2", { custoInformado: "7" }]]);
    expect($("[data-custo-produto=p1]")).toBeNull();
    expect(txt($("[data-custo-produto=p2]"))).toContain("Produto alterado por outra pessoa.");
  });
  it("impostos em zero: o preço sai e a conta avisa que ficaram fora", async () => {
    empresa = { ...COMPLETA, config: { ...COMPLETA.config, impostosPct: 0 } };
    await abrir();
    expect(txt($("[data-conta-preco]"))).toContain("Não informados: fora do preço");
    expect($("[data-conta-preco]")!.getAttribute("data-preco-sugerido")).toBe("434.29");
  });
  it("custos carregando ou com erro nunca aparecem como sem custo", async () => {
    let soltar = () => {};
    segurar = new Promise((r) => { soltar = r; });
    await abrir();
    expect($("[data-conta-preco]")).toBeNull();
    expect(txt($("[data-formacao-preco]"))).toContain("Carregando a conta do preço");
    falhaCustos = true; soltar(); await esperar();
    expect($("[data-conta-preco]")).toBeNull();
    falhaCustos = false;
    await clicar([...$("[data-formacao-preco]")!.querySelectorAll("button")].find((b) => /Tentar/.test(txt(b))));
    expect($("[data-conta-preco]")!.getAttribute("data-preco-sugerido")).toBe("506.67");
  });
  it("sem ver custo de compra: os três campos ficam, a conta não aparece e nenhum custo é pedido", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    expect(campo("horasPrevistas").value).toBe("3");
    expect($("[data-conta-preco]")).toBeNull();
    expect(chamadas.some((c) => /preco-custo|estoque\/custos/.test(c.url))).toBe(false);
  });
});
