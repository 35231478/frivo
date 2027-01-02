// @vitest-environment happy-dom
/**
 * Projetos / obras (O-2, PR B) — a planilha de custo e o resultado previsto na tela, num DOM de verdade (o servidor é um
 * substituto; as regras e o banco estão em projetos-custo-regras e projetos-custo-pg):
 *  - o resultado previsto ao vivo no topo (receita, custo por grupo, lucro e margem) e o grupo de cada capítulo;
 *  - a mão de obra: a função traz a média (congelada na linha), "Usar a média", os dias que acompanham o prazo, de onde
 *    veio o custo só para quem tem Custo de pessoal, o erro na célula;
 *  - o que vai ao servidor;
 *  - começar com os capítulos padrão; adicionar do catálogo; aplicar um modelo; salvar o capítulo como modelo; os modelos
 *    de composição (criar com erro no campo, excluir);
 *  - a aba e o Resumo só para quem vê o custo.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const BASE = "/api/projetos/p1/planilhas/custo";
const FUNCOES = [
  { cargoId: "cgAjud", nome: "Ajudante", colaboradores: 0, custoDia: null },
  { cargoId: "cgInst", nome: "Instalador", colaboradores: 0, custoDia: 190.91 },
];
const COMPOSICAO = { id: "m1", nome: "Ponto de split", unidade: "ponto", grupo: "MATERIAL", ativo: true, custoUnidade: 690, itens: [
  { id: "x1", descricao: "Tubo de cobre", unidade: "m", quantidade: 6.5, custoUnitario: 90, produtoId: "pTubo" },
  { id: "x2", descricao: "Suporte", unidade: "un", quantidade: 1, custoUnitario: 70, produtoId: null },
] };
const APOIO = (extra: Record<string, unknown> = {}) => ({
  funcoes: FUNCOES, podeVerOrigem: false,
  catalogo: [{ id: "pSplit", nome: "Split 12.000 BTU/h", unidade: "un", codigo: 101 }, { id: "pTubo", nome: "Tubo de cobre 3/8", unidade: "m", codigo: null }],
  composicoes: [COMPOSICAO],
  capitulosPadrao: { daEmpresa: false, capitulos: [{ nome: "Dutos", grupo: "MATERIAL" }, { nome: "Mão de obra", grupo: "MAO_DE_OBRA" }, { nome: "Impostos estimados", grupo: "IMPOSTOS" }] },
  ...extra,
});
const PLANILHA = (extra: Record<string, unknown> = {}) => ({
  planilha: "CUSTO", valorFechado: 480000, versao: "v1", total: 0, diasPrazo: 10,
  capitulos: [
    { id: "c1", codigo: "1", nome: "Equipamentos", grupo: "MATERIAL", subtotal: 115600, itens: [
      { id: "i1", codigo: "1.1", descricao: "Split 12.000 BTU/h", unidade: "un", quantidade: 40, valorUnitario: 2890, etapaId: null, origem: "CONTRATO", produtoId: "pSplit", cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null },
    ] },
    { id: "c2", codigo: "2", nome: "Mão de obra", grupo: "MAO_DE_OBRA", subtotal: 5727.3, itens: [
      { id: "i2", codigo: null, descricao: "Instalador", unidade: "dia", quantidade: 30, valorUnitario: 190.91, etapaId: null, origem: "CONTRATO", produtoId: null, cargoId: "cgInst", pessoas: 3, dias: null, custoDiaOrigem: "MEDIA" },
    ] },
  ],
  ...extra,
});

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;
beforeEach(() => {
  navegacao.refresh.mockClear();
  pedidos = [];
  respostas = { [`GET ${BASE}`]: { status: 200, corpo: PLANILHA() }, [`GET ${BASE}/apoio`]: { status: 200, corpo: APOIO() } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();
const blocos = (el: Element | null) => [...(el?.children ?? [])].map(texto).join(" ");
const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
const cel = <T extends Element = HTMLInputElement>(ci: number, ii: number, col: string) => $<T>(`[data-cel="${ci}-${ii}-${col}"]`);
const menuCapitulo = async (ci: number, opcao: string) => {
  await clicar($(`[data-menu-capitulo="${ci}"]`));
  await clicar($$("[role='menuitem']").find((e) => texto(e) === opcao));
};

let papel = "OPERADOR";
async function montarGrade(props: Record<string, unknown> = {}) {
  const { PlanilhaGrade } = await import("@/components/projetos/planilha-grade");
  const { Avisos } = await import("@/components/ui/avisos");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: papel, permissoes: {} } as any, createElement(PlanilhaGrade, {
      projetoId: "p1", planilha: "CUSTO", podeEditar: true, etapas: [], valorFechado: 480000, totalEtapas: null, receita: { receita: 480000, origem: "VALOR_FECHADO" }, ...props,
    } as any), createElement(Avisos)));
  });
  await esperar();
}

describe("a grade de custo", () => {
  it("o resultado previsto ao vivo no topo; o grupo de cada capítulo; a mão de obra com função, pessoas, dias (o prazo) e custo por dia", async () => {
    await montarGrade();
    expect(blocos($("[data-resultado-receita]"))).toBe("Valor fechado R$ 480.000,00");
    expect(blocos($("[data-resultado-custo]"))).toBe("Custo previsto R$ 121.327,30"); // 115.600 + 3 × 10 × 190,91
    expect(blocos($("[data-resultado-lucro]"))).toBe("Lucro R$ 358.672,70");
    expect(blocos($("[data-resultado-margem]"))).toBe("Margem 74,7%");
    expect(texto($('[data-grupo="MAO_DE_OBRA"]'))).toBe("Mão de obra R$ 5.727,30");
    expect([$<HTMLSelectElement>('[data-cap="0-grupo"]')!.value, $<HTMLSelectElement>('[data-cap="1-grupo"]')!.value]).toEqual(["MATERIAL", "MAO_DE_OBRA"]);
    expect($("[data-cabecalho-mao-de-obra]")).toBeTruthy();
    expect(cel<HTMLSelectElement>(1, 0, "cargoId")!.value).toBe("cgInst");
    expect([cel(1, 0, "pessoas")!.value, cel(1, 0, "dias")!.value, cel(1, 0, "dias")!.placeholder, cel(1, 0, "valorUnitario")!.value]).toEqual(["3", "", "10", "190,91"]);
    expect(cel(1, 0, "dias")!.title).toBe("Vazio: 10 dias, o prazo da obra");
    expect(texto($('[data-item="1-0"] [data-total-item]'))).toBe("R$ 5.727,30");
    expect(texto($('[data-item="1-0"] [data-origem-custo-dia]'))).toBe("Média da função");
    expect($("[data-origem-detalhe]")).toBeNull(); // sem Custo de pessoal, sem o número de pessoas
    expect(texto($('[data-item="0-0"] [data-do-catalogo]'))).toBe("Catálogo");
    // Dias digitados valem no lugar do prazo; a margem acompanha
    await digitar(cel(1, 0, "dias"), "20");
    expect(texto($('[data-item="1-0"] [data-total-item]'))).toBe("R$ 11.454,60");
    expect(blocos($("[data-resultado-margem]"))).toBe("Margem 73,5%");
    // Mudar o grupo do capítulo muda o grupo no resultado
    await escolher($('[data-cap="0-grupo"]'), "TERCEIROS");
    expect(texto($('[data-grupo="TERCEIROS"]'))).toBe("Terceiros R$ 115.600,00");
  });

  it("a função traz a média (congelada); digitar o custo vira 'Digitado' e 'Usar a média' volta; sem média, a pessoa digita", async () => {
    respostas[`GET ${BASE}/apoio`] = { status: 200, corpo: APOIO({ podeVerOrigem: true, funcoes: [{ ...FUNCOES[0] }, { ...FUNCOES[1], colaboradores: 2 }] }) };
    await montarGrade();
    expect(texto($('[data-item="1-0"] [data-origem-detalhe]'))).toBe("Hoje: R$ 190,91 · 2 pessoas");
    await digitar(cel(1, 0, "valorUnitario"), "210,00");
    expect(texto($('[data-item="1-0"] [data-origem-custo-dia]'))).toContain("Digitado");
    await clicar($('[data-item="1-0"] [data-usar-media]'));
    expect(cel(1, 0, "valorUnitario")!.value).toBe("190,91");
    expect(texto($('[data-item="1-0"] [data-origem-custo-dia]'))).toContain("Média da função");
    // Nova linha: Ajudante não tem média
    await clicar($('[data-novo-item="1"]'));
    await escolher(cel(1, 1, "cargoId"), "cgAjud");
    expect([cel(1, 1, "valorUnitario")!.value, texto($('[data-item="1-1"] [data-origem-custo-dia]'))]).toEqual(["", "Digitado"]);
  });

  it("+ Novo cargo: cadastra ali mesmo, já escolhido na linha, com o foco em Pessoas", async () => {
    respostas[`GET ${BASE}/apoio`] = { status: 200, corpo: APOIO({ funcoes: [] }) };
    respostas["POST /api/cadastros/cargos"] = { status: 201, corpo: { id: "cgDuto", nome: "Dutista" } };
    // Sem a permissão de cadastrar, a opção não aparece
    await montarGrade();
    await clicar($('[data-novo-item="1"]'));
    expect($$('[data-cel="1-1-cargoId"] option').map(texto)).toEqual(["Escolha a função"]);
    act(() => root.unmount()); caixa.remove();
    papel = "ADMIN";
    await montarGrade(); papel = "OPERADOR";
    await clicar($('[data-novo-item="1"]'));
    expect($$('[data-cel="1-1-cargoId"] option').map(texto)).toEqual(["Escolha a função", "+ Novo cargo"]);
    await escolher(cel(1, 1, "cargoId"), "+novo");
    await digitar($("[role='dialog'] input"), "Dutista");
    await clicar($$("[role='dialog'] button").find((b) => texto(b).includes("Salvar e selecionar")));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => [p.url, p.corpo.nome])).toEqual([["/api/cadastros/cargos", "Dutista"]]);
    expect($("[role='dialog']")).toBeNull();
    expect(cel<HTMLSelectElement>(1, 1, "cargoId")!.value).toBe("cgDuto");
    expect(texto($('[data-item="1-1"] [data-origem-custo-dia]'))).toBe("Digitado");
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement).toBe(cel(1, 1, "pessoas"));
  });

  it("erro na célula da mão de obra; o que vai ao servidor (função, pessoas, dias vazios = prazo, origem, unidade dia, produto, grupo)", async () => {
    respostas[`PUT ${BASE}`] = { status: 200, corpo: { versao: "v2", total: 1, mudou: true } };
    await montarGrade();
    await clicar($('[data-novo-item="1"]'));
    await digitar(cel(1, 1, "valorUnitario"), "150");
    await clicar($("[data-salvar-planilha]"));
    expect(cel<HTMLSelectElement>(1, 1, "cargoId")!.getAttribute("aria-invalid")).toBe("true");
    expect(cel(1, 1, "pessoas")!.getAttribute("aria-invalid")).toBe("true");
    expect($$("[data-erros-planilha] li").map(texto)).toEqual(["Mão de obra, linha 2 (Função): Escolha a função.", "Mão de obra, linha 2 (Pessoas): Informe as pessoas."]);
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
    await escolher(cel(1, 1, "cargoId"), "cgAjud");
    await digitar(cel(1, 1, "pessoas"), "2");
    await digitar(cel(1, 1, "dias"), "5");
    await clicar($("[data-salvar-planilha]"));
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo).toEqual({ base: "v1", capitulos: [
      { id: "c1", codigo: "1", nome: "Equipamentos", grupo: "MATERIAL", itens: [{ id: "i1", codigo: "1.1", descricao: "Split 12.000 BTU/h", unidade: "un", quantidade: "40", valorUnitario: "2.890,00", produtoId: "pSplit", etapaId: null }] },
      { id: "c2", codigo: "2", nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [
        { id: "i2", codigo: null, unidade: "dia", valorUnitario: "190,91", descricao: "Instalador", quantidade: 0, cargoId: "cgInst", pessoas: "3", dias: null, custoDiaOrigem: "MEDIA" },
        { id: null, codigo: null, unidade: "dia", valorUnitario: "150", descricao: "Ajudante", quantidade: 0, cargoId: "cgAjud", pessoas: "2", dias: "5", custoDiaOrigem: "DIGITADO" },
      ] },
    ] });
  });

  it("obra sem prazo: dias vazios dão erro na célula", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANILHA({ diasPrazo: null }) };
    await montarGrade();
    await digitar(cel(1, 0, "pessoas"), "4");
    await clicar($("[data-salvar-planilha]"));
    expect(cel(1, 0, "dias")!.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-erros-planilha] p"))).toBe("Informe os dias: a obra não tem início e fim previstos.");
  });
});

describe("começar, catálogo, modelos", () => {
  it("vazia: começa com os capítulos padrão (com o grupo); a mão de obra vira capítulo de funções", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANILHA({ capitulos: [] }) };
    await montarGrade();
    expect(texto($("[data-planilha-vazia] p"))).toBe("Sem planilha de custo");
    await clicar($("[data-comecar-padrao]"));
    expect($$("[data-capitulo]").map((c) => c.getAttribute("data-grupo-capitulo"))).toEqual(["MATERIAL", "MAO_DE_OBRA", "IMPOSTOS"]);
    expect($$("[data-cap$='-nome']").map((e) => (e as HTMLInputElement).value)).toEqual(["Dutos", "Mão de obra", "Impostos estimados"]);
    expect(texto($('[data-novo-item="1"]'))).toBe("Adicionar função");
  });

  it("adicionar do catálogo: escolhe o produto, o custo atual vem do servidor; sem produto, erro no campo", async () => {
    respostas[`GET ${BASE}/apoio?custos=pTubo`] = { status: 200, corpo: { custos: { pTubo: 96.8 } } };
    await montarGrade();
    await menuCapitulo(0, "Adicionar do catálogo");
    await clicar($("[data-confirmar-catalogo]"));
    expect(texto($("[data-adicionar-catalogo]"))).toContain("Escolha o produto.");
    await clicar($("[data-adicionar-catalogo] [data-busca-select]"));
    await clicar($('[data-opcao="pTubo"]'));
    await digitar($("[data-quantidade-catalogo]"), "78");
    await clicar($("[data-confirmar-catalogo]"));
    expect($("[data-adicionar-catalogo]")).toBeNull();
    expect([cel(0, 1, "descricao")!.value, cel(0, 1, "unidade")!.value, cel(0, 1, "quantidade")!.value, cel(0, 1, "valorUnitario")!.value]).toEqual(["Tubo de cobre 3/8", "m", "78", "96,80"]);
    expect(texto($('[data-item="0-1"] [data-do-catalogo]'))).toBe("Catálogo");
  });

  it("aplicar modelo: o multiplicador, a prévia e os itens no capítulo (para conferir e salvar)", async () => {
    respostas["POST /api/projetos/composicoes/m1/aplicar"] = { status: 200, corpo: { id: null, codigo: null, nome: "Ponto de split × 12 ponto", grupo: "MATERIAL", itens: [
      { id: null, codigo: null, descricao: "Tubo de cobre", unidade: "m", quantidade: 78, valorUnitario: 96.8, etapaId: null, produtoId: "pTubo", cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null },
      { id: null, codigo: null, descricao: "Suporte", unidade: "un", quantidade: 12, valorUnitario: 70, etapaId: null, produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null },
    ] } };
    await montarGrade();
    await menuCapitulo(0, "Aplicar modelo de composição");
    expect(texto($("[data-modelo-aplicar]"))).toBe("Ponto de split (por ponto)");
    await digitar($("[data-multiplicador]"), "12");
    expect(texto($("[data-previa-modelo]"))).toBe("2 itens · cerca de R$ 8.280,00");
    await clicar($("[data-confirmar-aplicar]"));
    expect(pedidos.at(-1)).toMatchObject({ url: "/api/projetos/composicoes/m1/aplicar", corpo: { multiplicador: "12" } });
    expect($$('[data-capitulo="0"] [data-cel$="-descricao"]').map((e) => (e as HTMLInputElement).value)).toEqual(["Split 12.000 BTU/h", "Tubo de cobre", "Suporte"]);
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
    // multiplicador inválido: erro no campo
    await menuCapitulo(0, "Aplicar modelo de composição");
    await digitar($("[data-multiplicador]"), "0");
    await clicar($("[data-confirmar-aplicar]"));
    expect(texto($("[data-aplicar-modelo]"))).toContain("Informe quantas unidades (maior que zero).");
  });

  it("salvar capítulo como modelo: pede a planilha salva; manda o capítulo e as unidades", async () => {
    respostas["POST /api/projetos/composicoes/de-capitulo"] = { status: 201, corpo: { ...COMPOSICAO, id: "m2", nome: "Equipamentos (modelo)" } };
    await montarGrade();
    await digitar(cel(0, 0, "quantidade"), "41"); // sujo
    await menuCapitulo(0, "Salvar capítulo como modelo");
    expect($("[data-salvar-como-modelo]")).toBeNull();
    await clicar($("[data-descartar-planilha]"));
    await menuCapitulo(0, "Salvar capítulo como modelo");
    await digitar($("[data-nome-modelo]"), "Equipamentos (modelo)");
    await digitar($("[data-unidades-modelo]"), "40");
    await clicar($("[data-confirmar-salvar-modelo]"));
    expect(pedidos.find((p) => p.url === "/api/projetos/composicoes/de-capitulo")!.corpo).toEqual({ capituloId: "c1", nome: "Equipamentos (modelo)", unidade: null, unidades: "40" });
    expect($("[data-salvar-como-modelo]")).toBeNull();
  });

  it("os modelos de composição: a lista, criar com erro no campo e o erro do servidor, excluir", async () => {
    respostas["GET /api/projetos/composicoes"] = { status: 200, corpo: { composicoes: [COMPOSICAO] } };
    await montarGrade();
    await clicar($("[data-menu-planilha]"));
    await clicar($$("[role='menuitem']").find((e) => texto(e) === "Modelos de composição"));
    expect([...$('[data-modelo="m1"]')!.querySelectorAll("p")].map(texto)).toEqual(["Ponto de split", "2 itens · R$ 690,00 por ponto · Material"]);
    await clicar($("[data-novo-modelo]"));
    await clicar($("[data-salvar-modelo]"));
    expect(texto($("[data-editor-modelo]"))).toContain("Informe o nome do modelo.");
    await digitar($("[data-nome-modelo]"), "Ponto de split");
    await digitar($('[data-linha-modelo="0"] [data-campo-linha="descricao"]'), "Fita");
    await digitar($('[data-linha-modelo="0"] [data-campo-linha="quantidade"]'), "-1");
    await clicar($("[data-salvar-modelo]"));
    expect($('[data-linha-modelo="0"] [data-campo-linha="quantidade"]')!.getAttribute("aria-invalid")).toBe("true");
    await digitar($('[data-linha-modelo="0"] [data-campo-linha="quantidade"]'), "1");
    await digitar($('[data-linha-modelo="0"] [data-campo-linha="custoUnitario"]'), "35");
    expect(texto($("[data-custo-unidade]"))).toBe("Custo por unidade: R$ 35,00");
    respostas["POST /api/projetos/composicoes"] = { status: 409, corpo: { erro: "Já existe um modelo com este nome.", campos: { nome: "Já existe um modelo com este nome." } } };
    await clicar($("[data-salvar-modelo]"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === "/api/projetos/composicoes")!.corpo).toEqual({ nome: "Ponto de split", unidade: null, grupo: "MATERIAL", ativo: true, itens: [{ descricao: "Fita", unidade: null, quantidade: "1", custoUnitario: "35", produtoId: null }] });
    expect($("[data-nome-modelo]")!.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-editor-modelo]"))).toContain("Já existe um modelo com este nome.");
    await clicar($$("[data-editor-modelo] button").find((b) => texto(b) === "Voltar"));
    await clicar($('[data-modelo="m1"] [data-excluir-modelo]'));
    await clicar($("[data-confirmar-sim]"));
    expect(pedidos.some((p) => p.metodo === "DELETE" && p.url === "/api/projetos/composicoes/m1")).toBe(true);
  });
});

describe("a aba e o Resumo", () => {
  const RESULTADO = {
    receita: 480000, origemReceita: "VALOR_FECHADO", custo: 182800, lucro: 297200, margem: 61.9, temCusto: true,
    grupos: [["MATERIAL", "Material", 115600], ["MAO_DE_OBRA", "Mão de obra", 6000], ["TERCEIROS", "Terceiros", 18000], ["INDIRETOS", "Despesas indiretas", 0], ["IMPOSTOS", "Impostos", 43200]].map(([grupo, rotulo, valor]) => ({ grupo, rotulo, valor })),
  };
  async function montarTela(permissoes: Permissoes, resultado: any) {
    const { ProjetoTela } = await import("@/components/projetos/projeto-tela");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const projeto: any = {
      id: "p1", numero: "OBR-7", titulo: "Sede (fictícia)", descricao: null, clienteId: "c1", unidadeId: null, responsavelId: null, clienteNome: "Condomínio Aurora (fictício)",
      unidadeNome: null, unidadeEndereco: null, responsavelNome: null, dataInicio: "2026-12-01", dataFim: "2026-12-14", dataInicioReal: null, dataEntrega: null, valorFechado: 480000,
      formaRecebimento: null, recebimentoObs: null, situacao: "APROVADO", situacaoMotivo: null, situacaoEm: null, incluiSabado: false, incluiDomingo: false, avancoManual: null,
      avancoManualMotivo: null, avanco: 0, avancoEhManual: false, avancoCalculado: 0, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null }, etapas: [], documentos: [], historico: [],
    };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ProjetoTela, { projeto, opcoes: { usuarios: [], tecnicos: [], equipes: [], tiposOs: [] }, resultado }) })); });
    await esperar();
  }
  it("com Ver custo e margem: o resultado no Resumo e a aba Planilha de custo", async () => {
    await montarTela(permissoesTotais(), RESULTADO);
    expect(blocos($("[data-resumo] [data-resultado-lucro]"))).toBe("Lucro R$ 297.200,00");
    expect(blocos($("[data-resumo] [data-resultado-margem]"))).toBe("Margem 61,9%");
    expect($('[data-aba="custo"]')).toBeTruthy();
    await clicar($("[data-abrir-custo]"));
    expect($("[data-planilha='CUSTO']")).toBeTruthy();
  });
  it("sem a permissão (ou sem o resultado do servidor): nem o resultado nem a aba", async () => {
    await montarTela(montarPermissoes({ projetos: ["visualizar", "editar"] }), null);
    expect($("[data-resultado-previsto]")).toBeNull();
    expect($('[data-aba="custo"]')).toBeNull();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montarTela(permissoesTotais(), null);
    expect($('[data-aba="custo"]')).toBeNull();
  });
});
