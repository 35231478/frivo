// @vitest-environment happy-dom
/**
 * Projetos / obras (O-6, PR A): a aba Aditivos num DOM de verdade (o servidor é um substituto; as regras de dinheiro e o
 * banco estão em projetos-aditivos-pg):
 *  - obra sem aditivo: só o "Novo aditivo" no menu Mais; com aditivo, a aba aparece;
 *  - o resumo com o valor e o prazo original e vigente; a lista;
 *  - o editor: itens novos e acréscimo/supressão, o valor ao vivo, o erro na célula (da tela e do servidor), o corpo enviado;
 *  - o custo só para quem vê custo; quem só visualiza não lança nem aprova;
 *  - o Resumo da obra com o valor original e o vigente; a planilha marca "Aditivo N" e trava quantidade e preço.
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
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}

const API = "/api/projetos/p1/aditivos";
const ITENS = [
  { id: "iA", capitulo: "1 Dutos", codigo: "1.1", descricao: "Duto galvanizado", unidade: "m", quantidade: 120, valorUnitario: 250, medido: 48 },
  { id: "iC", capitulo: "2 Equipamentos", codigo: "2.1", descricao: "Split 36.000 BTU/h", unidade: "un", quantidade: 10, valorUnitario: 6990, medido: 5 },
];
const LISTA = (extra: Record<string, unknown> = {}) => ({
  resumo: { valorOriginal: 480000, aditivos: 1758.24, valorVigente: 481758.24, prazoOriginal: "2027-03-30", prazoVigente: "2027-05-30", aprovados: 1 },
  aditivos: [{ id: "a1", numero: 1, titulo: "Aditivo 1", data: "2027-01-10", tipos: ["ESCOPO", "PRAZO"], situacao: "APROVADO", valor: 1758.24, prazoNovo: "2027-05-30", motivo: "Depósito (fictício)" }],
  itens: ITENS, capitulos: ["Dutos", "Equipamentos"], bloqueioItens: null, proximoNumero: 2, dataFim: "2027-05-30", ativo: true, ...extra,
});
const COM_ADITIVO = { aditivos: { total: 1, aprovados: 1, valor: 1758.24, valorVigente: 481758.24, prazoOriginal: "2027-03-30" }, dataFim: "2027-05-30" };
const ADITIVO_RASCUNHO = {
  id: "a2", numero: 2, titulo: "Aditivo 2", data: "2027-02-10", motivo: "Ajuste (fictício)", tipos: ["VALOR"], situacao: "RASCUNHO", prazoNovo: null, prazoAnterior: null, prazoAtual: "2027-05-30",
  observacao: null, valor: -13980, linhas: [{ id: "l1", tipo: "ALTERACAO", itemId: "iC", capitulo: "Equipamentos", codigo: "2.1", descricao: "Split 36.000 BTU/h", unidade: "un", quantidadeAnterior: 10, quantidade: -2, valorUnitario: 6990, custoUnitario: null, etapaId: null, valor: -13980, medido: 5 }],
  enviadoEm: null, aprovadoEm: null, aprovacaoOrigem: null, aprovadoPorNome: null, recusadoEm: null, recusaMotivo: null, canceladoEm: null, cancelamentoMotivo: null,
  podeEditar: true, podeExcluir: true, podeCancelar: true, podeReabrir: false, podeEnviar: true, podeAprovar: true, podeRecusar: false, caminhoPublico: "/obra/aditivo/x", versao: "v1", eventos: [],
};

describe("obra sem aditivo: só um botão", () => {
  it("a aba não aparece; o 'Novo aditivo' do menu Mais abre o editor; quem só visualiza não vê o botão", async () => {
    respostas[`GET ${API}`] = { status: 200, corpo: LISTA({ resumo: { valorOriginal: 480000, aditivos: 0, valorVigente: 480000, prazoOriginal: "2027-03-30", prazoVigente: "2027-03-30", aprovados: 0 }, aditivos: [] }) };
    await abrir();
    expect($$("[role=tab]").map((t) => texto(t))).not.toContain("Aditivos");
    expect($("[data-dado=valor-vigente]")).toBeNull();
    expect(texto($("[data-dado=valor]"))).toContain("Valor fechado");
    await clicar($("[data-menu-mais]"));
    await clicar($("[data-item-menu=aditivo]") ?? $$("[role=menuitem]").find((b) => texto(b) === "Novo aditivo"));
    expect($("[data-aditivo-aberto=novo]")).toBeTruthy();
    expect(texto($("[data-aditivo-aberto=novo] h2"))).toBe("Aditivo 2");
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-menu-mais]")).toBeNull();
  });
});

describe("a aba Aditivos", () => {
  it("o resumo original × vigente e a lista; o Resumo da obra mostra o valor original e o vigente e o prazo original", async () => {
    respostas[`GET ${API}`] = { status: 200, corpo: LISTA() };
    await abrir(PROJETO(COM_ADITIVO), permissoesTotais(), "aditivos");
    expect($$("[data-resumo-aditivos] [data-resumo]").map((c) => texto(c))).toEqual([
      "Valor originalR$ 480.000,00", "Aditivos aprovados+R$ 1.758,24", "Valor vigenteR$ 481.758,24", "Prazo original30/03/2027", "Prazo vigente30/05/2027",
    ]);
    expect(texto($("[data-aditivo='1']"))).toContain("Escopo e Prazo");
    await abrir(PROJETO(COM_ADITIVO));
    expect(texto($("[data-dado=valor]"))).toBe("Valor originalR$ 480.000,00");
    expect(texto($("[data-dado=valor-vigente]"))).toBe("Valor vigenteR$ 481.758,241 aditivo: +R$ 1.758,24");
    expect(texto($("[data-prazo-original]"))).toBe("Prazo original 30/03/2027 · vigente 30/05/2027");
  });

  it("o editor: item novo e alteração, o valor ao vivo, o erro na célula e o corpo enviado", async () => {
    respostas[`GET ${API}`] = { status: 200, corpo: LISTA() };
    respostas[`POST ${API}`] = { status: 201, corpo: { id: "a2", numero: 2 } };
    respostas[`GET ${API}/a2`] = { status: 200, corpo: ADITIVO_RASCUNHO };
    await abrir(PROJETO(COM_ADITIVO), permissoesTotais(), "aditivos");
    await clicar($("[data-novo-aditivo]"));
    // Salvar vazio: o motivo e a descrição no campo
    await clicar($("[data-salvar-aditivo]"));
    expect(pedidos.filter((p) => p.metodo === "POST")).toHaveLength(0);
    expect(texto($("[data-campo-motivo-aditivo]")?.closest("[data-campo-nome]") ?? null)).toContain("Informe o motivo.");
    await digitar($("[data-campo-motivo-aditivo]"), "Inclusão do depósito (fictício)");
    await digitar($("[data-cel-aditivo='0-descricao']"), "Damper corta-fogo");
    await digitar($("[data-cel-aditivo='0-quantidade']"), "4");
    await digitar($("[data-cel-aditivo='0-valorUnitario']"), "1.234,56");
    expect(texto($("[data-total-linha-aditivo='0']"))).toBe("R$ 4.938,24");
    // Alteração: C −2 (10 → 8): −13.980,00
    await clicar($("[data-nova-alteracao]"));
    await escolher($("[data-cel-aditivo='1-itemId']"), "iC");
    expect(texto($("[data-alteracao-aditivo='1'] [data-contratado-item]"))).toBe("Contratado 10 un · medido 5");
    await digitar($("[data-cel-aditivo='1-quantidade']"), "-2");
    expect(texto($("[data-nova-quantidade='1']"))).toBe("8 un");
    expect(texto($("[data-total-linha-aditivo='1']"))).toBe("−R$ 13.980,00");
    expect(texto($("[data-valor-aditivo]"))).toBe("−R$ 9.041,76");
    expect(texto($("[data-vigente-aditivo]"))).toBe("R$ 472.716,48");
    // O custo só aparece para quem vê custo (aqui não há resultado: sem coluna)
    expect($("[data-cel-aditivo='0-custoUnitario']")).toBeNull();
    // O servidor recusa a supressão: o erro cai na célula
    respostas[`POST ${API}`] = { status: 400, corpo: { erro: "A supressão deixa o item abaixo do já medido (5 un).", campos: { "linhas.1.quantidade": "A supressão deixa o item abaixo do já medido (5 un)." } } };
    await clicar($("[data-salvar-aditivo]"));
    const enviado = pedidos.filter((p) => p.metodo === "POST").at(-1)!.corpo;
    expect(enviado).toMatchObject({ motivo: "Inclusão do depósito (fictício)", tipos: ["ESCOPO"], prazoNovo: null });
    expect(enviado.linhas).toEqual([
      { tipo: "NOVO", itemId: null, capitulo: "Aditivo 2", codigo: "", descricao: "Damper corta-fogo", unidade: "", quantidade: "4", valorUnitario: "1.234,56", custoUnitario: null, etapaId: null },
      { tipo: "ALTERACAO", itemId: "iC", capitulo: "", codigo: "", descricao: "", unidade: "", quantidade: "-2", valorUnitario: "", custoUnitario: null, etapaId: null },
    ]);
    expect(texto($("[data-cel-aditivo='1-quantidade']")?.closest("[data-campo-nome]") ?? null)).toContain("abaixo do já medido (5 un)");
    // Prazo: o campo aparece com o tipo
    expect($("[data-campo-nome=prazoNovo]")).toBeNull();
    await clicar($("[data-tipo-aditivo=PRAZO]"));
    expect($("[data-campo-nome=prazoNovo]")).toBeTruthy();
  });

  it("com Ver custo e margem, o acréscimo também leva o custo (a supressão não)", async () => {
    respostas[`GET ${API}`] = { status: 200, corpo: LISTA() };
    respostas[`GET ${API}/a2`] = { status: 200, corpo: ADITIVO_RASCUNHO };
    respostas[`POST ${API}`] = { status: 201, corpo: { id: "a2", numero: 2 } };
    const [{ ProjetoAditivos }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-aditivos"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ProjetoAditivos, { projeto: PROJETO(COM_ADITIVO), verCusto: true }) }));
    await clicar($("[data-novo-aditivo]"));
    await digitar($("[data-campo-motivo-aditivo]"), "Mais uma sala (fictício)");
    await clicar($("[data-nova-alteracao]"));
    await escolher($("[data-cel-aditivo='1-itemId']"), "iC");
    await digitar($("[data-cel-aditivo='1-quantidade']"), "-1");
    expect($("[data-cel-aditivo='1-custoUnitario']")).toBeNull();
    await digitar($("[data-cel-aditivo='1-quantidade']"), "1");
    await digitar($("[data-cel-aditivo='1-custoUnitario']"), "4.200,00");
    await digitar($("[data-cel-aditivo='0-descricao']"), "Dreno");
    await digitar($("[data-cel-aditivo='0-quantidade']"), "1");
    await digitar($("[data-cel-aditivo='0-valorUnitario']"), "10");
    await clicar($("[data-salvar-aditivo]"));
    expect(pedidos.filter((p) => p.metodo === "POST").at(-1)!.corpo.linhas[1]).toMatchObject({ tipo: "ALTERACAO", itemId: "iC", quantidade: "1", custoUnitario: "4.200,00" });
  });

  it("o rascunho aberto: enviar, aprovar e excluir; quem só visualiza vê a leitura", async () => {
    respostas[`GET ${API}`] = { status: 200, corpo: LISTA({ aditivos: [{ ...LISTA().aditivos[0], id: "a2", numero: 2, titulo: "Aditivo 2", situacao: "RASCUNHO", tipos: ["VALOR"], valor: -13980, prazoNovo: null }] }) };
    respostas[`GET ${API}/a2`] = { status: 200, corpo: ADITIVO_RASCUNHO };
    await abrir(PROJETO(COM_ADITIVO), permissoesTotais(), "aditivos");
    await clicar($("[data-aditivo='2']"));
    expect($("[data-enviar-aditivo]")).toBeTruthy();
    expect($("[data-aprovar-aditivo]")).toBeTruthy();
    expect($("[data-excluir-aditivo]")).toBeTruthy();
    expect($("[data-cancelar-aditivo]")).toBeNull();
    expect(texto($("[data-valor-aditivo]"))).toBe("−R$ 13.980,00");
    // O aditivo é "aprovado" no botão e na janela; o arquivo pelo botão do sistema, sem o seletor do navegador à vista
    await clicar($("[data-aprovar-aditivo]"));
    expect(document.body.textContent).not.toContain("Marcar como aprovada");
    expect(texto($("[data-aprovar-dialogo] label.btn-secondary"))).toBe("Escolher arquivo");
    expect($("[data-aprovar-dialogo] input[type=file]")!.className).toBe("sr-only");
    await abrir(PROJETO(COM_ADITIVO), montarPermissoes({ projetos: ["visualizar"] }), "aditivos");
    expect($("[data-novo-aditivo]")).toBeNull();
    await clicar($("[data-aditivo='2']"));
    expect($("[data-enviar-aditivo]")).toBeNull();
    expect($("[data-salvar-aditivo]")).toBeNull();
    expect($("[data-campo-motivo-aditivo]")).toBeNull();
    expect($("[data-pdf-aditivo]")?.getAttribute("href")).toBe(`${API}/a2/pdf`);
  });
});

describe("a planilha do contrato com aditivo", () => {
  it("marca a origem 'Aditivo N', trava quantidade e preço e não deixa excluir; compara com o valor vigente", async () => {
    respostas["GET /api/projetos/p1/planilhas/contrato"] = { status: 200, corpo: {
      planilha: "CONTRATO", total: 481758.24, valorFechado: 480000, diasPrazo: null, versao: "v1", medido: null,
      capitulos: [{ id: "k1", codigo: "1", nome: "Dutos", grupo: null, subtotal: 41938.24, itens: [
        { id: "iA", codigo: "1.1", descricao: "Duto galvanizado", unidade: "m", quantidade: 148, valorUnitario: 250, etapaId: null, origem: "CONTRATO", produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null },
        { id: "iD", codigo: "1.3", descricao: "Damper corta-fogo", unidade: "un", quantidade: 4, valorUnitario: 1234.56, etapaId: null, origem: "ADITIVO", produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null },
      ] }],
      aditivos: { origem: { iD: "Aditivo 1" }, alterados: { iA: "Aditivo 1" } },
    } };
    await abrir(PROJETO(COM_ADITIVO), permissoesTotais(), "contrato");
    expect(texto($("[data-origem-aditivo=iD]"))).toBe("Aditivo 1");
    expect(texto($("[data-origem-aditivo=iA]"))).toBe("Alterado pelo Aditivo 1");
    expect(($("[data-cel='0-1-quantidade']") as HTMLInputElement).readOnly).toBe(true);
    expect(($("[data-cel='0-1-valorUnitario']") as HTMLInputElement).readOnly).toBe(true);
    expect(($("[data-cel='0-1-descricao']") as HTMLInputElement).readOnly).toBe(false);
    expect($$("[data-item] [data-excluir-item]")).toHaveLength(0);
    expect(texto($("[data-planilha-resumo]"))).toContain("valor vigente R$ 481.758,24");
  });
});
