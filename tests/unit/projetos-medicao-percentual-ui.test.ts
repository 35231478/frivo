// @vitest-environment happy-dom
/** D-64: na medição da obra, um percentual para todos os itens. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-30T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    let corpo: any;
    if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name]));
    else corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const OPCOES: OpcoesProjeto = {
  usuarios: [{ id: "uA", nome: "Gabriela (fictícia)" }], tecnicos: [{ id: "tRita", nome: "Rita Campos (fictícia)" }],
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toInst", nome: "Instalação" }],
};
const ETAPA = (extra: Partial<Projeto["etapas"][number]> = {}): Projeto["etapas"][number] => ({
  id: "et1", ordem: 1, nome: "Instalação dos aparelhos", descricao: null, peso: 60, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte",
  tipoOsId: "toInst", tecnicoNome: null, equipeNome: "Norte", tipoOsNome: "Instalação", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null,
  avancoManual: null, avancoManualMotivo: null, avanco: 24, origemAvanco: "QUANTIDADE", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 12 }, ...extra,
});
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: "MEDICAO", recebimentoObs: "Saldo por medição mensal", planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: true, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 14.4, avancoEhManual: false, avancoCalculado: 14.4, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [ETAPA({ id: "et0", ordem: 1, nome: "Infraestrutura", peso: 40, quantidadePrevista: null, unidadeQuantidade: null, avanco: 0, origemAvanco: "SEM_DADOS", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 } }), ETAPA({ ordem: 2 })],
  documentos: [], historico: [{ id: "h1", acao: "CRIOU", usuarioNome: "Gabriela (fictícia)", detalhes: "OBR-7 — Climatização", criadoEm: "2026-11-20T12:00:00.000Z" }],
  ...extra,
});
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}

const MEDICOES = (extra: Record<string, unknown> = {}) => ({
  mede: true, plano: "MISTO", config: { periodicidade: "MENSAL", diasVencimento: 10, retencaoPercentual: 5, assinatura: false, diasAlerta: 7 }, base: "PLANILHA",
  resumo: { contratado: 100000, medido: 46950, saldo: 53050, retido: 1643.25, descontoEntrada: 14085, entrada: 30000, faturado: 0, recebido: 0, retencaoLiberada: 0, retencaoALiberar: 0 },
  medicoes: [{ id: "m1", numero: 1, titulo: "Medição 1", periodoInicio: "2027-01-01", periodoFim: "2027-01-31", situacao: "ENVIADA", valorBruto: 46950, descontoEntrada: 14085, retencaoValor: 1643.25, valorLiquido: 31221.75, recebido: 0 }],
  bloqueioNova: null, periodoSugerido: { inicio: "2027-02-01", fim: "2027-02-28" }, ...extra,
});
const LINHA = (extra: Record<string, unknown>) => ({ itemId: null, etapaId: null, capitulo: "1 Dutos", codigo: null, unidade: "m", quantidadeAnterior: 0, valorPeriodo: 0, ...extra });
const MEDICAO = (extra: Record<string, unknown> = {}) => ({
  id: "m2", numero: 2, titulo: "Medição 2", situacao: "RASCUNHO", base: "PLANILHA", periodoInicio: "2027-02-01", periodoFim: "2027-02-28", observacao: null,
  linhas: [
    LINHA({ id: "lA", codigo: "1.1", descricao: "Duto galvanizado", quantidadeContratada: 120, valorUnitario: 250, quantidadeAnterior: 48, quantidadePeriodo: 72, limite: 72, valorPeriodo: 18000 }),
    LINHA({ id: "lC", capitulo: "2 Equipamentos", codigo: "2.1", descricao: "Split 36.000 BTU/h", unidade: "un", quantidadeContratada: 10, valorUnitario: 6990, quantidadeAnterior: 5, quantidadePeriodo: 0, limite: 5 }),
  ],
  valores: { valorBruto: 18000, descontoEntrada: 5400, retencaoPercentual: 5, retencaoValor: 630, valorLiquido: 11970 },
  calculo: { plano: "MISTO", entrada: 30000, valorFechado: 100000, brutoAnterior: 46950, descontoAnterior: 14085, retencaoPercentual: 5 },
  documentos: null, plano: "MISTO", enviadaEm: null, aprovadaEm: null, aprovacaoOrigem: null, aprovadoPorNome: null, recusadaEm: null, recusaMotivo: null,
  canceladaEm: null, cancelamentoMotivo: null, podeEditar: true, podeExcluir: true, podeCancelar: true, podeFaturar: false, contas: [], versao: "2027-02-28T12:00:00.000Z",
  eventos: [{ id: "ev1", acao: "Criou", usuarioNome: "Gabriela (fictícia)", detalhes: "Período 01/02/2027 a 28/02/2027.", criadoEm: "2027-02-28T12:00:00.000Z" }],
  ...extra,
});
const BASE = "/api/projetos/p1/medicoes";
async function abrirMedicao(extra: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  respostas[`GET ${BASE}`] = { status: 200, corpo: MEDICOES({ medicoes: [...MEDICOES().medicoes, { ...MEDICOES().medicoes[0], id: "m2", numero: 2, titulo: "Medição 2", situacao: "RASCUNHO" }] }) };
  respostas[`GET ${BASE}/m2`] = { status: 200, corpo: MEDICAO(extra) };
  await abrir(PROJETO({ planoRecebimento: "MISTO" }), permissoes, "medicoes");
  await clicar($("[data-medicao='2']"));
}


const qtd = (id: string) => ($(`[data-campo-quantidade='${id}']`) as HTMLInputElement).value;

describe("um percentual para todos os itens", () => {
  it("preenche cada item pelo contratado, para no saldo e recalcula o valor; só grava no Salvar", async () => {
    await abrirMedicao();
    await digitar($("[data-pct-todos]"), "55");
    await clicar($("[data-preencher-todos]"));
    expect([qtd("lA"), qtd("lC")]).toEqual(["66", "5"]); // 55% de 120 = 66; 55% de 10 = 5,5, e o saldo é 5
    expect(texto(document.body)).toContain("55% em 2 itens. 1 parou no saldo do item.");
    expect(texto($("[data-valor='bruto']"))).toBe("R$ 51.450,00"); // 66 × 250 + 5 × 6.990
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
    respostas[`PUT ${BASE}/m2`] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-salvar-medicao]"));
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo.linhas).toEqual([{ id: "lA", quantidadePeriodo: 66 }, { id: "lC", quantidadePeriodo: 5 }]);
  });

  it("no modo %, o campo mostra o percentual; acima de 100, o erro fica no campo e nada muda", async () => {
    await abrirMedicao();
    await clicar($("[data-modo='PCT']"));
    await digitar($("[data-pct-todos]"), "120");
    await clicar($("[data-preencher-todos]"));
    expect(texto($("[data-aba-medicoes]") ?? document.body)).toContain("O percentual vai de 0 a 100.");
    expect(qtd("lA")).toBe("60");
    await digitar($("[data-pct-todos]"), "40");
    await clicar($("[data-preencher-todos]"));
    expect([qtd("lA"), qtd("lC")]).toEqual(["40", "40"]);
  });

  it("medição que não se edita não tem o campo", async () => {
    await abrirMedicao({ podeEditar: false, situacao: "APROVADA" });
    expect($("[data-pct-todos]")).toBeNull();
  });
});
