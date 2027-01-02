// @vitest-environment happy-dom
/**
 * Projetos / obras (O-1, PR B) nas telas, num DOM de verdade (o servidor é um substituto; as regras e o banco estão em
 * projetos-geracao e projetos-os-pg):
 *  - a aba "Ordens de serviço": a lista (selo de atrasada, ligada à mão), o filtro por etapa, as canceladas escondidas, o
 *    estado vazio, as ações por permissão;
 *  - "Gerar OS": os dias de trabalho (lembrados da obra), a prévia antes de gerar e o que vai ao servidor;
 *  - a quantidade executada na linha da OS;
 *  - o Resumo com as próximas OS e as atrasadas;
 *  - pausar a obra oferece cancelar as OS futuras, com o motivo sugerido;
 *  - a Central da OS mostra a obra e a etapa (com o link) e a quantidade.
 */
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

describe("a aba Ordens de serviço", () => {
  it("a lista: atrasada marcada, ligada à mão marcada, canceladas escondidas (e o filtro por etapa)", async () => {
    await abrir();
    expect($$("[data-os-obra]").map((l) => l.getAttribute("data-os-obra"))).toEqual(["OS-100", "OS-101", "OS-500"]);
    expect($("[data-os-obra='OS-100'] [data-os-atrasada]")).toBeTruthy();
    expect($("[data-os-obra='OS-500'] [data-ligada]")).toBeTruthy();
    await clicar($("[data-mostrar-canceladas]"));
    expect($$("[data-os-obra]")).toHaveLength(4);
    await escolher($("[data-filtro-etapa]"), "et1");
    expect($$("[data-os-obra]").map((l) => l.getAttribute("data-os-obra"))).toEqual(["OS-100", "OS-101", "OS-102"]);
    expect($("[data-tab='os'], [data-aba='os']")?.textContent).toContain("3"); // o número da aba conta as não canceladas
  });
  it("o estado vazio; as ações seguem a permissão de OS (gerar = criar; cancelar = excluir)", async () => {
    await abrir([]);
    expect(texto($("[data-os-vazio]"))).toBe("Nenhuma OS gerada.Gere as OS a partir das etapas.");
    await abrir(LISTA, montarPermissoes({ projetos: ["visualizar", "editar"], ordens: ["visualizar", "editar"] }));
    expect($("[data-gerar-os]")).toBeNull();
    await clicar($("[data-menu-os]"));
    expect($$("[data-item]").map((e) => e.getAttribute("data-item"))).toEqual(["reagendar", "ligar-os"]);
    await abrir(LISTA, montarPermissoes({ projetos: ["visualizar"], ordens: ["visualizar"] }));
    expect($("[data-gerar-os]")).toBeNull();
    expect($("[data-menu-os]")).toBeNull();
    expect($("[data-qtd-executada]")).toBeNull();
  });
  it("a quantidade executada vai ao servidor ao sair do campo", async () => {
    respostas["PUT /api/projetos/os/os1/quantidade"] = { status: 200, corpo: { mudou: true } };
    await abrir();
    const campo = $("[data-os-obra='OS-101'] [data-qtd-executada]");
    await digitar(campo, "3,5");
    await act(async () => { campo!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); (campo as HTMLInputElement).blur(); });
    await esperar();
    expect(pedidos.find((p) => p.metodo === "PUT")).toEqual({ url: "/api/projetos/os/os1/quantidade", metodo: "PUT", corpo: { quantidadeExecutada: 3.5 } });
  });
});

describe("Gerar OS", () => {
  it("os dias de trabalho vêm da obra; a prévia antes; mudar algo pede outra prévia; o que vai ao servidor", async () => {
    await abrir();
    await clicar($("[data-gerar-os]"));
    expect(($("[data-gerar-sabado]") as HTMLInputElement).checked).toBe(true);
    expect(($("[data-gerar-domingo]") as HTMLInputElement).checked).toBe(false);
    // A etapa sem período já vem desmarcada
    expect(($("[data-gerar-etapa='et2'] [data-incluir-etapa]") as HTMLInputElement).checked).toBe(false);
    respostas["POST /api/projetos/p1/os/gerar false"] = { status: 200, corpo: { total: 7, criadas: [], previa: [{ etapaId: "et1", nome: "Instalação dos aparelhos", novas: 7, jaGeradas: 0, primeira: "2026-12-02", ultima: "2026-12-08", problema: null }] } };
    await clicar($("[data-ver-previa]"));
    expect(pedidos.at(-1)?.corpo).toEqual({ etapas: [{ id: "et1", frequenciaOs: "DIARIA", tipoOsId: "toInst", tecnicoId: null, equipeId: "eqNorte" }], incluiSabado: true, incluiDomingo: false, confirmar: false });
    expect(texto($("[data-gerar-etapa='et1'] [data-previa-etapa]"))).toBe("7 OS novas: 02/12/2026 a 08/12/2026");
    expect(texto($("[data-confirmar-gerar]"))).toBe("Gerar 7 OS");
    await clicar($("[data-gerar-domingo]"));
    expect($("[data-confirmar-gerar]")).toBeNull(); // mudou: precisa de outra prévia
    respostas["POST /api/projetos/p1/os/gerar false"] = { status: 200, corpo: { total: 8, criadas: [], previa: [{ etapaId: "et1", nome: "Instalação dos aparelhos", novas: 8, jaGeradas: 0, primeira: "2026-12-02", ultima: "2026-12-08", problema: null, semTecnico: "a equipe Norte não faz este tipo de OS" }] } };
    respostas["POST /api/projetos/p1/os/gerar true"] = { status: 201, corpo: { total: 8, previa: [], criadas: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, numero: `OS-${200 + i}` })) } };
    await clicar($("[data-ver-previa]"));
    expect(texto($("[data-gerar-etapa='et1'] [data-previa-sem-tecnico]"))).toBe("As OS nascem sem técnico: a equipe Norte não faz este tipo de OS.");
    await clicar($("[data-confirmar-gerar]"));
    expect(pedidos.at(-1)?.corpo).toMatchObject({ incluiDomingo: true, confirmar: true });
    expect(navegacao.refresh).toHaveBeenCalled();
  });
});

