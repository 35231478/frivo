// @vitest-environment happy-dom
/**
 * Frente F (item 5): a "Nova contagem" por planilha num DOM de verdade. Dados fictícios.
 *  - "Por planilha" troca "Quem vai contar" pela planilha; "Baixar planilha" leva o local, o veículo e a categoria;
 *  - enviar o arquivo faz a prévia (produtos com quantidade, sem quantidade, linhas com erro);
 *  - "Criar inventário" só com linha válida; confirma e abre a conferência;
 *  - trocar a categoria com o arquivo escolhido refaz a prévia; "Pelo celular" continua como antes;
 *  - ?nova=1 (o "Novo inventário" do Estoque) abre a janela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace }),
  usePathname: () => "/estoque/contagens", useSearchParams: () => nav.params,
}));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => avisos.toasts.push(m), confirmar: vi.fn(async () => true) }));

let root: Root | null = null; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; form?: Record<string, string> }[];
let previaVazia = false;
/** Com a linha 5 em erro (a primeira prévia do teste); corrigida, sai */
let comErro = false;

const PREVIA = {
  produtos: 3, semQuantidade: 1,
  contadas: [{ linha: 2, produtoId: "p1", nome: "Tubo de cobre 1/4", quantidade: 8, unidade: "kg" }, { linha: 3, produtoId: "p2", nome: "Capacitor 35uF", quantidade: 6, unidade: "un" }],
  erros: [{ linha: 5, nome: "código 9", erro: "O produto de código 9 não está neste inventário (local e categoria escolhidos) ou não controla estoque." }],
};

