// @vitest-environment happy-dom
/**
 * IMPORTAÇÕES › Criar despesa ao lado do arquivo (auditoria de 23/12, linha 259), com o formulário de verdade da Nova
 * despesa: abre com o que foi lido e com a regra, Salvar manda o documento junto, e "Pago" é o do formulário, com o
 * pagamento na mesma gravação (linha 723 da comparação com o Conta Azul).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { DetalheFila } from "@/lib/importacoes/servidor";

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
  "GET /api/escolha-cadastro?papel=cliente": { status: 200, corpo: [{ valor: "cli1", nome: "Hospital Modelo", tipo: "Cliente", falta: false }] },
  "GET /api/clientes": { status: 200, corpo: [{ id: "cli1", nome: "Hospital Modelo", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { id: "cp1", numero: "CP-0100" } },
  "GET /api/pedidos-compra": { status: 200, corpo: [{ id: "pc1", numero: "PC-0007" }] },
  "GET /api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "Rafael Lima" }] },
  "GET /api/projetos": { status: 200, corpo: [] },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/importacoes/formulario-documento");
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

const leitura = {
  origem: "ia", tipo: "RECIBO", fornecedorDocumento: null, fornecedorNome: "Distribuidora Exemplo", numeroDocumento: "77", dataEmissao: "2026-12-08", valor: 320, vencimento: "2026-12-18",
  parcelas: [], linhaDigitavel: null, codigoBarras: null, chaveNfe: null, destinatarioDocumento: null, fornecedorTelefone: null, fornecedorEmail: null, fornecedorEndereco: null, duvidosos: [],
} as never;
const detalhe = (o: Partial<DetalheFila> = {}): DetalheFila => ({
  id: "d1", nome: "recibo.pdf", tipo: "application/pdf", tamanho: 900, origem: "UPLOAD", remetente: null, criadoEm: "2026-12-10T12:00:00Z", situacao: "PENDENTE", tipoLancamento: "DESPESA", parte: 1,
  leitura, leituraErro: null, completa: { leitura, fornecedor: { id: "f1", nome: "Distribuidora Exemplo", documento: null, ativo: true }, sugestao: null, categoria: null, duplicadas: [], avisos: [] } as never,
  fornecedor: { id: "f1", nome: "Distribuidora Exemplo" }, cliente: null, regra: { id: "r1", texto: "Exemplo", centroCustoId: null },
  dados: { descricao: "Gás para o estoque", valor: 320, vencimento: "2026-12-18", categoriaId: "cat1" },
  encontrados: [], anexado: false, gravadoPorRegra: null, duplicadas: [], avisos: [], conta: null, bloqueio: null, ...o,
});
const onCriada = vi.fn(), onVoltar = vi.fn();
async function abrir(d = detalhe(), contaPadraoId: string | null = "cb1") {
  onCriada.mockClear(); onVoltar.mockClear();
  const { FormularioDocumento } = await import("@/components/financeiro/importacoes/formulario-documento");
  await montar(createElement(FormularioDocumento, { d, contaPadraoId, onVoltar, onCriada }));
}
const posts = () => chamadas.filter((c) => c.metodo === "POST");

describe("Criar despesa a partir do documento", () => {
  it("abre preenchida com a leitura e a regra; Salvar manda o documento e avisa quem abriu", async () => {
    await abrir();
    expect(($('[data-campo-nome="descricao"] input') as HTMLInputElement).value).toBe("Gás para o estoque");
    await clicar($("[data-salvar]"));
    expect(posts().map((c) => c.url)).toEqual(["/api/contas-pagar"]);
    expect(posts()[0].corpo).toMatchObject({ documentoImportadoId: "d1", descricao: "Gás para o estoque", valorTotal: 320, categoriaId: "cat1", fornecedorId: "f1", dataVencimento: "2026-12-18" });
    expect(onCriada).toHaveBeenCalledTimes(1);
  });

  it("a NF-e lida: a chave desce para a linha dela quando não cabe ao lado da obra, e a obra não encolhe", async () => {
    const d = detalhe();
    (d.completa as any).leitura = { ...(leitura as object), chaveNfe: "31261211222333000181550010000004551000004550" };
    await abrir(d);
    const chave = $<HTMLTextAreaElement>("[data-chave-nfe]")!, obra = $("[data-campo-obra-conta]")!;
    expect(chave.value.replace(/ /g, "")).toHaveLength(44);
    const linha = chave.closest(".flex-wrap")!;
    expect(linha.contains(obra)).toBe(true);
    expect([...linha.children].map((x) => x.className)).toEqual([expect.stringContaining("max(25%,15rem)"), expect.stringContaining("min(100%,28rem)")]);
  });

  // Linha 723: havia dois "Pago", e o de cima salvava a despesa e tentava o pagamento depois, sem exigir a conta
  it("um Pago só, o do formulário: a conta nasce paga, na mesma gravação", async () => {
    await abrir();
    expect($$("input[type=checkbox]").filter((x) => txt(x.closest("label")) === "Pago")).toHaveLength(1);
    await clicar($("[data-pago]"));
    expect(txt($("[data-campo-nome=baixaEm]"))).toContain("Data do pagamento");
    await clicar($("[data-salvar]"));
    expect(posts().map((c) => c.url)).toEqual(["/api/contas-pagar"]);
    expect(posts()[0].corpo).toMatchObject({ documentoImportadoId: "d1", valorTotal: 320, baixaEm: "2026-12-10", contaBancariaId: "cb1" });
    expect(avisos.toast).toHaveBeenCalledWith("Despesa criada e paga.");
    expect(onCriada).toHaveBeenCalledTimes(1);
  });

  it("Pago sem a conta de pagamento: a tela pede a conta e nada é salvo", async () => {
    await abrir(detalhe(), null);
    await clicar($("[data-pago]"));
    await clicar($("[data-salvar]"));
    expect(posts()).toEqual([]);
    expect(txt($('[data-campo-nome="contaBancariaId"]'))).toContain("Informe a conta de pagamento.");
    expect(onCriada).not.toHaveBeenCalled();
  });

  it("parcelado: sem o Pago (cada parcela tem a baixa dela); Voltar fecha", async () => {
    await abrir();
    await act(async () => { const s = $("[data-parcelamento]") as HTMLSelectElement; s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect($("[data-pago]")).toBeNull();
  });

  it("Criar receita: o formulário da receita, com o documento e Recebido", async () => {
    respostas["POST /api/contas-receber"] = { status: 201, corpo: { id: "cr1", numero: "CR-0100" } };
    await abrir(detalhe({ tipoLancamento: "RECEITA", completa: null, fornecedor: null, cliente: { id: "cli1", nome: "Hospital Modelo" } }));
    expect($$("input[type=checkbox]").filter((x) => txt(x.closest("label")) === "Recebido")).toHaveLength(1);
    await clicar($("[data-pago]"));
    await clicar($("[data-salvar]"));
    expect(posts().map((c) => c.url)).toEqual(["/api/contas-receber"]);
    expect(posts()[0].corpo).toMatchObject({ documentoImportadoId: "d1", clienteId: "cli1", valor: 320, baixaEm: "2026-12-10", contaBancariaId: "cb1" });
  });
});

describe("O mesmo formulário aberto pela conciliação", () => {
  it.each([["despesa", false], ["receita", true]])("%s: sem Pago nem Recebido, porque conciliar é que dá a baixa", async (_, entrada) => {
    const { NovoLancamentoNoPainel } = await import("@/components/financeiro/conciliacao/lancamento-no-painel");
    await montar(createElement(NovoLancamentoNoPainel, { entrada, campos: {} as never, onVoltar, onCriada }));
    expect($("[data-salvar]")).not.toBeNull();
    expect($("[data-pago]")).toBeNull();
  });
});
