// @vitest-environment happy-dom
/**
 * Projetos / obras (O-3, PR C): orçado × realizado e os avisos de custo num DOM de verdade (o servidor é um substituto; as
 * contas e o banco estão em projetos-orcado-realizado e projetos-orcado-realizado-pg):
 *  - no Resumo, por grupo, com as três margens; o realizado acima do orçado em vermelho;
 *  - na aba Planilha de custo, por capítulo (com o Não previsto);
 *  - os avisos de custo (capítulo acima, OS sem material, notas sem obra); nada disso sem Ver custo e margem.
 * Dados fictícios.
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



const COMP = {
  capitulos: [
    { chave: "c1", codigo: "1", nome: "Rede", grupo: "MATERIAL", orcado: 2160, realizado: 880.16, comprometido: 600, projetado: 2160, acima: false, consumido: 40.7 },
    { chave: "c3", codigo: "3", nome: "Mão de obra", grupo: "MAO_DE_OBRA", orcado: 6000, realizado: 6600, comprometido: 0, projetado: 6600, acima: true, consumido: 110 },
    { chave: "nao-previsto", codigo: null, nome: "Não previsto", grupo: "MATERIAL", orcado: 0, realizado: 44.7, comprometido: 0, projetado: 44.7, acima: false, consumido: null },
  ],
  grupos: [
    { grupo: "MATERIAL", rotulo: "Material", orcado: 2160, realizado: 924.86, comprometido: 600, projetado: 2204.7, acima: false },
    { grupo: "MAO_DE_OBRA", rotulo: "Mão de obra", orcado: 6000, realizado: 6600, comprometido: 0, projetado: 6600, acima: true },
    { grupo: "TERCEIROS", rotulo: "Terceiros e outros", orcado: 0, realizado: 0, comprometido: 0, projetado: 0, acima: false },
    { grupo: "INDIRETOS", rotulo: "Despesas indiretas", orcado: 0, realizado: 0, comprometido: 0, projetado: 0, acima: false },
    { grupo: "IMPOSTOS", rotulo: "Impostos", orcado: 0, realizado: 0, comprometido: 0, projetado: 0, acima: false },
  ],
  total: { orcado: 8160, realizado: 7524.86, comprometido: 600, projetado: 8804.7 },
  receita: 30000, receitaAteAgora: 12000, margemPrevista: 72.8, margemReal: 37.3, margemProjetada: -2.5,
  acima: [{ chave: "c3", nome: "Mão de obra", orcado: 6000, realizado: 6600, excesso: 600 }],
};
const RESULTADO = { receita: 30000, origemReceita: "VALOR_FECHADO", grupos: [], custo: 8160, lucro: 21840, margem: 72.8, temCusto: true };
const AVISOS = { osSemMaterial: [{ osId: "os2", numero: "OS-1302", etapa: "Rede" }], notasSemObra: 2, acima: COMP.acima };

describe("orçado × realizado", () => {
  it("no Resumo: por grupo (só os que têm valor), as três margens, o estouro em vermelho e os avisos", async () => {
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, comparacao: COMP, avisosCusto: AVISOS });
    expect($$("[data-orcado-realizado='grupo'] [data-linha-or]").map((l) => l.getAttribute("data-linha-or"))).toEqual(["MATERIAL", "MAO_DE_OBRA", "total"]);
    const mo = $("[data-orcado-realizado='grupo'] [data-linha-or='MAO_DE_OBRA']")!;
    expect([...mo.querySelectorAll("td")].map((td) => texto(td))).toEqual(["Mão de obra", "R$ 6.000,00", "R$ 6.600,00", "110%", "R$ 0,00", "R$ 6.600,00"]);
    expect(mo.getAttribute("data-acima")).toBe("true");
    expect(mo.querySelectorAll("td")[2].className).toContain("text-atrasado-texto");
    expect($$("[data-orcado-realizado='grupo'] [data-margem]").map((m) => texto(m))).toEqual(["Margem prevista72,8%", "Margem real até agora37,3%", "Margem projetada-2,5%"]);
    expect($("[data-margem='projetada'] dd")!.className).toContain("text-atrasado-texto");
    // Os avisos de custo
    expect(texto($("[data-aviso='acima']"))).toBe("Mão de obra: realizado R$ 6.600,00 de R$ 6.000,00 orçados (+R$ 600,00)");
    expect(texto($("[data-aviso='os-sem-material']"))).toBe("OS concluída sem material lançado: OS-1302 (Rede)");
    expect($("[data-aviso='notas-sem-obra'] a")!.getAttribute("href")).toBe("/estoque/notas?semObra=1");
    expect($("[data-aviso='sem-baixa']")).toBeNull();
    // "Por capítulo" abre a aba de custo
    respostas["GET /api/projetos/p1/planilhas/custo"] = { status: 200, corpo: { planilha: "CUSTO", capitulos: [], total: 0, valorFechado: 30000, diasPrazo: 80, versao: "v1", medido: null } };
    respostas["GET /api/projetos/p1/planilhas/custo/apoio"] = { status: 200, corpo: { funcoes: [], catalogo: [], podeVerOrigem: false, capitulosPadrao: { capitulos: [], daEmpresa: false } } };
    await clicar($("[data-abrir-custo-capitulos]"));
    expect($("[data-orcado-realizado='capitulo']")).toBeTruthy();
  });

  it("material usado em campo que continua no estoque: o aviso conta os produtos e abre os materiais de cada OS", async () => {
    const os = (n: number) => Array.from({ length: n }, (_, k) => ({ osId: `o${k + 1}`, numero: `OS-140${k + 1}` }));
    const com = (semBaixa: unknown) => abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, comparacao: { ...COMP, margemReal: null }, avisosCusto: { osSemMaterial: [], notasSemObra: 0, acima: [], semBaixa } });
    await com({ produtos: 1, os: os(2) });
    expect(texto($("[data-aviso='sem-baixa']"))).toBe("Material usado em campo sem baixa no estoque, fora do custo real: 1 produto em OS-1401, OS-1402");
    expect($("[data-aviso='sem-baixa'] a")!.getAttribute("href")).toBe("/ordens/o1?aba=movimentacoes");
    expect(texto($("[data-margem='real']"))).toBe("Margem real até agora—");
    await com({ produtos: 3, os: os(7) });
    expect(texto($("[data-aviso='sem-baixa']"))).toContain("3 produtos em OS-1401, OS-1402, OS-1403, OS-1404, OS-1405 e mais 2 OS");
    await com({ produtos: 0, os: [] });
    expect($("[data-avisos-custo-obra]")).toBeNull();
  });

  it("na aba Planilha de custo: por capítulo, com o Não previsto", async () => {
    respostas["GET /api/projetos/p1/planilhas/custo"] = { status: 200, corpo: { planilha: "CUSTO", capitulos: [], total: 0, valorFechado: 30000, diasPrazo: 80, versao: "v1", medido: null } };
    respostas["GET /api/projetos/p1/planilhas/custo/apoio"] = { status: 200, corpo: { funcoes: [], catalogo: [], podeVerOrigem: false, capitulosPadrao: { capitulos: [], daEmpresa: false } } };
    await abrir(PROJETO(), permissoesTotais(), "custo", false, { resultado: RESULTADO, comparacao: COMP });
    expect($$("[data-orcado-realizado='capitulo'] [data-linha-or]").map((l) => texto(l.querySelector("td")))).toEqual(["1 Rede", "3 Mão de obra", "Não previsto", "Total"]);
    // No celular, os cartões
    expect(texto($("[data-or-cartao='c3']"))).toContain("RealizadoR$ 6.600,00");
  });

  it("sem Ver custo e margem: nada; sem custo real nem comprometido: o cartão não aparece; sem aviso: o cartão de avisos some", async () => {
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }), "resumo", false, { resultado: RESULTADO, comparacao: COMP, avisosCusto: AVISOS });
    expect($("[data-orcado-realizado]")).toBeNull();
    expect($("[data-avisos-custo-obra]")).toBeNull();
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, comparacao: { ...COMP, total: { ...COMP.total, realizado: 0, comprometido: 0 } }, avisosCusto: { osSemMaterial: [], notasSemObra: 0, acima: [] } });
    expect($("[data-orcado-realizado]")).toBeNull();
    expect($("[data-avisos-custo-obra]")).toBeNull();
  });
});
