// @vitest-environment happy-dom
/** D-54 — "Repetir por andar" na aba Etapas: a prévia dos nomes e das datas e o que vai ao servidor. Dados fictícios. */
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
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: url.endsWith("/documentos") && metodo === "GET" ? { versoes: {} } : [] };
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

const INFRA = ETAPA({ id: "et0", ordem: 1, nome: "1º andar: infraestrutura", peso: 8, dataInicio: "2026-12-28", dataFim: "2026-12-29", quantidadePrevista: 4, unidadeQuantidade: "pontos" });
const OBRA = (extra: Partial<Projeto> = {}) => PROJETO({ incluiSabado: false, etapas: [INFRA], ...extra });
const ROTA = "/api/projetos/p1/etapas/et0/repetir";
const nomes = () => $$("[data-copia-nome]").map((e) => (e as HTMLInputElement).value);
const datas = () => $$("[data-copia]").map((l) => [...l.querySelectorAll("input")].slice(1).map((i) => i.value).filter((v) => v.includes("/")));
const abrirJanela = async (p = OBRA()) => { await abrir(p, permissoesTotais(), "etapas"); await clicar($("[data-repetir-etapa-abrir]")); };

describe("Repetir por andar", () => {
  it("a prévia mostra nome e período de cada andar, pulando fim de semana, feriado nacional e o da empresa", async () => {
    respostas[`GET ${ROTA}`] = { status: 200, corpo: { datas: ["2027-01-05"], todoAno: [] } };
    await abrirJanela();
    expect(($("[data-de-andar]") as HTMLInputElement).value).toBe("2");
    expect(($("[data-intervalo]") as HTMLInputElement).value).toBe("2");
    await digitar($("[data-ate-andar]"), "4");
    expect(nomes()).toEqual(["2º andar: infraestrutura", "3º andar: infraestrutura", "4º andar: infraestrutura"]);
    expect(datas()).toEqual([["30/12/2026", "31/12/2026"], ["04/01/2027", "06/01/2027"], ["07/01/2027", "08/01/2027"]]);
    expect(texto($("[data-soma-depois]"))).toBe("Peso 8% em cada · soma da obra 32%");
  });

  it("cria com o que está na prévia: nome mudado à mão, linha tirada; um pedido só", async () => {
    respostas[`GET ${ROTA}`] = { status: 200, corpo: { datas: [], todoAno: [] } };
    respostas[`POST ${ROTA}`] = { status: 201, corpo: { criadas: 2 } };
    await abrirJanela();
    await digitar($("[data-ate-andar]"), "4");
    await digitar($("[data-copia='0'] [data-copia-nome]"), "Mezanino: infraestrutura");
    await clicar($("[data-copia='1'] [data-tirar]"));
    expect(texto($("[data-criar-copias]"))).toBe("Criar 2 etapas");
    await clicar($("[data-criar-copias]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo)).toEqual([{ copias: [
      { nome: "Mezanino: infraestrutura", dataInicio: "2026-12-30", dataFim: "2026-12-31" }, { nome: "4º andar: infraestrutura", dataInicio: "2027-01-06", dataFim: "2027-01-07" },
    ] }]);
    expect(navegacao.refresh).toHaveBeenCalled();
    expect($("[data-repetir-etapa]")).toBeNull();
    expect(texto(document.body)).toContain("2 etapas criadas.");
  });

  it("andar que a obra já tem fica de fora; a recusa do servidor aparece na janela", async () => {
    respostas[`POST ${ROTA}`] = { status: 409, corpo: { erro: "A obra já tem a etapa 3º andar: infraestrutura." } };
    await abrirJanela(OBRA({ etapas: [INFRA, ETAPA({ id: "et2", ordem: 2, nome: "2º andar: Infraestrutura", peso: 8 })] }));
    expect(texto($("[data-ja-existe]"))).toBe("Já existe na obra: não será criada");
    expect(($("[data-criar-copias]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-ate-andar]"), "3");
    await clicar($("[data-criar-copias]"));
    expect(pedidos.at(-1)!.corpo.copias.map((c: any) => c.nome)).toEqual(["3º andar: infraestrutura"]);
    expect(texto($("[data-erro-repetir]"))).toBe("A obra já tem a etapa 3º andar: infraestrutura.");
  });

  it("quem só visualiza não vê a ação", async () => {
    await abrir(OBRA(), montarPermissoes({ projetos: ["visualizar"] }), "etapas");
    expect($("[data-repetir-etapa-abrir]")).toBeNull();
  });
});
