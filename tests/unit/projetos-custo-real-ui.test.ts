// @vitest-environment happy-dom
/**
 * Projetos / obras (O-3, PR B): o consumo, as sobras e o custo real num DOM de verdade (o servidor é um substituto; as
 * regras de dinheiro e o banco estão em projetos-custo-real-regras e projetos-custo-real-pg):
 *  - o "Não previsto" destacado na aba Materiais, sem Reservar;
 *  - Devolver sobras: a lista, o que vai ao servidor, a recusa no campo;
 *  - o Custo real no Resumo, só para quem vê o custo; por pessoa só quando o servidor manda;
 *  - o campo Obra na conta a pagar (e a conta da nota sem ele).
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


const SOBRAS = [
  { materialId: "m1", osId: "os1", osNumero: "OS-1301", osStatus: "CONCLUIDA", etapaId: "et0", produtoId: "tubo", descricao: "Tubo de cobre 1/4 (fictício)", unidade: "m", quantidade: 7 },
  { materialId: "m2", osId: "os2", osNumero: "OS-1302", osStatus: "AGENDADA", etapaId: "et1", produtoId: "tubo", descricao: "Tubo de cobre 1/4 (fictício)", unidade: "m", quantidade: 4 },
];
const MAT_COM = (extra: Record<string, unknown> = {}) => ({
  ...MATERIAIS(),
  linhas: [...MATERIAIS().linhas, LINHA({ produtoId: "fita", naoPrevisto: true, descricao: "Fita aluminizada (fictícia)", unidade: "rl", previsto: 0, emEstoque: 7, usado: 3, saldo: -3, falta: 0, faltaHorizonte: 0,
    etapas: [{ etapaId: "et0", nome: "Infraestrutura", dataInicio: null, previsto: 0, usado: 3, restante: 0, falta: 0, noHorizonte: true }] })],
  sobras: SOBRAS, ...extra,
});

describe("Não previsto e sobras", () => {
  it("o material usado fora da planilha aparece destacado, sem Reservar", async () => {
    await abrirMateriais(permissoesTotais(), MAT_COM() as never);
    const l = $("[data-material='fita']")!;
    expect(l.getAttribute("data-nao-previsto")).toBe("true");
    expect(texto(l.querySelector("[data-selo-nao-previsto]"))).toBe("Não previsto");
    expect(l.querySelector("[data-reservar]")).toBeNull();
    expect(texto($("[data-material-cartao='fita'] [data-selo-nao-previsto]"))).toBe("Não previsto");
  });

  it("Devolver sobras: todas marcadas; desmarcar tira; o que vai ao servidor; a recusa cai no campo", async () => {
    await abrirMateriais(permissoesTotais(), MAT_COM() as never);
    await clicar($("[data-devolver-sobras]"));
    expect(texto($("[data-devolver-sobras-modal]"))).toContain("OS-1301 · Infraestrutura");
    expect(($$("[data-sobra]") as HTMLInputElement[]).map((c) => c.checked)).toEqual([true, true]);
    await clicar($("[data-sobra='m2']"));
    respostas["POST /api/projetos/p1/materiais/sobras"] = { status: 409, corpo: { erro: "Há material que não é sobra desta obra. Recarregue a página.", campos: { materiais: "Há material que não é sobra desta obra. Recarregue a página." } } };
    await clicar($("[data-confirmar-devolucao]"));
    expect(pedidos.at(-1)!.corpo).toEqual({ materiais: ["m1"] });
    expect(texto($("[data-devolver-sobras-modal]"))).toContain("Há material que não é sobra desta obra.");
    respostas["POST /api/projetos/p1/materiais/sobras"] = { status: 200, corpo: { devolvidos: 1, avisos: [] } };
    await clicar($("[data-confirmar-devolucao]"));
    expect(texto(document.body)).toContain("1 sobra devolvida ao estoque.");
    expect($("[data-devolver-sobras-modal]")).toBeNull();
    // Nada marcado: não chama o servidor
    await clicar($("[data-devolver-sobras]"));
    await clicar($("[data-sobra='m1']")); await clicar($("[data-sobra='m2']"));
    const antes = pedidos.length;
    await clicar($("[data-confirmar-devolucao]"));
    expect(pedidos.length).toBe(antes);
  });

  it("a etapa filtra as sobras; sem sobra ou sem Separar material, não há o botão", async () => {
    await abrirMateriais(permissoesTotais(), MAT_COM() as never);
    await escolher($("[data-filtro-etapa]"), "et1");
    await clicar($("[data-devolver-sobras]"));
    expect($$("[data-sobra]").map((c) => c.getAttribute("data-sobra"))).toEqual(["m2"]);
    await abrirMateriais(permissoesTotais(), MAT_COM({ sobras: [] }) as never);
    expect($("[data-devolver-sobras]")).toBeNull();
    await abrirMateriais(montarPermissoes({ projetos: ["visualizar"], estoque: ["visualizar"] }), MAT_COM() as never);
    expect($("[data-devolver-sobras]")).toBeNull();
  });
});

const CUSTO = (extra: Record<string, unknown> = {}) => ({
  grupos: [
    { grupo: "MATERIAL", rotulo: "Material", valor: 1274.5 }, { grupo: "MAO_DE_OBRA", rotulo: "Mão de obra", valor: 560 }, { grupo: "TERCEIROS", rotulo: "Terceiros e outros", valor: 4800 },
    { grupo: "INDIRETOS", rotulo: "Despesas indiretas", valor: 85.4 }, { grupo: "IMPOSTOS", rotulo: "Impostos", valor: 0 },
  ],
  total: 6719.9,
  material: { estoque: 292.5, notas: 940, despesas: 42, semCusto: 0, itens: [] },
  maoDeObra: { horas: 36, valor: 560, horasSemCusto: 8, horasCustoDeHoje: 0, pessoas: [{ tecnicoId: "rita", nome: "Rita Campos (fictícia)", horas: 28, custoHora: 20, valor: 560 }, { tecnicoId: "bruno", nome: "Bruno Lima (fictício)", horas: 8, custoHora: null, valor: 0 }] },
  despesas: 85.4, servicos: 0, contas: { total: 4800, itens: [{ id: "cp1", numero: "CP-2027-0001", descricao: "Içamento (fictício)", valor: 4800 }] },
  ...extra,
});
const RESULTADO = { receita: 480000, origemReceita: "VALOR_FECHADO", grupos: [], custo: 1200, lucro: 478800, margem: 99.8, temCusto: true };

describe("o Custo real no Resumo", () => {
  it("por grupo e de onde veio; as horas sem custo à vista; por pessoa e as contas", async () => {
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, custoReal: CUSTO() });
    expect(texto($("[data-custo-real-total]"))).toBe("R$ 6.719,90");
    expect(texto($("[data-grupo-real='TERCEIROS']"))).toBe("Terceiros e outros R$ 4.800,00");
    expect($$("[data-fonte]").map((f) => texto(f))).toEqual([
      "Material do estoqueR$ 292,50", "Compras fora do estoqueR$ 940,00", "Compras em campoR$ 42,00", "Mão de obra · 36 hR$ 560,00", "Despesas de campoR$ 85,40", "Contas a pagar da obraR$ 4.800,00",
    ]);
    expect(texto($("[data-horas-sem-custo]"))).toBe("8 h sem custo no Custo de pessoal");
    expect(texto($("[data-pessoa='rita']"))).toBe("Rita Campos (fictícia) · 28 h × R$ 20,00R$ 560,00");
    expect(texto($("[data-pessoa='bruno']"))).toBe("Bruno Lima (fictício) · 8 h—");
    expect($("[data-custo-contas] a")!.getAttribute("href")).toBe("/financeiro/contas-pagar/cp1");
  });

  it("sem Custo de pessoal o servidor não manda as pessoas: só o grupo; sem Ver custo e margem, nada", async () => {
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, custoReal: CUSTO({ maoDeObra: { horas: 36, valor: 560, horasSemCusto: 0, pessoas: null } }) });
    expect($("[data-custo-pessoas]")).toBeNull();
    expect(texto($("[data-grupo-real='MAO_DE_OBRA']"))).toBe("Mão de obra R$ 560,00");
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }), "resumo", false, { resultado: RESULTADO, custoReal: CUSTO() });
    expect($("[data-custo-real]")).toBeNull();
  });

  it("caminho curto: sem planilha de custo e sem custo nenhum, o cartão não aparece", async () => {
    const zerado = CUSTO({ total: 0 });
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: { ...RESULTADO, temCusto: false }, custoReal: zerado });
    expect($("[data-custo-real]")).toBeNull();
  });
});

describe("as horas pelo custo de hoje e o Recalcular", () => {
  const MO = (horasCustoDeHoje: number) => CUSTO({ maoDeObra: { ...CUSTO().maoDeObra, horasCustoDeHoje } });
  it("as horas antigas aparecem pelo custo de hoje; Recalcular chama o servidor e atualiza a tela", async () => {
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, custoReal: MO(12.5) });
    expect(texto($("[data-horas-custo-de-hoje]"))).toBe("12,5 h pelo custo de hojeRecalcular");
    respostas["POST /api/projetos/p1/custo-real/recalcular"] = { status: 200, corpo: { atividades: 2, horas: 12.5, valor: 250 } };
    await clicar($("[data-recalcular-mao-de-obra]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.url)).toEqual(["/api/projetos/p1/custo-real/recalcular"]);
    expect(navegacao.refresh).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Custo da mão de obra recalculado.");
  });

  it("a recusa do servidor aparece no aviso e a tela não recarrega", async () => {
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, custoReal: MO(4) });
    respostas["POST /api/projetos/p1/custo-real/recalcular"] = { status: 409, corpo: { erro: "Todas as horas da obra já estão com o custo congelado." } };
    await clicar($("[data-recalcular-mao-de-obra]"));
    expect(document.body.textContent).toContain("Todas as horas da obra já estão com o custo congelado.");
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });

  it("sem Custo de pessoal, sem Editar ou com a obra inativa, o aviso fica sem o botão; tudo congelado, sem aviso", async () => {
    const semFolha = permissoesTotais(); semFolha.financeiro = { ...semFolha.financeiro, folha: false };
    const semEditar = permissoesTotais(); semEditar.projetos = { ...semEditar.projetos, editar: false };
    for (const [perm, proj] of [[semFolha, PROJETO()], [semEditar, PROJETO()], [permissoesTotais(), PROJETO({ ativo: false })]] as const) {
      await abrir(proj, perm, "resumo", false, { resultado: RESULTADO, custoReal: MO(4) });
      expect(texto($("[data-horas-custo-de-hoje]"))).toBe("4 h pelo custo de hoje");
      expect($("[data-recalcular-mao-de-obra]")).toBeNull();
    }
    await abrir(PROJETO(), permissoesTotais(), "resumo", false, { resultado: RESULTADO, custoReal: MO(0) });
    expect($("[data-horas-custo-de-hoje]")).toBeNull();
  });
});

describe("o campo Obra na conta a pagar", () => {
  const CONTA = {
    id: "cp9", numero: "CP-2027-0009", contraparteId: "f1", fornecedorTexto: null, fornecedorCnpj: null, colaborador: null,
    descricao: "Andaime (fictício)", valorTotal: 900, valorPago: 0, dataVencimento: null, dataCompetencia: null, previsaoPagamento: null,
    formaPagamento: null, contaBancariaId: null, categoriaId: null, centroCustoId: null, codigoReferencia: null, observacao: null,
    linhaDigitavel: null, projetoId: "p2", rateio: [], recorrenciaId: null, recorrenciaSemFim: false, contraparteTravada: null, aceitaObra: true,
  };
  async function editar(extra: Record<string, unknown> = {}) {
    respostas["GET /api/projetos?incluir=p2"] = { status: 200, corpo: [{ id: "p1", rotulo: "OBR-7 — Sede (fictícia)" }, { id: "p2", rotulo: "OBR-8 — Loja (fictícia)" }] };
    const [{ EditarDespesa }, { PermissoesProvider }] = await Promise.all([import("@/components/financeiro/lancamento/editar-despesa"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(EditarDespesa, { conta: { ...CONTA, ...extra } }) }));
  }

  it("editar: a obra da conta vem marcada e vai no corpo; a recusa do servidor cai no campo", async () => {
    await editar();
    const sel = $("[data-campo-obra-conta]") as HTMLSelectElement;
    expect(sel.value).toBe("p2");
    await escolher(sel, "p1");
    respostas["PUT /api/contas-pagar/cp9"] = { status: 409, corpo: { erro: "A obra está inativa. Reative para alterar.", campos: { projetoId: "A obra está inativa. Reative para alterar." } } };
    await clicar($("[data-salvar]"));
    const put = pedidos.find((p) => p.metodo === "PUT")!;
    expect(put.corpo.projetoId).toBe("p1");
    expect($("[data-campo-nome='projetoId']")!.hasAttribute("data-campo-com-erro")).toBe(true);
  });

  it("na Nova despesa, a obra fica na linha da categoria, depois do código de referência", async () => {
    respostas["GET /api/projetos"] = { status: 200, corpo: [{ id: "p1", rotulo: "OBR-7 — Sede (fictícia)" }] };
    const [{ NovaDespesa }, { PermissoesProvider }] = await Promise.all([import("@/components/financeiro/lancamento/nova-despesa"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(NovaDespesa, { contaPadraoId: null } as never) }));
    const obra = $("[data-campo-obra-conta]")!, codigo = $("[data-campo-nome='codigoReferencia']")!;
    expect($$("[data-campo-obra-conta]")).toHaveLength(1);
    expect(obra.closest("[data-encaixe=categoria]")!.parentElement).toBe(codigo.parentElement);
    expect(codigo.compareDocumentPosition(obra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sem aceitar obra, o campo não aparece", async () => {
    await editar({ aceitaObra: false });
    expect($("[data-campo-obra-conta]")).toBeNull();
  });

  it("quem aceita obra: a conta da nota de compra, do reembolso e do colaborador não; sem Projetos ou sem ver obras também não", async () => {
    const { aceitaObraNoEditar } = await import("@/lib/financeiro/lancamento");
    expect(aceitaObraNoEditar({}, true, true)).toBe(true);
    expect(aceitaObraNoEditar({ notaCompraId: "n1" }, true, true)).toBe(false);
    expect(aceitaObraNoEditar({ reembolsoTipo: "AGRUPADO" }, true, true)).toBe(false);
    expect(aceitaObraNoEditar({ tecnicoId: "t1" }, true, true)).toBe(false);
    // a conta da despesa de campo paga pela empresa já entra no custo da obra pela despesa (varredura 22/12)
    expect(aceitaObraNoEditar({ despesaCampo: { id: "d1" } }, true, true)).toBe(false);
    expect(aceitaObraNoEditar({}, false, true)).toBe(false);
    expect(aceitaObraNoEditar({}, true, false)).toBe(false);
  });
});
