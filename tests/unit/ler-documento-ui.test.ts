// @vitest-environment happy-dom
/**
 * FRIVO IA, FASE 2 — "Ler documento" na Nova despesa, num DOM de verdade.
 *  - O XML da NF-e abre a despesa JÁ PREENCHIDA: fornecedor, competência (emissão), descrição, valor, código
 *    (número da nota) e as duplicatas no parcelamento; cada campo diz que veio do documento; valor e vencimento "confira".
 *  - Nada é gravado na leitura; o Salvar só grava com a conferência do valor e do vencimento marcada.
 *  - Boleto: forma Boleto com a linha digitável; o que o boleto não traz fica vazio e marcado "Não encontrado".
 *  - Foto/PDF nesta etapa: a mensagem da rota aparece. Módulo Frivo IA desligado ou Clonar: o cartão não aparece.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { camposDaLeitura, lerBoletoDespesa, lerXmlNfeDespesa, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

const XML_4521 = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const BOLETO = "10492006506100010004200997263900989810000021403";
const completa = (l: LeituraDocumento, fornecedor: { id: string; nome: string; ativo: boolean } | null) =>
  ({ leitura: l, ...camposDaLeitura(l), conferir: ["valor", "vencimento"], fornecedor, avisos: [] });

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let leituraResposta: { status: number; corpo: unknown } = { status: 200, corpo: {} };
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Frigelar", ativo: true }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { ok: true } },
  "GET /api/pedidos-compra": { status: 200, corpo: [] },
  "GET /api/tecnicos": { status: 200, corpo: [] },
  "GET /api/projetos": { status: 200, corpo: [] },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/providers/modulos-provider");
  await import("@/components/financeiro/lancamento/nova-despesa");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const r = url === "/api/contas-pagar/ler-documento" ? leituraResposta
      : respostas[Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0]] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-20T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(props: Record<string, unknown> = {}, desligados: string[] = []) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  const { NovaDespesa } = await import("@/components/financeiro/lancamento/nova-despesa");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados, children:
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(NovaDespesa, { contaPadraoId: "cb1", ...props }) }) }));
  });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function enviarArquivo(conteudo: string, nome: string) {
  const input = $<HTMLInputElement>("[data-arquivo-documento]")!;
  const arquivo = new File([conteudo], nome, { type: "text/xml" });
  Object.defineProperty(input, "files", { value: [arquivo], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const campo = (nome: string) => $(`[data-campo-nome="${nome}"]`);
const posts = (url: string) => chamadas.filter((c) => c.metodo === "POST" && c.url === url);

describe("Ler documento: XML da NF-e", () => {
  it("abre a despesa preenchida e marcada; sem a conferência não grava; conferida, grava as parcelas da nota", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }) };
    await montar();
    expect($("[data-ler-documento]")).not.toBeNull();
    await enviarArquivo(XML_4521, "nfe-4521.xml");

    const leituras = posts("/api/contas-pagar/ler-documento");
    expect(leituras).toHaveLength(1);
    expect((leituras[0].corpo as FormData).get("arquivo")).toBeInstanceOf(File);
    // Nada gravado na leitura
    expect(posts("/api/contas-pagar")).toHaveLength(0);

    expect(txt($("[data-resumo-leitura]"))).toContain("Lido do XML da NF-e: R$ 1.749,30 em 3 parcelas, 1º vencimento 14/11/2026.");
    expect(txt($("[data-resumo-leitura]"))).toContain("Nada foi gravado");
    expect(($('[data-campo-nome="descricao"] input') as HTMLInputElement).value).toBe("NF-e 4521 · FRIGELAR COMERCIO E DISTRIBUICAO S.A.");
    expect(($('[data-campo-nome="codigoReferencia"] input') as HTMLInputElement).value).toBe("4521");
    expect(($("[data-parcelamento]") as HTMLSelectElement).value).toBe("3");
    expect(txt(campo("fornecedorId"))).toContain("Lido do documento");
    expect(txt(campo("dataCompetencia"))).toContain("Lido do documento");
    expect(txt(campo("valor"))).toContain("Lido do documento: confira");
    expect(txt(campo("dataVencimento"))).toContain("Lido do documento: confira");
    expect(campo("valor")!.className).toContain("bg-atencao-claro");
    expect(campo("descricao")!.className).toContain("bg-acento-claro");

    // Categoria não vem do documento nesta etapa: a pessoa escolhe
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    await clicar($("[data-salvar]"));
    expect(posts("/api/contas-pagar")).toHaveLength(0);
    expect(txt(campo("conferencia"))).toContain("Confira o valor e o vencimento com o documento");

    await clicar($("[data-conferencia-documento] input"));
    await clicar($("[data-salvar]"));
    const gravadas = posts("/api/contas-pagar");
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0].corpo).toMatchObject({
      fornecedorId: "f1", valorTotal: 1749.3, dataCompetencia: "2026-10-15", codigoReferencia: "4521", descricao: "NF-e 4521 · FRIGELAR COMERCIO E DISTRIBUICAO S.A.",
    });
    expect(gravadas[0].corpo.parcelas.map((p: any) => [p.vencimento, p.valor])).toEqual([["2026-11-14", 583.1], ["2026-12-14", 583.1], ["2027-01-13", 583.1]]);
  });

  it("fornecedor não cadastrado: o campo fica em branco e o resumo diz quem é", async () => {
    leituraResposta = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), null) };
    await montar();
    await enviarArquivo(XML_4521, "nfe-4521.xml");
    expect(txt($("[data-fornecedor-nao-cadastrado]"))).toContain("FRIGELAR COMERCIO E DISTRIBUICAO S.A. (11.222.333/0001-81) não está cadastrado");
    expect(txt(campo("fornecedorId"))).not.toContain("Lido do documento");
  });
});

describe("Ler documento: boleto", () => {
  it("forma Boleto com a linha lida; o que o boleto não traz fica vazio e marcado", async () => {
    leituraResposta = { status: 200, corpo: completa(lerBoletoDespesa(BOLETO, new Date("2022-05-01T12:00:00Z")), null) };
    await montar();
    await digitar($("[data-linha-documento]"), BOLETO);
    await clicar($("[data-ler-linha]"));
    expect((posts("/api/contas-pagar/ler-documento")[0].corpo as FormData).get("texto")).toBe(BOLETO);
    expect(($('[data-campo-boleto="boleto"] input') as HTMLInputElement).value).toBe(BOLETO);
    expect(txt(campo("dataCompetencia"))).toContain("Não encontrado no documento");
    expect(($('[data-campo-nome="dataCompetencia"] input') as HTMLInputElement).value).toBe("");
    expect(txt(campo("codigoReferencia"))).toContain("Não encontrado no documento");
    expect(txt(campo("fornecedorId"))).toContain("Não encontrado no documento");
    expect(txt(campo("valor"))).toContain("Lido do documento: confira");
    expect(txt($("[data-campos-nao-lidos]"))).toContain("Fornecedor, Número do documento, Data de emissão");
  });
});

describe("Ler documento: limites", () => {
  it("foto ou PDF nesta etapa: a mensagem da rota aparece e nada muda", async () => {
    leituraResposta = { status: 422, corpo: { precisaIa: true, tipo: "pdf", erro: "A leitura de foto e PDF ainda não está disponível. Envie o XML da NF-e ou cole a linha digitável do boleto." } };
    await montar();
    await enviarArquivo("%PDF-1.4", "nota.pdf");
    expect(txt($("[data-erro-leitura]"))).toContain("A leitura de foto e PDF ainda não está disponível");
    expect($("[data-resumo-leitura]")).toBeNull();
    expect($("[data-conferencia-documento]")).toBeNull();
  });

  it("módulo Frivo IA desligado: o cartão não aparece", async () => {
    await montar({}, ["frivoIa"]);
    expect($("[data-ler-documento]")).toBeNull();
    expect($("[data-form-lancamento]")).not.toBeNull();
  });

  it("Clonar lançamento: o cartão não aparece", async () => {
    await montar({ copia: { contraparteId: "f1", competencia: "2026-10-01", descricao: "Aluguel", valor: 100, categoriaId: null, centroCustoId: null, codigoReferencia: null, vencimento: "2026-10-10", forma: null, contaBancariaId: "cb1", observacao: null } });
    expect($("[data-ler-documento]")).toBeNull();
  });
});