describe("o Resumo e a situação", () => {
  it("as próximas OS e as atrasadas", async () => {
    await abrir(LISTA, permissoesTotais(), "resumo");
    expect($$("[data-bloco-proximas] li").map((li) => [...li.children].map(texto))).toEqual([["OS-101", "03/12/2026", "Instalação dos aparelhos"], ["OS-500", "10/12/2026", "Sem etapa"]]);
    expect(texto($("[data-os-atrasadas]"))).toBe("1");
  });
  it("pausar a obra com OS futuras oferece cancelar as OS, com o motivo sugerido", async () => {
    respostas["POST /api/projetos/p1/situacao"] = { status: 200, corpo: { ok: true } };
    respostas["POST /api/projetos/p1/os/cancelar false"] = { status: 200, corpo: { impacto: [{ numero: "OS-101", dia: "2026-12-03", etapa: "Instalação dos aparelhos" }, { numero: "OS-500", dia: "2026-12-10", etapa: null }], feito: null } };
    await abrir(LISTA, permissoesTotais(), "resumo");
    await clicar($("[data-menu-mais]"));
    await clicar($("[data-item='situacao-PAUSADO']"));
    await digitar($("[data-motivo-situacao-campo]"), "Forro não liberado");
    await clicar($("[data-confirmar-situacao]"));
    expect($("[data-cancelar-futuras]")).toBeTruthy();
    expect(($("[data-motivo-cancelar]") as HTMLTextAreaElement).value).toBe("Obra OBR-7 pausada: Forro não liberado");
    expect(texto($("[data-cancelar-impacto]"))).toContain("2 OS saem da agenda");
    respostas["POST /api/projetos/p1/os/cancelar true"] = { status: 200, corpo: { impacto: [], feito: { canceladas: ["OS-101", "OS-500"], travadas: [] } } };
    await clicar($("[data-confirmar-cancelar]"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/projetos/p1/os/cancelar", metodo: "POST", corpo: { etapaId: null, motivo: "Obra OBR-7 pausada: Forro não liberado", confirmar: true } });
  });
  it("sem a permissão de cancelar OS, pausar não oferece o cancelamento", async () => {
    respostas["POST /api/projetos/p1/situacao"] = { status: 200, corpo: { ok: true } };
    await abrir(LISTA, montarPermissoes({ projetos: ["visualizar", "editar"], ordens: ["visualizar"] }), "resumo");
    await clicar($("[data-menu-mais]"));
    await clicar($("[data-item='situacao-PAUSADO']"));
    await digitar($("[data-motivo-situacao-campo]"), "Forro não liberado");
    await clicar($("[data-confirmar-situacao]"));
    expect($("[data-cancelar-futuras]")).toBeNull();
  });
});

describe("a Central da OS", () => {
  it("a obra (com o link para quem vê Projetos), a etapa e a quantidade desta OS", async () => {
    const { ObraDaOsInfo } = await import("@/components/projetos/obra-da-os");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const obra = { projetoId: "p1", numero: "OBR-7", titulo: "Sede (fictícia)", ativo: true, origem: "GERADA", etapaId: "et1", etapa: "Instalação dos aparelhos", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", quantidadeExecutada: 3 };
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ObraDaOsInfo, { osId: "os1", obra }) }));
    expect($("[data-link-obra]")?.getAttribute("href")).toBe("/projetos/p1?aba=os");
    expect(texto($("[data-etapa-da-os]"))).toBe("Etapa: Instalação dos aparelhos");
    expect(($("[data-qtd-da-os]") as HTMLInputElement).value).toBe("3");
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }), children: createElement(ObraDaOsInfo, { osId: "os1", obra }) }));
    expect($("[data-link-obra]")).toBeNull();
    expect(texto($("[data-obra-da-os]"))).toContain("OBR-7 Sede (fictícia)");
    expect(texto($("[data-qtd-da-os-texto]"))).toBe("Executado nesta OS: 3 aparelhos");
  });
});
