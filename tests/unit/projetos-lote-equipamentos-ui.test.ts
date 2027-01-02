// @vitest-environment happy-dom
/** D-66: no cadastro em lote da obra, colar a coluna da planilha e seguir a TAG nas linhas abaixo. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";
import type { EntregaTela } from "@/lib/projetos/entrega-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2027-03-15T15:00:00.000Z");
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
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toStart", nome: "Start-up" }],
};
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: null, recebimentoObs: null, planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: false, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 80, avancoEhManual: false, avancoCalculado: 80, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [], documentos: [], historico: [], ...extra,
});
const EQUIP = (id: string, extra: Partial<EntregaTela["equipamentos"][number]> = {}): EntregaTela["equipamentos"][number] => ({
  id, nome: `Split sala ${id} (fictício)`, fabricante: "Marca Polar (fictícia) HW-12", tipo: "Split (fictício)", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "12.000 BTU/h", numeroSerie: `SN-${id}`, patrimonio: `TAG-${id}`, setor: "Bloco B",
  localizacao: "Sala 1", garantiaAte: null, startup: { estado: "SEM", texto: "Sem start-up", osNumero: null, data: null }, ...extra,
});
const ENTREGA = (extra: Partial<EntregaTela> = {}): EntregaTela => ({
  projeto: { id: "p1", numero: "OBR-7", situacao: "EM_EXECUCAO", ativo: true, unidadeId: "u1", unidadeNome: "Torre A", garantiaMeses: 12, dataEntrega: null, garantiaAte: null },
  equipamentos: [EQUIP("e1", { startup: { estado: "CONCLUIDO", texto: "Concluído em 10/03/2027 (OS-31)", osNumero: "OS-31", data: "2027-03-10" } }), EQUIP("e2")],
  doCampo: [{ ...EQUIP("eqCampo"), osNumero: "OS-12" }].map(({ startup: _s, ...e }) => e),
  linhasContrato: [{ id: "i1", descricao: "Split hi-wall 12.000 BTU/h (fictício)", unidade: "un", quantidade: 2 }],
  pendencias: [
    { id: "pd1", descricao: "Rejunte da casa de máquinas", responsavelId: "uA", responsavelNome: "Gabriela (fictícia)", prazo: "2027-03-10", situacao: "ABERTA", justificativa: null, resolvidaPorNome: null, resolvidaEm: null, criadoPorNome: "Gabriela (fictícia)", criadoEm: "2027-03-01T12:00:00.000Z", vencida: true },
    { id: "pd2", descricao: "Pintura do shaft", responsavelId: null, responsavelNome: null, prazo: null, situacao: "JUSTIFICADA", justificativa: "Pintura a cargo do cliente (fictício).", resolvidaPorNome: "Gabriela (fictícia)", resolvidaEm: "2027-03-02T12:00:00.000Z", criadoPorNome: "Gabriela (fictícia)", criadoEm: "2027-03-01T12:00:00.000Z", vencida: false },
  ],
  termo: null,
  tiposEquipamento: [{ id: "t1", nome: "Split (fictício)" }, { id: "t2", nome: "Cassete (fictício)" }],
  osAbertas: { total: 0, lista: [] }, ...extra,
});
const URL_E = "/api/projetos/p1/entrega";

async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}


const campo = (i: number, c: string) => $(`[data-linha-lote='${i}'] [data-campo-linha='${c}']`) as HTMLInputElement;
const coluna = (c: string) => $$("[data-linha-lote]").map((_, i) => campo(i, c).value);
const colar = async (el: Element, conteudo: string) => {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", { value: { getData: () => conteudo } });
  await act(async () => { el.dispatchEvent(ev); });
  await esperar();
  return ev.defaultPrevented;
};
const abrirLote = async () => {
  respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
  await abrir(PROJETO(), permissoesTotais(), "entrega");
  await clicar($("[data-cadastrar-equipamentos]"));
  await escolher($("[data-linha-contrato]"), "i1");
  await clicar($("[data-adicionar-linha-contrato]"));
};

describe("cadastro em lote sem digitar linha por linha", () => {
  it("a coluna colada preenche as linhas, e o que sobra vira linha nova; o pedido leva os valores", async () => {
    await abrirLote();
    expect(await colar(campo(0, "numeroSerie"), "SN-1\nSN-2\nSN-3\n")).toBe(true);
    expect(coluna("numeroSerie")).toEqual(["SN-1", "SN-2", "SN-3"]);
    expect(texto(document.body)).toContain("3 linhas preenchidas, 1 nova.");
    await clicar($("[data-salvar-lote]"));
    expect(pedidos.filter((p) => p.metodo === "POST")[0].corpo.linhas.map((l: any) => [l.itemId, l.numeroSerie])).toEqual([["i1", "SN-1"], ["i1", "SN-2"], [null, "SN-3"]]);
  });

  it("um valor só fica com a colagem do campo", async () => {
    await abrirLote();
    expect(await colar(campo(0, "marca"), "Polar")).toBe(false);
  });

  it("Seguir abaixo aparece com a TAG terminada em número e completa as linhas de baixo", async () => {
    await abrirLote();
    expect($("[data-seguir-tag]")).toBeNull();
    await digitar(campo(0, "patrimonio"), "EV-09");
    await clicar($("[data-seguir-tag='0']"));
    expect(coluna("patrimonio")).toEqual(["EV-09", "EV-10"]);
    expect($("[data-seguir-tag]")).toBeNull();
  });
});
