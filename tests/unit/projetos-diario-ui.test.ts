// @vitest-environment happy-dom
/**
 * Projetos / obras (O-5, PR A) — a tela do diário de obra e do relatório para o cliente, em DOM real (React de verdade,
 * fetch simulado). Dados fictícios.
 *   npx vitest run tests/unit/projetos-diario-ui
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



const DIA = (extra: Record<string, unknown> = {}) => ({
  dia: "2026-12-29", pessoas: ["Bruno Lima (fictício)", "Rita Campos (fictícia)"], nota: null,
  itens: [{
    atividadeId: "a1", osId: "os1", osNumero: "OS-901", etapa: "Suportes", titulo: "Fixação dos suportes", pessoas: ["Rita Campos (fictícia)", "Bruno Lima (fictício)"],
    concluidaNoDia: true, emAndamento: false, feito: "12 suportes fixados.", quantidade: 12, unidade: "suportes",
    pausas: [{ inicio: "2026-12-29T12:00:00.000Z", fim: "2026-12-29T12:40:00.000Z", motivo: "Falta de energia (fictícia)", impedimento: true, observacao: "Quadro desligado", naoConcluida: false }],
    fotos: [1, 2, 3, 4, 5].map((n) => ({ id: `f${n}`, src: `/api/projetos/p1/diario/foto/f${n}` })),
    comentarios: [{ em: "2026-12-29T18:00:00.000Z", autor: "Rita Campos (fictícia)", texto: "Laje sem furação no eixo 3." }],
  }],
  ...extra,
});
const URL_D = "/api/projetos/p1/diario?de=2026-12-01&ate=2026-12-30";

describe("o diário de obra", () => {
  it("o dia com quem trabalhou, o que foi feito, a quantidade, o impedimento, a observação do campo e as fotos (4 e o resto)", async () => {
    respostas[`GET ${URL_D}`] = { status: 200, corpo: { de: "2026-12-01", ate: "2026-12-30", dias: [DIA()] } };
    await abrir(PROJETO(), permissoesTotais(), "diario", false);
    const dia = $("[data-dia='2026-12-29']")!;
    expect(texto(dia.querySelector("h3"))).toBe("Terça, 29/12/2026");
    expect(texto(dia.querySelector("[data-pessoas-dia]"))).toBe("Bruno Lima (fictício), Rita Campos (fictícia)");
    expect(texto(dia.querySelector("[data-feito]"))).toBe("12 suportes fixados.");
    expect(texto(dia.querySelector("[data-quantidade-dia]"))).toBe("Executado: 12 suportes");
    expect(texto(dia.querySelector("[data-pausa-dia='impedimento']"))).toBe("Impedimento: Falta de energia (fictícia) (09:00–09:40) · Quadro desligado");
    expect(texto(dia.querySelector("[data-observacao-campo]"))).toBe("Rita Campos (fictícia), 15:00: Laje sem furação no eixo 3.");
    expect(dia.querySelectorAll("[data-fotos-dia] img")).toHaveLength(4);
    expect(texto(dia.querySelector("[data-mais-fotos]"))).toBe("+1");
    expect(dia.querySelector("a[href='/ordens/os1']")).toBeTruthy();
  });

  it("vazio: a mensagem; trocar o período pede de novo; o período recusado cai no campo", async () => {
    respostas[`GET ${URL_D}`] = { status: 200, corpo: { dias: [] } };
    await abrir(PROJETO(), permissoesTotais(), "diario", false);
    expect(texto($("[data-diario-vazio]"))).toBe("Nenhum registro no período.");
    respostas["GET /api/projetos/p1/diario?de=2026-12-01&ate=2026-11-01"] = { status: 400, corpo: { erro: "Período inválido. Confira o campo.", campos: { ate: "Período inválido. Confira o campo." } } };
    await digitar($("[data-periodo-diario] input[aria-label='Fim do período']"), "01/11/2026");
    expect(pedidos.map((p) => p.url)).toContain("/api/projetos/p1/diario?de=2026-12-01&ate=2026-11-01");
    expect($("[data-periodo-diario] [aria-invalid='true']")).toBeTruthy();
    expect(texto($("[data-periodo-diario]"))).toContain("Período inválido. Confira o campo.");
  });

  it("anotar o dia: o que vai ao servidor, a lista relida; a recusa no campo; sem Editar não há o botão", async () => {
    respostas[`GET ${URL_D}`] = { status: 200, corpo: { dias: [DIA()] } };
    await abrir(PROJETO(), permissoesTotais(), "diario", false);
    await clicar($("[data-anotar='2026-12-29']"));
    await escolher($("[data-campo-clima]"), "CHUVOSO");
    await digitar($("[data-campo-visita]"), "Síndico vistoriou");
    respostas["PUT /api/projetos/p1/diario"] = { status: 400, corpo: { erro: "Clima inválido.", campos: { clima: "Clima inválido." } } };
    await clicar($("[data-salvar-anotacao]"));
    expect(pedidos.filter((p) => p.metodo === "PUT").map((p) => p.corpo)).toEqual([{ dia: "2026-12-29", clima: "CHUVOSO", visitaCliente: "Síndico vistoriou", observacao: "", base: null }]);
    expect($("[data-modal-anotar] [aria-invalid='true']")).toBeTruthy();
    respostas["PUT /api/projetos/p1/diario"] = { status: 200, corpo: { mudou: true } };
    const antes = pedidos.filter((p) => p.url === URL_D).length;
    await clicar($("[data-salvar-anotacao]"));
    expect($("[data-modal-anotar]")).toBeNull();
    expect(pedidos.filter((p) => p.url === URL_D).length).toBe(antes + 1);
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }), "diario", false);
    expect($("[data-anotar-dia]")).toBeNull();
    expect($("[data-anotar='2026-12-29']")).toBeNull();
  });

  it("a anotação aparece no dia", async () => {
    respostas[`GET ${URL_D}`] = { status: 200, corpo: { dias: [DIA({ itens: [], pessoas: [], nota: { clima: "NUBLADO", visitaCliente: "Síndico vistoriou", observacao: "Concretagem adiada.", atualizadoPorNome: "Gabriela (fictícia)", atualizadoEm: "2026-12-29T20:00:00.000Z" } })] } };
    await abrir(PROJETO(), permissoesTotais(), "diario", false);
    expect([...$("[data-nota-dia]")!.querySelectorAll("p")].map((p) => texto(p))).toEqual(["Nublado", "Visita do cliente: Síndico vistoriou", "Concretagem adiada.", "Anotado por Gabriela (fictícia)"]);
  });
});

describe("o relatório para o cliente", () => {
  async function abrirRelatorio(config = { financeiro: false, temLink: false }) {
    respostas["GET /api/projetos/p1/relatorio"] = { status: 200, corpo: config };
    await abrir(PROJETO(), permissoesTotais(), "resumo", false);
    await clicar($("[data-menu-mais]"));
    await clicar($$("button, [role='menuitem']").find((b) => texto(b) === "Relatório para o cliente"));
  }
  const periodo = () => $$("[data-modal-relatorio] input").filter((i) => (i.getAttribute("aria-label") ?? "").includes("período"));

  it("o período vai no envio e no PDF; o link copiado; o fim antes do início cai no campo sem pedir nada", async () => {
    await abrirRelatorio();
    const [de, ate] = periodo();
    await digitar(de, "01/12/2026");
    await digitar(ate, "31/12/2026");
    expect($("[data-ver-pdf-relatorio]")!.getAttribute("href")).toBe("/api/projetos/p1/relatorio/pdf?de=2026-12-01&ate=2026-12-31");
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => {}) } });
    respostas["POST /api/projetos/p1/relatorio/enviar"] = { status: 200, corpo: { publicUrl: "http://x/obra/relatorio/t" } };
    await clicar($("[data-modal-relatorio] [data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo)).toEqual([{ canal: "LINK", de: "2026-12-01", ate: "2026-12-31" }]);
    expect(navegacao.refresh).toHaveBeenCalled();
    await abrirRelatorio();
    const [de2, ate2] = periodo();
    await digitar(de2, "10/12/2026");
    await digitar(ate2, "01/12/2026");
    const posts = pedidos.filter((p) => p.metodo === "POST").length;
    await clicar($("[data-modal-relatorio] [data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").length).toBe(posts);
    expect($("[data-modal-relatorio] [aria-invalid='true']")).toBeTruthy();
    expect(document.body.textContent).toContain("O fim do período precisa ser depois do início.");
  });

  it("o diário de obra por envio: as anotações só aparecem com o diário ligado; vão no envio e no PDF; desligar o diário desliga as anotações", async () => {
    await abrirRelatorio();
    expect($("[data-opcao-diario] [role='switch']")?.getAttribute("aria-checked")).toBe("false");
    expect(texto($("[data-opcao-diario]"))).toBe("Incluir o diário de obra do período");
    expect($("[data-opcao-anotacoes]")).toBeNull();
    expect($("[data-ver-pdf-relatorio]")!.getAttribute("href")).toBe("/api/projetos/p1/relatorio/pdf");
    await clicar($("[data-opcao-diario] [role='switch']"));
    expect(texto($("[data-opcao-anotacoes]"))).toBe("Incluir anotações");
    expect($("[data-opcao-anotacoes] [role='switch']")?.getAttribute("aria-checked")).toBe("false");
    expect($("[data-ver-pdf-relatorio]")!.getAttribute("href")).toBe("/api/projetos/p1/relatorio/pdf?diario=1");
    await clicar($("[data-opcao-anotacoes] [role='switch']"));
    await digitar(periodo()[0], "01/12/2026");
    expect($("[data-ver-pdf-relatorio]")!.getAttribute("href")).toBe("/api/projetos/p1/relatorio/pdf?de=2026-12-01&diario=1&anotacoes=1");
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => {}) } });
    respostas["POST /api/projetos/p1/relatorio/enviar"] = { status: 200, corpo: { publicUrl: "http://x/obra/relatorio/t?o=a.b" } };
    await clicar($("[data-modal-relatorio] [data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo)).toEqual([{ canal: "LINK", de: "2026-12-01", ate: null, diario: true, anotacoes: true }]);
    // Desligar o diário esconde e desliga as anotações; o envio volta a ir sem o diário
    await abrirRelatorio();
    await clicar($("[data-opcao-diario] [role='switch']"));
    await clicar($("[data-opcao-anotacoes] [role='switch']"));
    await clicar($("[data-opcao-diario] [role='switch']"));
    expect($("[data-opcao-anotacoes]")).toBeNull();
    expect($("[data-ver-pdf-relatorio]")!.getAttribute("href")).toBe("/api/projetos/p1/relatorio/pdf");
    await clicar($("[data-opcao-diario] [role='switch']"));
    expect($("[data-opcao-anotacoes] [role='switch']")?.getAttribute("aria-checked")).toBe("false");
    await clicar($("[data-opcao-diario] [role='switch']"));
    await clicar($("[data-modal-relatorio] [data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo).at(-1)).toEqual({ canal: "LINK", de: null, ate: null });
  });

  it("mostrar medições e recebimentos grava na obra; gerar novo link só quando já há link", async () => {
    await abrirRelatorio({ financeiro: false, temLink: false });
    expect($("[data-novo-link]")).toBeNull();
    respostas["PUT /api/projetos/p1/relatorio"] = { status: 200, corpo: { financeiro: true, temLink: false } };
    await clicar($("[data-modal-relatorio] [role='switch']") ?? $("[data-modal-relatorio] input[type='checkbox']"));
    expect(pedidos.filter((p) => p.metodo === "PUT").map((p) => p.corpo)).toEqual([{ financeiro: true }]);
    await abrirRelatorio({ financeiro: true, temLink: true });
    expect($("[data-novo-link]")).toBeTruthy();
  });
});