beforeEach(() => {
  avisos.toasts = []; nav.push.mockClear(); nav.replace.mockClear(); nav.params = new URLSearchParams();
  pedidos = []; previaVazia = false; comErro = false;
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const form = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : `arquivo:${(v as File).name}`])) : undefined;
    pedidos.push({ url, metodo, form });
    let r: unknown = {}; let status = 200;
    if (url === "/api/estoque/contagens/planilha" && form?.etapa === "previa") r = { ...PREVIA, ...(previaVazia && { contadas: [] }), ...(!comErro && { erros: [] }) };
    else if (url === "/api/estoque/contagens/planilha" && form?.etapa === "confirmar") { r = { id: "c9", numero: "CNT-9", contados: 2, naoContados: 1, erros: 0 }; status = 201; }
    return new Response(JSON.stringify(r), { status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolherArquivo(nome = "inventario.xlsx") {
  const input = $<HTMLInputElement>("[data-arquivo-inventario]")!;
  const f = new File(["x"], nome);
  Object.defineProperty(input, "files", { configurable: true, value: [f] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function selecionar(nome: string, valor: string) {
  const s = $<HTMLSelectElement>(`select[name="${nome}"]`)!;
  await act(async () => { s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const planilhas = () => pedidos.filter((p) => p.url === "/api/estoque/contagens/planilha");

async function montar() {
  const { NovaContagem } = await import("@/components/estoque/contagem/nova-contagem");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(NovaContagem, {
    pessoas: [{ id: "u1", nome: "Caio" }], veiculos: [{ id: "v1", nome: "ABC1D23 · Furgão" }], categorias: [{ id: "cat-gas", nome: "Gás" }],
  })); });
  await esperar();
}

describe("Nova contagem por planilha", () => {
  it("baixar com o escopo, prévia ao enviar, criar e abrir a conferência", async () => {
    await montar();
    await clicar($("[data-nova-contagem]"));
    expect($('select[name="responsavelId"]')).toBeTruthy();
    await clicar($('[data-modo-contagem="PLANILHA"]'));
    expect($('select[name="responsavelId"]')).toBeNull();
    expect(($("[data-criar-inventario]") as HTMLButtonElement).disabled).toBe(true);

    await clicar($('[data-local="VEICULO"]'));
    expect($("[data-baixar-inventario]")!.getAttribute("aria-disabled")).toBe("true");
    await selecionar("veiculoId", "v1");
    await selecionar("categoriaProdutoId", "cat-gas");
    expect($("[data-baixar-inventario]")!.getAttribute("href")).toBe("/api/estoque/contagens/planilha/modelo?local=VEICULO&veiculoId=v1&categoriaProdutoId=cat-gas");

    comErro = true;
    await escolherArquivo();
    expect(planilhas()[0].form).toMatchObject({ etapa: "previa", local: "VEICULO", veiculoId: "v1", categoriaProdutoId: "cat-gas", arquivo: "arquivo:inventario.xlsx" });
    expect(texto($("[data-previa-resumo]"))).toBe("2 produtos com quantidade · 1 sem quantidade (ficam como não contados) · 1 linha com erro");
    expect(texto($('[data-erro-linha="5"]'))).toMatch(/^Linha 5 · código 9: O produto de código 9 não está/);

    const btn = $("[data-criar-inventario]") as HTMLButtonElement;
    // Tudo ou nada: com uma linha em erro não cria; corrigida, cria
    expect(btn.disabled).toBe(true);
    expect(texto($("[data-bloqueada]"))).toBe("Nenhuma linha entra enquanto houver erro. Corrija a planilha e envie de novo.");
    comErro = false;
    await escolherArquivo();
    expect(btn.disabled).toBe(false);
    await clicar(btn);
    expect(planilhas().at(-1)!.form).toMatchObject({ etapa: "confirmar", local: "VEICULO", veiculoId: "v1" });
    expect(avisos.toasts).toContain("Inventário CNT-9 criado com 2 produtos contados. Confira as diferenças.");
    expect(nav.push).toHaveBeenCalledWith("/estoque/contagens/c9");
  });

  it("trocar a categoria com o arquivo escolhido refaz a prévia; sem linha válida não cria", async () => {
    await montar();
    await clicar($("[data-nova-contagem]"));
    await clicar($('[data-modo-contagem="PLANILHA"]'));
    previaVazia = true;
    await escolherArquivo();
    expect(($("[data-criar-inventario]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto($("[data-previa-inventario] [role=alert]"))).toMatch(/Nenhuma linha com quantidade/);
    previaVazia = false;
    await selecionar("categoriaProdutoId", "cat-gas");
    expect(planilhas().map((p) => [p.form!.etapa, p.form!.categoriaProdutoId])).toEqual([["previa", ""], ["previa", "cat-gas"]]);
    expect(($("[data-criar-inventario]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("pelo celular continua igual (POST de abrir com quem conta)", async () => {
    await montar();
    await clicar($("[data-nova-contagem]"));
    await selecionar("responsavelId", "u1");
    await act(async () => { ($("[data-form-contagem]") as HTMLFormElement).requestSubmit(); });
    await esperar();
    const p = pedidos.find((x) => x.url === "/api/estoque/contagens");
    expect(p?.metodo).toBe("POST");
    expect(planilhas()).toHaveLength(0);
  });

  it("?nova=1 abre a janela e limpa a URL", async () => {
    nav.params = new URLSearchParams("nova=1");
    await montar();
    expect($("[data-form-contagem]")).toBeTruthy();
    expect(nav.replace).toHaveBeenCalledWith("/estoque/contagens");
  });
});

describe("Conferência de um inventário por planilha", () => {
  const DADOS = {
    id: "c9", numero: "CNT-9", planilha: true, local: "Almoxarifado", categoria: null, responsavelId: "u-g", responsavel: "Gina", situacao: "CONFERENCIA",
    observacao: null, criadoEm: "2026-12-22T12:00:00.000Z", concluidaEm: "2026-12-22T12:00:00.000Z", aprovadaEm: null, canceladaEm: null, cancelamentoMotivo: null,
    abertaPor: "Gina", aprovadaPor: null, canceladaPor: null,
    resumo: { contados: 2, naoContados: 1, iguais: 1, sobras: 0, faltas: 1, semCusto: 0, valorSobra: 0, valorFalta: -100, valorLiquido: -100 },
    diferencas: [{ id: "i1", nome: "Tubo de cobre 1/4", codigo: 1, unidade: "kg", quantidade: 8, saldoSistema: 10, diferenca: -2, valor: -100, situacao: "PENDENTE", incluido: false, recontagens: 0, aprovadoEm: null, aprovadoPor: null }],
    naoContados: [{ id: "i3", nome: "Gás R-410A", codigo: 3, recontar: false }],
  };
  it("diz que veio da planilha, sem recontar; aprovar o marcado continua", async () => {
    const { Conferencia } = await import("@/components/estoque/contagem/conferencia");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(Conferencia, { dados: DADOS as any, souQuemConta: false })); });
    await esperar();
    expect(texto($("[data-conferencia] p"))).toMatch(/Almoxarifado · por planilha, importada por Gina/);
    expect($('[data-nao-contados] input[type="checkbox"]')).toBeNull();
    await clicar($('[data-diferenca="i1"] input[type="checkbox"]'));
    expect($("[data-recontar]")).toBeNull();
    expect($("[data-aprovar-marcados]")).toBeTruthy();
  });
});

