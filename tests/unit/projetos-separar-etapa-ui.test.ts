// @vitest-environment happy-dom
/** D-55 — "Separar etapa" na aba Materiais: o que falta separar, o que falta no estoque e um pedido só. Dados fictícios. */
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
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string, temMaterial = true) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial, temMaterial }), createElement(Avisos)) }));
}


const LINHA = (extra: Record<string, unknown> = {}) => ({
  produtoId: "tubo", descricao: "Tubo de cobre 1/4 (fictício)", codigo: 10, unidade: "m", controlaEstoque: true,
  previsto: 160, emEstoque: 30, reservado: 0, solicitado: 0, comprado: 0, recebido: 0, usado: 0, saldo: 160, falta: 130, faltaHorizonte: 70,
  etapas: [
    { etapaId: "et0", nome: "Infraestrutura", dataInicio: "2027-01-04", previsto: 100, usado: 0, restante: 100, falta: 70, noHorizonte: true },
    { etapaId: "et1", nome: "Instalação dos aparelhos", dataInicio: "2027-02-10", previsto: 60, usado: 0, restante: 60, falta: 60, noHorizonte: false },
  ],
  ...extra,
});
const MATERIAIS = (extra: Record<string, unknown> = {}) => ({
  linhas: [
    LINHA(),
    LINHA({ produtoId: "gas", descricao: "Gás R-410A (fictício)", unidade: "kg", controlaEstoque: false, previsto: 12, emEstoque: null, recebido: 8, saldo: 12, falta: 4, faltaHorizonte: 4,
      etapas: [{ etapaId: "et0", nome: "Infraestrutura", dataInicio: "2027-01-04", previsto: 12, usado: 0, restante: 12, falta: 4, noHorizonte: true }] }),
    LINHA({ produtoId: "split", descricao: "Split 12.000 BTU/h (fictício)", unidade: "un", previsto: 4, emEstoque: 6, usado: 5, saldo: -1, falta: 0, faltaHorizonte: 0,
      etapas: [{ etapaId: "et1", nome: "Instalação dos aparelhos", dataInicio: "2027-02-10", previsto: 4, usado: 5, restante: 0, falta: 0, noHorizonte: false }] }),
  ],
  etapas: [{ id: "et0", nome: "Infraestrutura" }, { id: "et1", nome: "Instalação dos aparelhos" }],
  osAbertas: [{ id: "os2", numero: "OS-1302", etapaId: "et1", data: "2027-02-10" }, { id: "os1", numero: "OS-1301", etapaId: "et0", data: "2027-01-04" }],
  estoque: true, compras: true, horizonte: 0, ...extra,
});
const URL_M = (h = 0) => `/api/projetos/p1/materiais?horizonte=${h}`;
async function abrirMateriais(permissoes: Permissoes = permissoesTotais(), corpo = MATERIAIS()) {
  respostas[`GET ${URL_M(0)}`] = { status: 200, corpo };
  respostas["GET /api/pedidos-compra?projetoId=p1"] = { status: 200, corpo: [] };
  await abrir(PROJETO(), permissoes, "materiais");
}
const linhaDe = (id: string) => $(`[data-material='${id}']`);
const celulas = (id: string) => [...linhaDe(id)!.querySelectorAll("td")].map((td) => texto(td));


const ROTA = (e = "et0") => `/api/projetos/p1/etapas/${e}/materiais`;
const M = (extra: Record<string, unknown> = {}) => ({ produtoId: "tubo", descricao: "Tubo de cobre 1/4 (fictício)", unidade: "m", previsto: 100, usado: 0, separado: 20, pendente: 80, emEstoque: 30, sugerido: 30, faltaNoEstoque: 50, ...extra });
const ETAPA0 = (extra: Record<string, unknown> = {}) => ({
  etapa: { id: "et0", nome: "Infraestrutura" }, osAbertas: [{ id: "os1", numero: "OS-1301", data: "2027-01-04" }, { id: "os3", numero: "OS-1303", data: "2027-01-05" }],
  linhas: [M(), M({ produtoId: "suporte", descricao: "Suporte (fictício)", unidade: "un", previsto: 4, separado: 0, pendente: 4, emEstoque: 9, sugerido: 4, faltaNoEstoque: 0 }),
    M({ produtoId: "fluido", descricao: "Fluido R-410A (fictício)", unidade: "kg", pendente: 12, emEstoque: null, sugerido: 0, faltaNoEstoque: 0 }),
    M({ produtoId: "cabo", descricao: "Cabo (fictício)", pendente: 0, sugerido: 0, faltaNoEstoque: 0 })], ...extra,
});
const qtd = (id: string) => $<HTMLInputElement>(`[data-material-etapa='${id}'] [data-qtd-separar]`);
const abrirJanela = async (corpo: unknown = ETAPA0()) => { respostas[`GET ${ROTA()}`] = { status: 200, corpo }; await abrirMateriais(); await clicar($("[data-separar-etapa-abrir]")); };

