// @vitest-environment happy-dom
/**
 * Frente F (item 5): o Novo inventário via planilha num DOM de verdade. Dados fictícios.
 *  - a descrição é obrigatória; "Baixar planilha" leva o local e a categoria;
 *  - enviar o arquivo faz a prévia (produtos com quantidade, sem quantidade, linhas com erro);
 *  - Continuar só com linha válida; confirma e abre o resumo;
 *  - trocar a categoria com o arquivo escolhido refaz a prévia.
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
  const s = $<HTMLSelectElement>(`[data-campo-nome="${nome}"] select`)!;
  await act(async () => { s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const planilhas = () => pedidos.filter((p) => p.url === "/api/estoque/contagens/planilha");

const LOCAIS = [{ id: "", tipo: "ALMOXARIFADO", nome: "Almoxarifado" }, { id: "l2", tipo: "LOCAL", nome: "Filial" }, { id: "v1", tipo: "VEICULO", nome: "ABC1D23 · Furgão" }];
async function escrever(sel: string, valor: string) {
  const el = $<HTMLInputElement>(sel)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(extra: object = {}) {
  const { FormInventario } = await import("@/components/estoque/contagem/form-inventario");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(FormInventario, {
    planilha: true, locais: LOCAIS as any, pessoas: [{ id: "u1", nome: "Caio" }], categorias: [{ id: "cat-gas", nome: "Gás" }], usuarioId: "u1", ...extra,
  })); });
  await esperar();
}
const paraPlanilha = async (local = "ALMOXARIFADO:") => {
  await escrever("[data-descricao]", "Geral de dezembro");
  await selecionar("veiculoId", local);
  await clicar($("[data-continuar]"));
};

describe("Novo inventário via planilha", () => {
  it("aberto pelas Ações de um veículo, o local já vem escolhido; veículo desconhecido, o almoxarifado", async () => {
    await montar({ veiculoInicial: "v1" });
    expect($<HTMLSelectElement>('[data-campo-nome="veiculoId"] select')!.value).toBe("VEICULO:v1");
    await act(async () => root?.unmount()); caixa.remove();
    await montar({ veiculoInicial: "outro" });
    expect($<HTMLSelectElement>('[data-campo-nome="veiculoId"] select')!.value).toBe("ALMOXARIFADO:");
  });

  it("sem quem conta; baixar com o escopo, prévia ao enviar, criar e abrir o resumo", async () => {
    await montar();
    expect($('[data-campo-nome="responsavelId"]')).toBeNull();
    await clicar($("[data-continuar]")); // sem descrição não passa
    expect(document.body.textContent).toContain("Informe a descrição.");
    await paraPlanilha("VEICULO:v1");
    await selecionar("categoriaProdutoId", "cat-gas");
    expect($("[data-baixar-inventario]")!.getAttribute("href")).toBe("/api/estoque/contagens/planilha/modelo?local=VEICULO&veiculoId=v1&categoriaProdutoId=cat-gas");

    comErro = true;
    await escolherArquivo();
    expect(planilhas()[0].form).toMatchObject({ etapa: "previa", local: "VEICULO", veiculoId: "v1", categoriaProdutoId: "cat-gas", arquivo: "arquivo:inventario.xlsx" });
    expect(texto($("[data-previa-resumo]"))).toBe("2 produtos com quantidade · 1 sem quantidade (ficam como não contados) · 1 linha com erro");
    expect(texto($('[data-erro-linha="5"]'))).toMatch(/^Linha 5 · código 9: O produto de código 9 não está/);
    // Tudo ou nada: com uma linha em erro não cria; corrigida, cria
    await clicar($("[data-criar-inventario]"));
    expect(document.body.textContent).toContain("Corrija as linhas com erro e envie a planilha de novo.");
    expect(planilhas().some((p) => p.form!.etapa === "confirmar")).toBe(false);
    expect(texto($("[data-bloqueada]"))).toBe("Nenhuma linha entra enquanto houver erro. Corrija a planilha e envie de novo.");
    comErro = false;
    await escolherArquivo();
    await clicar($("[data-criar-inventario]"));
    expect(planilhas().at(-1)!.form).toMatchObject({ etapa: "confirmar", local: "VEICULO", veiculoId: "v1", descricao: "Geral de dezembro", dataInventario: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(nav.replace).toHaveBeenCalledWith("/estoque/contagens/c9");
  });

  it("trocar a categoria com o arquivo escolhido refaz a prévia; sem linha válida não cria", async () => {
    await montar();
    await paraPlanilha();
    previaVazia = true;
    await escolherArquivo();
    await clicar($("[data-criar-inventario]"));
    expect(document.body.textContent).toContain("Envie a planilha com as quantidades.");
    expect(texto($("[data-previa-inventario] [role=alert]"))).toMatch(/Nenhuma linha com quantidade/);
    previaVazia = false;
    await selecionar("categoriaProdutoId", "cat-gas");
    expect(planilhas().map((p) => [p.form!.etapa, p.form!.categoriaProdutoId])).toEqual([["previa", ""], ["previa", "cat-gas"]]);
  });
});

describe("Resumo de um inventário por planilha", () => {
  const DADOS = {
    id: "c9", numero: "CNT-9", planilha: true, local: "Almoxarifado", categoria: null, responsavelId: "u-g", responsavel: "Gina", situacao: "CONFERENCIA",
    observacao: null, criadoEm: "2026-12-22T12:00:00.000Z", concluidaEm: "2026-12-22T12:00:00.000Z", aprovadaEm: null, canceladaEm: null, cancelamentoMotivo: null,
    abertaPor: "Gina", aprovadaPor: null, canceladaPor: null,
    resumo: { contados: 2, naoContados: 1, iguais: 1, sobras: 0, faltas: 1, semCusto: 0, valorSobra: 0, valorFalta: -100, valorLiquido: -100 },
    linhas: [
      { id: "i1", nome: "Tubo de cobre 1/4", codigo: 1, unidade: "kg", quantidade: 8, saldoSistema: 10, diferenca: -2, valor: -100, situacao: "PENDENTE", incluido: false, recontagens: 0, aprovadoEm: null, aprovadoPor: null },
      { id: "i3", nome: "Gás R-410A", codigo: 3, unidade: "kg", quantidade: null, saldoSistema: null, diferenca: null, valor: null, situacao: "PENDENTE", incluido: false, recontagens: 0, aprovadoEm: null, aprovadoPor: null },
    ], comAprovacao: true,
  };
  it("diz que veio da planilha, sem recontar; aprovar o marcado continua", async () => {
    const { Conferencia } = await import("@/components/estoque/contagem/conferencia");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(Conferencia, { dados: DADOS as any, souQuemConta: false })); });
    await esperar();
    expect(texto($("[data-conferencia]"))).toMatch(/Por planilha, importada por Gina/);
    expect($('[data-linha="i3"] input[type="checkbox"]')).toBeNull();
    await clicar($('[data-diferenca="i1"] input[type="checkbox"]'));
    expect($("[data-recontar]")).toBeNull();
    expect($("[data-aprovar-marcados]")).toBeTruthy();
  });
});

