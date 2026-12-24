// @vitest-environment happy-dom
/** Hoje na obra: o quadro do Resumo da obra. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";
import type { HojeNaObra } from "@/lib/projetos/hoje-na-obra";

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

const HOJE: HojeNaObra = {
  visitas: [
    { id: "a1", osId: "os1", numero: "OS-9058", etapa: "2º andar: evaporadoras", equipe: "Equipe Norte", pessoas: ["Rita Campos", "Beto Lima"], hora: "08:00", situacao: "EM_ANDAMENTO" },
    { id: "a2", osId: "os2", numero: "OS-9059", etapa: null, equipe: null, pessoas: [], hora: null, situacao: "PENDENTE" },
  ],
  materiais: [{ produtoId: "p1", descricao: "Tubo de cobre 3/8", quantidade: 12.5, unidade: "m", etapa: "2º andar: evaporadoras" }],
  impedimentos: [{ id: "a3", osId: "os3", numero: "OS-9060", etapa: "3º andar: infraestrutura", motivo: "Forro fechado", observacao: "Aguarda o gesseiro", desde: "2026-12-23T13:30:00.000Z" }],
};
const ANDARES = [
  ETAPA({ id: "e1", nome: "1º andar: infraestrutura", peso: 8, avanco: 100 }), ETAPA({ id: "e2", nome: "1º andar: evaporadoras", peso: 4, avanco: 50 }),
  ETAPA({ id: "e3", nome: "2º andar: evaporadoras", peso: 4, avanco: 0 }),
];
async function quadro(hojeNaObra: HojeNaObra | null, extra: Partial<Projeto> = {}) {
  respostas = {};
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ProjetoTela, { projeto: PROJETO({ etapas: ANDARES, ...extra }), opcoes: OPCOES, hojeNaObra }) }));
}
const bloco = (id: string) => $(`[data-hoje-bloco="${id}"]`);

describe("Hoje na obra, no Resumo", () => {
  it("os quatro blocos: andamento por andar, equipe do dia, material que falta e impedimento aberto", async () => {
    await quadro(HOJE);
    expect(texto(bloco("andamento"))).toContain("Andamento por andar");
    expect($$("[data-andamento]").map((l) => texto(l))).toEqual(["1º andar1/283,3%", "2º andar0%"]);
    expect(texto(bloco("equipe"))).toContain("Equipe Norte: Rita Campos, Beto Lima");
    expect(texto(bloco("equipe"))).toContain("Sem colaborador");
    expect(bloco("equipe")!.querySelector("a")!.getAttribute("href")).toBe("/ordens/os1");
    expect(texto(bloco("material"))).toContain("12,5 m");
    expect(texto(bloco("impedimento"))).toContain("Forro fechado");
    expect(texto(bloco("impedimento"))).toContain("desde 23/12 10:30");
    expect(["equipe", "material", "impedimento"].map((b) => texto(bloco(b)!.querySelector("[data-total]")))).toEqual(["2", "1", "1"]);
  });

  it("cada bloco abre a aba de onde o dado vem", async () => {
    await quadro(HOJE);
    await clicar($("[data-hoje-abrir='andamento']"));
    expect($("[data-hoje-na-obra]")).toBeNull();
    expect($("[data-repetir-etapa-abrir], [data-etapa], [data-nova-etapa]") ?? $$("table, li").length).toBeTruthy();
  });

  it("dia sem nada: cada bloco diz isso; sem material previsto, o bloco não aparece", async () => {
    await quadro({ visitas: [], materiais: null, impedimentos: [] });
    expect(texto(bloco("equipe"))).toContain("Nenhuma visita hoje.");
    expect(texto(bloco("impedimento"))).toContain("Nenhum impedimento.");
    expect(bloco("material")).toBeNull();
  });

  it("obra em orçamento, entregue, cancelada ou inativa não mostra o quadro", async () => {
    for (const situacao of ["EM_ORCAMENTO", "ENTREGUE", "CANCELADO"] as const) { await quadro(HOJE, { situacao }); expect($("[data-hoje-na-obra]"), situacao).toBeNull(); }
    await quadro(HOJE, { ativo: false });
    expect($("[data-hoje-na-obra]")).toBeNull();
  });
});
