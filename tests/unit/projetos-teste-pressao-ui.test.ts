// @vitest-environment happy-dom
/** D-62: o teste de pressão e vácuo na OS da obra. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";
import type { OsDaObraTela } from "@/lib/projetos/os-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-02T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const chave = `${metodo} ${url}${corpo && "confirmar" in corpo ? ` ${corpo.confirmar}` : ""}`;
    const r = respostas[chave] ?? respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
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

const OPCOES: OpcoesProjeto = { usuarios: [], tecnicos: [{ id: "tLia", nome: "Lia (fictícia)" }], equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toInst", nome: "Instalação" }] };
const ETAPA = (extra: Partial<Projeto["etapas"][number]> = {}): Projeto["etapas"][number] => ({
  id: "et1", ordem: 1, nome: "Instalação dos aparelhos", descricao: null, peso: 100, dataInicio: "2026-12-01", dataFim: "2026-12-08", tecnicoId: null, equipeId: "eqNorte",
  tipoOsId: "toInst", tecnicoNome: null, equipeNome: "Norte", tipoOsNome: "Instalação", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null,
  avancoManual: null, avancoManualMotivo: null, avanco: 0, origemAvanco: "QUANTIDADE", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 }, ...extra,
});
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Sede (fictícia)", descricao: null, clienteId: "c1", unidadeId: null, responsavelId: "uA", clienteNome: "Condomínio Aurora (fictício)",
  unidadeNome: null, unidadeEndereco: null, responsavelNome: "Gabriela", dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null,
  valorFechado: null, formaRecebimento: null, recebimentoObs: null, planoRecebimento: null, situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: true, incluiDomingo: false,
  avancoManual: null, avancoManualMotivo: null, avanco: 0, avancoEhManual: false, avancoCalculado: 0, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [ETAPA(), ETAPA({ id: "et2", ordem: 2, nome: "Infraestrutura", dataInicio: null, dataFim: null, quantidadePrevista: null, unidadeQuantidade: null })], documentos: [], historico: [], ...extra,
});
const OS = (extra: Partial<OsDaObraTela> = {}): OsDaObraTela => ({
  vinculoId: "v1", origem: "GERADA", osId: "os1", numero: "OS-101", status: "AGENDADA", dia: "2026-12-03", etapaId: "et1", etapa: "Instalação dos aparelhos",
  quantidadePrevista: 50, unidadeQuantidade: "aparelhos", quantidadeExecutada: null, executor: "Lia (fictícia)", atrasada: false, futura: true, teste: 0, ...extra,
});
const LISTA = [
  OS({ vinculoId: "v0", osId: "os0", numero: "OS-100", dia: "2026-12-01", status: "AGENDADA", atrasada: true, futura: false }),
  OS(),
  OS({ vinculoId: "v2", osId: "os2", numero: "OS-102", dia: "2026-12-04", status: "CANCELADA" }),
  OS({ vinculoId: "v9", osId: "os9", numero: "OS-500", origem: "VINCULADA", etapaId: null, etapa: null, quantidadePrevista: null, dia: "2026-12-10" }),
];
async function abrir(os: OsDaObraTela[] = LISTA, permissoes: Permissoes = permissoesTotais(), aba = "os", projeto = PROJETO()) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial: aba, os }), createElement(Avisos)) }));
}


const URL_T = "/api/projetos/p1/os/v1/teste";
const TELA = (extra: Record<string, unknown> = {}) => ({
  numero: "OS-101",
  equipamentos: [
    { id: "a", nome: "VRF 20 HP", tag: "UC-01", setor: "Cobertura", tipoId: "tv", naOs: true }, { id: "b", nome: "VRF 18 HP", tag: "UC-02", setor: null, tipoId: "tv", naOs: false },
    { id: "c", nome: "Cassete", tag: null, setor: "1º andar", tipoId: "tc", naOs: false }, { id: "d", nome: "Exaustor", tag: null, setor: null, tipoId: null, naOs: false },
  ],
  formularios: {
    tipos: [{ id: "tv", nome: "VRF", sugestao: "f:1" }, { id: "tc", nome: "Cassete", sugestao: "b:cassete/teste" }],
    opcoes: [{ valor: "f:1", nome: "VRF: Teste de pressão e vácuo" }, { valor: "f:2", nome: "Teste da casa" }, { valor: "b:cassete/teste", nome: "Cassete: Teste de pressão e vácuo" }],
  }, ...extra,
});
const abrirTeste = async (corpo: unknown = TELA(), status = 200) => {
  respostas[`GET ${URL_T}`] = { status, corpo };
  await abrir();
  await clicar($("[data-os-obra='OS-101'] [data-teste-pressao]"));
};
const caixaDe = (id: string) => $(`[data-equipamento-teste='${id}']`) as HTMLInputElement;

describe("teste de pressão e vácuo na OS da obra", () => {
  it("marca o que já está na OS, mostra o formulário só dos tipos escolhidos e envia as escolhas", async () => {
    await abrirTeste();
    expect([caixaDe("a").checked, caixaDe("a").disabled, caixaDe("b").checked]).toEqual([true, true, false]);
    expect($$("[data-formulario-do-tipo]").map((s) => s.getAttribute("data-formulario-do-tipo"))).toEqual(["tv"]);
    await clicar($("[data-teste-todos]"));
    expect($$("[data-formulario-do-tipo]").map((s) => s.getAttribute("data-formulario-do-tipo"))).toEqual(["tv", "tc"]);
    expect(texto($("[data-teste-sem-tipo]"))).toBe("1 equipamento sem tipo fica sem formulário.");
    await clicar(caixaDe("d"));
    expect($("[data-teste-sem-tipo]")).toBeNull();
    await escolher($("[data-formulario-do-tipo='tv']"), "f:2");
    respostas[`POST ${URL_T}`] = { status: 200, corpo: { numero: "OS-101", incluidos: 2 } };
    await clicar($("[data-salvar-teste]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toMatchObject({ url: URL_T, corpo: { equipamentoIds: ["a", "b", "c"], formularios: { tv: "f:2", tc: "b:cassete/teste" } } });
    expect($("[data-modal-teste]")).toBeNull();
    expect(texto(document.body)).toContain("3 equipamentos no teste da OS-101.");
  });

  it("sem equipamento escolhido, o erro fica no campo; sem equipamento na obra, a janela diz onde cadastrar", async () => {
    await abrirTeste(TELA({ equipamentos: TELA().equipamentos.map((e) => ({ ...e, naOs: false })) }));
    await clicar($("[data-salvar-teste]"));
    expect(texto($("[data-modal-teste]"))).toContain("Escolha os equipamentos do teste.");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    await abrirTeste(TELA({ equipamentos: [] }));
    expect($("[data-teste-vazio]")).toBeTruthy();
    expect($("[data-salvar-teste]")).toBeNull();
  });

  it("a linha mostra quantos estão no teste; a OS fechada e quem não edita não têm o botão", async () => {
    await abrir([OS({ teste: 2 }), OS({ vinculoId: "v7", osId: "os7", numero: "OS-107", status: "CONCLUIDA" })]);
    expect(texto($("[data-os-obra='OS-101'] [data-os-teste]"))).toContain("Teste de pressão e vácuo: 2 equipamentos");
    expect($("[data-os-obra='OS-107'] [data-teste-pressao]")).toBeNull();
    await abrir(LISTA, montarPermissoes({ projetos: ["visualizar"], ordens: ["visualizar"] } as never));
    expect($("[data-teste-pressao]")).toBeNull();
  });
});
