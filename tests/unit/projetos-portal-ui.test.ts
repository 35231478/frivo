// @vitest-environment happy-dom
/**
 * Projetos / obras (O-5, PR B) — o documento visível ao cliente no escritório e as obras no portal, em DOM real (React de
 * verdade, fetch simulado). Dados fictícios.
 *   npx vitest run tests/unit/projetos-portal-ui
 */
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
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string, temMaterial = true, extra: Record<string, unknown> = {}) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial, temMaterial, ...extra }), createElement(Avisos)) }));
}



const DOCUMENTO = (extra: Record<string, unknown> = {}) => ({
  id: "d1", tipo: "PROJETO" as const, descricao: "Projeto executivo (fictício)", arquivoNome: "projeto.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 204800,
  enviadoPorNome: "Gabriela (fictícia)", visivelCliente: false, criadoEm: "2026-12-02T12:00:00.000Z", ...extra,
});

describe("o documento visível ao cliente (escritório)", () => {
  it("marcar mostra ao cliente: o que vai ao servidor e a tela relida; o selo no visível", async () => {
    await abrir(PROJETO({ documentos: [DOCUMENTO(), DOCUMENTO({ id: "d2", visivelCliente: true, descricao: "ART (fictícia)" })] }), permissoesTotais(), "documentos", false);
    expect($("[data-documento='d1'] [data-visivel-cliente]")).toBeNull();
    expect(texto($("[data-documento='d2'] [data-visivel-cliente]"))).toBe("Visível ao cliente");
    expect($("[data-documento='d2'] [data-visibilidade-documento]")!.getAttribute("aria-label")).toBe("Ocultar do cliente");
    respostas["PATCH /api/projetos/p1/documentos/d1"] = { status: 200, corpo: { visivelCliente: true, mudou: true } };
    await clicar($("[data-documento='d1'] [data-visibilidade-documento]"));
    expect(pedidos.filter((p) => p.metodo === "PATCH").map((p) => [p.url, p.corpo])).toEqual([["/api/projetos/p1/documentos/d1", { visivelCliente: true }]]);
    expect(navegacao.refresh).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Documento visível ao cliente no portal.");
  });

  it("sem Editar não há o botão (o selo continua)", async () => {
    await abrir(PROJETO({ documentos: [DOCUMENTO({ visivelCliente: true })] }), montarPermissoes({ projetos: ["visualizar"] }), "documentos", false);
    expect($("[data-visibilidade-documento]")).toBeNull();
    expect($("[data-visivel-cliente]")).toBeTruthy();
  });
});

describe("as obras no portal", () => {
  async function shell(obras: boolean, largura = 1366) {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: largura });
    vi.doMock("@/app/(portal)/portal/actions", () => ({ portalLogout: async () => {} }));
    const { PortalShell } = await import("@/components/portal/portal-shell");
    await montar(createElement(PortalShell, { contatoNome: "Síndica (fictícia)", clienteNome: "Condomínio Aurora (fictício)", branding: { empresaNome: "Ventura (fictícia)", logo: null, cor: "#0EA5E9" },
      permissoes: { verOS: true }, obras, children: createElement("div", null, "conteúdo") }));
  }
  it("o item Obras no menu só quando o contato vê obras", async () => {
    await shell(true);
    expect($$("a[href='/portal/obras']").length).toBeGreaterThan(0);
    await shell(false);
    expect($$("a[href='/portal/obras']")).toHaveLength(0);
  });

  it("a obra: as seções do portal entram depois do resumo, antes das etapas", async () => {
    const { RelatorioObraCorpo } = await import("@/components/projetos/relatorio-obra");
    const r = {
      obra: { numero: "OBR-1", titulo: "Galpão (fictício)", cliente: "Condomínio Aurora (fictício)", local: null, responsavel: null, situacao: "Em execução", dataInicio: "2026-11-02", dataFim: "2027-02-26", dataEntrega: null },
      resumo: { avanco: 50, avancoEsperado: 30, prazo: "Até 26/02/2027", os: { total: 2, concluidas: 1 } }, periodoTexto: "Desde o início da obra",
      etapas: [{ nome: "Infra", dataInicio: null, dataFim: null, avanco: 50, situacao: "EM_ANDAMENTO", situacaoRotulo: "Em andamento" }], os: [], financeiro: null,
    } as never;
    await montar(createElement(RelatorioObraCorpo, { r, depoisDoResumo: createElement("section", { "data-secao-portal": "" }, "Próximas") }));
    const ordem = [...document.querySelectorAll("[data-resumo-relatorio], [data-secao-portal], [data-etapas-relatorio]")].map((e) => (e.hasAttribute("data-secao-portal") ? "portal" : e.hasAttribute("data-etapas-relatorio") ? "etapas" : "resumo"));
    expect(ordem).toEqual(["resumo", "portal", "etapas"]);
  });
});
