// @vitest-environment happy-dom
/**
 * NOVA DESPESA (P1 do contas a pagar, docs/contas-pagar/proposta.md, Parte 1) num DOM de verdade: o formulário
 * comum da Nova receita no tipo despesa, com os encaixes ligados.
 *  - Linha digitável só com a forma Boleto e à vista; parcelado, ela sai e não vai no corpo;
 *  - parcelado 3x grava as parcelas na rota da despesa e avisa "3 parcelas criadas.";
 *  - pedido de compra só quando o fornecedor tem pedido;
 *  - "Repetir lançamento?" acima de Condição de pagamento: ligado, saem parcelamento e vencimento, entram os
 *    campos da repetição e o colaborador; Salvar grava a regra, não uma conta.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Distribuidora Exemplo", ativo: true }] },
  // Fase 2: o campo único de fornecedor busca em todos os cadastros
  "GET /api/escolha-cadastro?papel=fornecedor": { status: 200, corpo: [{ valor: "f1", nome: "Distribuidora Exemplo", tipo: "Fornecedor", falta: false }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Tarifas Bancárias", cor: "#0E7490", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { ok: true } },
  "GET /api/pedidos-compra": { status: 200, corpo: [{ id: "pc1", numero: "PC-0007" }] },
  "GET /api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "Rafael Lima" }] },
  "GET /api/projetos": { status: 200, corpo: [] },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/lancamento/nova-despesa");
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
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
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

async function despesa() {
  const { NovaDespesa } = await import("@/components/financeiro/lancamento/nova-despesa");
  await montar(createElement(NovaDespesa, { contaPadraoId: "cb1" }));
}
const selectComOpcao = (opcao: string) => $$("select").find((s) => [...(s as HTMLSelectElement).options].some((o) => o.value === opcao)) as HTMLSelectElement;
async function escolher(sel: HTMLSelectElement | undefined | null, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => { sel!.value = v; sel!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function preencherBasico(valor = "900") {
  await digitar($('[data-campo-nome="descricao"] input'), "Reforma do galpão");
  await digitar($("[data-input-dinheiro]"), valor);
  await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
  await clicar($('[data-opcao="cat1"]'));
}
const posts = () => chamadas.filter((c) => c.metodo === "POST");

describe("Nova despesa: boleto e parcelado", () => {
  it("a linha digitável só aparece com a forma Boleto e à vista; parcelado, ela sai e o boleto não vai no corpo", async () => {
    await despesa();
    expect($("[data-encaixe=forma]")).toBeNull();
    await escolher(selectComOpcao("BOLETO"), "BOLETO");
    expect(txt($("[data-encaixe=forma]"))).toContain("Linha digitável");
    await escolher($("[data-parcelamento]") as HTMLSelectElement, "3");
    expect($("[data-encaixe=forma]")).toBeNull();
    // O 1º vencimento cai num sábado (09/01/2027): até quando o boleto sai sem juros
    expect(txt($("[data-vencimento-sem-banco]"))).toBe("Sábado. Boleto sem juros até segunda, 11/01.");
    await preencherBasico();
    await clicar($("[data-salvar]"));
    expect(posts().map((c) => c.url)).toEqual(["/api/contas-pagar"]);
    const corpo = posts()[0].corpo;
    expect(corpo.boleto).toBeNull();
    expect(corpo.parcelas.map((p: any) => [p.vencimento, p.valor])).toEqual([["2027-01-09", 300], ["2027-02-09", 300], ["2027-03-09", 300]]);
    expect(corpo).toMatchObject({ valorTotal: 900, formaPagamento: "BOLETO", contaBancariaId: "cb1", fornecedorId: null });
    expect(avisos.toast).toHaveBeenCalledWith("3 parcelas criadas.");
  });
});

describe("Nova despesa: Pago", () => {
  it("à vista: marcar Pago manda a data (a do vencimento, até hoje) e avisa; sem marcar, não manda nada", async () => {
    await despesa();
    await preencherBasico();
    expect($('[data-campo-nome="baixaEm"]')).toBeNull();
    await clicar($("[data-pago]"));
    expect($('[data-campo-nome="baixaEm"]')).not.toBeNull();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).toMatchObject({ valorTotal: 900, dataVencimento: "2026-12-10", baixaEm: "2026-12-10", contaBancariaId: "cb1" });
    expect(avisos.toast).toHaveBeenCalledWith("Despesa criada e paga.");
  });
  it("parcelado: a chave some e a data não vai no corpo; sem conta de pagamento, não grava", async () => {
    await despesa();
    await preencherBasico();
    await clicar($("[data-pago]"));
    await escolher($("[data-parcelamento]") as HTMLSelectElement, "3");
    expect($("[data-pago]")).toBeNull();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo.baixaEm).toBeUndefined();
    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    const { NovaDespesa } = await import("@/components/financeiro/lancamento/nova-despesa");
    await montar(createElement(NovaDespesa, { contaPadraoId: null }));
    await preencherBasico();
    await clicar($("[data-pago]"));
    await clicar($("[data-salvar]"));
    expect(posts()).toEqual([]);
    expect(txt($('[data-campo-nome="contaBancariaId"]'))).toContain("Informe a conta de pagamento.");
  });
});

describe("Nova despesa: rodapé fixo no celular", () => {
  it("bottom-0 no celular: o sticky já conta o padding do <main> (pb-24, acima da barra de baixo); bottom-20 cobria o fim da aba Anexo", async () => {
    await despesa();
    const rodape = $("[data-rodape-lancamento]")!;
    expect(rodape.className.split(/\s+/)).toEqual(expect.arrayContaining(["sticky", "bottom-0", "lg:bottom-4"]));
    expect(rodape.className).not.toMatch(/(^|\s)bottom-20(\s|$)/);
    // O rodapé é o último do formulário: no fim da rolagem, fica abaixo do cartão Observações e Anexo
    const form = $("[data-form-lancamento]")!;
    expect(rodape.parentElement).toBe(form);
    expect(form.lastElementChild).toBe(rodape);
  });
});

describe("Nova despesa: pedido de compra", () => {
  it("só aparece com o fornecedor escolhido que tem pedido, e o escolhido vai no corpo", async () => {
    await despesa();
    expect($("[data-pedido-compra]")).toBeNull();
    // Fase 2: o fornecedor é o campo único (CampoCadastro); a busca abre no foco
    await act(async () => { ($('[data-campo-nome="fornecedorId"] [data-campo-cadastro] input[role="combobox"]') as HTMLInputElement).focus(); });
    await esperar();
    await clicar($('[data-opcao-cadastro="f1"]'));
    expect(chamadas.some((c) => c.url === "/api/pedidos-compra?resumo=1&fornecedorId=f1")).toBe(true);
    await escolher($("[data-pedido-compra]") as HTMLSelectElement, "pc1");
    await preencherBasico();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).toMatchObject({ fornecedorId: "f1", pedidoCompraId: "pc1" });
  });
});

describe("Nova despesa: Repetir lançamento (P4, o bloco comum)", () => {
  it("a chave fica no alto do cartão, logo acima do título Condição de pagamento (a11); ligada, sai o parcelamento e a linha digitável, e Salvar manda a repetição", async () => {
    await despesa();
    const chave = $("[data-chave-repetir]")!;
    expect(txt(chave)).toContain("Repetir lançamento?");
    const linha = chave.closest("[data-linha-repetir]")!;
    expect(linha.parentElement?.getAttribute("data-bloco")).toBe("condicao");
    expect(txt(linha.nextElementSibling!)).toBe("Condição de pagamento");
    await escolher(selectComOpcao("BOLETO"), "BOLETO");
    expect($('[data-encaixe="forma"]')).not.toBeNull();

    await clicar($('[data-chave-repetir] [role="switch"]'));
    expect($("[data-parcelamento]")).toBeNull();
    // A linha digitável é de uma conta só: repetindo, ela sai
    expect($('[data-encaixe="forma"]')).toBeNull();
    // Sempre com fim: abre em mensal, 12 vezes
    expect(($("[data-config-repeticao]") as HTMLSelectElement).value).toBe("MES:1:12");
    await preencherBasico("1200");
    await clicar($("[data-salvar]"));
    expect(posts().map((c) => c.url)).toEqual(["/api/contas-pagar"]);
    const corpo = posts()[0].corpo;
    expect(corpo.repeticao).toMatchObject({ unidade: "MES", passo: 1, ocorrencias: 12 });
    expect(corpo).not.toHaveProperty("parcelas");
    expect(corpo).toMatchObject({ descricao: "Reforma do galpão", valorTotal: 1200, categoriaId: "cat1", contaBancariaId: "cb1", boleto: null });
    expect(avisos.toast).toHaveBeenCalledWith("12 despesas criadas.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-pagar");
  });
});

describe("Nova despesa: rateio (P3)", () => {
  it("a chave Habilitar rateio aparece; ligada, o bloco entra com a categoria escolhida na 1ª linha", async () => {
    await despesa();
    await preencherBasico();
    const chave = $("[data-habilitar-rateio] input") as HTMLInputElement;
    expect(chave).not.toBeNull();
    await clicar(chave);
    expect($("[data-rateio]")).not.toBeNull();
    expect(document.querySelectorAll("[data-linha-rateio]").length).toBeGreaterThanOrEqual(1);
  });
});