describe("Separar etapa", () => {
  it("traz os materiais com a quantidade pronta, até onde o estoque cobre, e diz o que falta nele", async () => {
    await abrirJanela();
    expect(texto($("[data-resumo-separar]"))).toBe("2 de 2 materiais para separar · 1 com falta no estoque");
    expect([qtd("tubo")!.value, qtd("suporte")!.value]).toEqual(["30", "4"]);
    expect(texto($("[data-material-etapa='tubo'] [data-falta-no-estoque]"))).toBe("Falta no estoque: 50 m");
    expect($("[data-material-etapa='cabo']")).toBeNull(); // já separado
    expect(texto($("[data-sem-controle]"))).toContain("Fluido R-410A (fictício) (12 kg)");
  });

  it("separa tudo num pedido só, na OS escolhida; o que ficou vazio não vai", async () => {
    respostas[`POST ${ROTA()}`] = { status: 200, corpo: { separados: 1, os: { id: "os3", numero: "OS-1303" }, avisos: [] } };
    await abrirJanela();
    await escolher($("[data-os-separar]"), "os3");
    await digitar(qtd("tubo"), "12,5");
    await digitar(qtd("suporte"), "");
    await clicar($("[data-confirmar-separar-etapa]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => [p.url, p.corpo])).toEqual([[ROTA(), { ordemServicoId: "os3", itens: [{ produtoId: "tubo", quantidade: 12.5 }] }]]);
    expect($("[data-separar-etapa]")).toBeNull();
    expect(texto(document.body)).toContain("1 material separado para a OS-1303.");
  });

  it("acima do que falta: o erro na linha e o botão parado; a recusa do servidor aparece na janela", async () => {
    respostas[`POST ${ROTA()}`] = { status: 409, corpo: { erro: "Tubo de cobre 1/4 (fictício): falta separar só 10 m." } };
    await abrirJanela();
    await digitar(qtd("tubo"), "81");
    expect(texto($("[data-erro-qtd]"))).toBe("Falta separar só 80 m.");
    expect(($("[data-confirmar-separar-etapa]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(qtd("tubo"), "30");
    await clicar($("[data-confirmar-separar-etapa]"));
    expect(texto($("[data-erro-separar]"))).toBe("Tubo de cobre 1/4 (fictício): falta separar só 10 m.");
  });

  it("trocar a etapa carrega a dela; sem OS aberta, o aviso leva às OS da obra", async () => {
    await abrirJanela();
    respostas[`GET ${ROTA("et1")}`] = { status: 200, corpo: ETAPA0({ etapa: { id: "et1", nome: "Instalação dos aparelhos" }, osAbertas: [] }) };
    await escolher($("[data-etapa-separar]"), "et1");
    expect($("[data-sem-os] a")!.getAttribute("href")).toBe("/projetos/p1?aba=os");
    expect(($("[data-confirmar-separar-etapa]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("sem Estoque › Separar material, ou sem material por etapa, o botão não aparece", async () => {
    await abrirMateriais(montarPermissoes({ projetos: ["visualizar", "editar"], estoque: ["visualizar"] }));
    expect($("[data-separar-etapa-abrir]")).toBeNull();
    await abrirMateriais(permissoesTotais(), MATERIAIS({ linhas: [LINHA({ etapas: [{ etapaId: null, nome: "Sem etapa", dataInicio: null, previsto: 160, usado: 0, restante: 160, falta: 0, noHorizonte: true }] })] }));
    expect($("[data-separar-etapa-abrir]")).toBeNull();
  });
});
