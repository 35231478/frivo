// @vitest-environment happy-dom
/**
 * Projetos / obras (O-5, PR D) — a sugestão de contrato ou PMOC nas telas, em DOM real (React de verdade, fetch
 * simulado): o cartão no Resumo e no alto da aba Entrega (o texto, os links com os parâmetros certos, cada botão pela
 * permissão e pelo módulo, o "Agora não"), o contrato novo preenchido pela URL (os locais do cliente e a descrição) e o
 * PMOC novo preenchido (o cliente, o local e os equipamentos, que entram só depois de criar o plano); o selo "Obrigatório
 * por lei" com a dica, o total do local e os equipamentos sem capacidade. Dados fictícios.
 *   npx vitest run tests/unit/projetos-sugestao-ui
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";
import type { SugestaoTela } from "@/lib/projetos/sugestao-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), sp: new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: nav.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => nav.sp }));

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeAll(async () => { await import("@/components/forms/contrato-form"); }, 120_000);
beforeEach(() => {
  nav.push.mockClear(); nav.refresh.mockClear(); nav.sp = new URLSearchParams();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = (init?.method ?? "GET").toUpperCase();
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo);
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

/* ───────── o cartão da sugestão ───────── */

const OPCOES: OpcoesProjeto = { usuarios: [], tecnicos: [], equipes: [], tiposOs: [] };
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: null,
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: null, responsavelNome: null,
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: "2027-03-15", valorFechado: null, formaRecebimento: null, recebimentoObs: null, planoRecebimento: null,
  situacao: "ENTREGUE", situacaoMotivo: null, situacaoEm: null, incluiSabado: false, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 100, avancoEhManual: false, avancoCalculado: 100, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [], documentos: [], historico: [], ...extra,
});
const SUGESTAO = (extra: Partial<SugestaoTela> = {}): SugestaoTela => ({
  contrato: true, pmoc: true, equipamentos: 3, semCobertura: ["e1", "e2", "e3"], numero: "OBR-7", clienteId: "c1", unidadeIds: ["u1"], unidadeIdPmoc: "u1",
  pmocObrigatorio: false, capacidadeBtuh: 36_000, semCapacidade: 0,
  linkContrato: "/contratos/novo?clienteId=c1&unidadeIds=u1&origemObra=OBR-7", linkPmoc: "/pmoc/novo?clienteId=c1&unidadeId=u1&equipamentoIds=e1,e2,e3&origemObra=OBR-7", ...extra,
});
async function abrirObra(sugestao: SugestaoTela | null = SUGESTAO(), permissoes: Permissoes = permissoesTotais(), opcoes: { aba?: string; desligados?: string[] } = {}) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([
    import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider"),
  ]);
  await montar(createElement(ModulosProvider, { desligados: opcoes.desligados ?? [], children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes,
    children: createElement("div", null, createElement(ProjetoTela, { projeto: PROJETO(), opcoes: OPCOES, abaInicial: opcoes.aba, sugestao }), createElement(Avisos)) }) }));
}
const botoesDoCartao = () => $$("[data-sugestao-obra] a, [data-sugestao-obra] button").map((b) => texto(b));

describe("o cartão da sugestão", () => {
  it("no Resumo: o texto e os dois links com o cliente, os locais, os equipamentos e a obra; 'Agora não'", async () => {
    await abrirObra();
    const cartao = $("[data-resumo] [data-sugestao-obra]");
    expect(cartao).toBeTruthy();
    expect(texto($("[data-sugestao-texto]"))).toBe("3 equipamentos instalados sem contrato de manutenção nem plano PMOC");
    expect(botoesDoCartao()).toEqual(["Criar contrato de manutenção", "Criar plano PMOC", "Agora não"]);
    expect($("[data-criar-contrato-obra]")!.getAttribute("href")).toBe("/contratos/novo?clienteId=c1&unidadeIds=u1&origemObra=OBR-7");
    expect($("[data-criar-pmoc-obra]")!.getAttribute("href")).toBe("/pmoc/novo?clienteId=c1&unidadeId=u1&equipamentoIds=e1,e2,e3&origemObra=OBR-7");
    // Só leva à tela: nada foi pedido ao servidor
    expect(pedidos.filter((p) => p.metodo !== "GET")).toEqual([]);
  });

  it("no alto da aba Entrega, antes das seções", async () => {
    respostas["GET /api/projetos/p1/entrega"] = { status: 500, corpo: { erro: "fora do teste" } };
    await abrirObra(SUGESTAO(), permissoesTotais(), { aba: "entrega" });
    const cartao = $("[data-sugestao-obra]")!;
    expect(cartao).toBeTruthy();
    expect(cartao.compareDocumentPosition($("[data-erro-entrega]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("cada botão pela permissão: criar contrato; criar PMOC e o módulo PMOC ligado; 'Agora não' com Projetos › Editar; sem nenhum dos dois, sem cartão", async () => {
    await abrirObra(SUGESTAO(), montarPermissoes({ projetos: ["visualizar", "editar"], contratos: ["criar"] }));
    expect(botoesDoCartao()).toEqual(["Criar contrato de manutenção", "Agora não"]);
    expect(texto($("[data-sugestao-texto]"))).toBe("3 equipamentos instalados sem contrato de manutenção");
    await abrirObra(SUGESTAO(), montarPermissoes({ projetos: ["visualizar"], pmoc: ["criar"] }));
    expect(botoesDoCartao()).toEqual(["Criar plano PMOC"]);
    await abrirObra(SUGESTAO(), montarPermissoes({ projetos: ["visualizar", "editar"], contratos: ["criar"], pmoc: ["criar"] }), { desligados: ["pmoc"] });
    expect(botoesDoCartao()).toEqual(["Criar contrato de manutenção", "Agora não"]);
    await abrirObra(SUGESTAO(), montarPermissoes({ projetos: ["visualizar", "editar"], contratos: ["visualizar"], pmoc: ["visualizar", "editar"] }));
    expect($("[data-sugestao-obra]")).toBeNull();
    await abrirObra(null);
    expect($("[data-sugestao-obra]")).toBeNull();
  });

  it("'Agora não': o pedido, o cartão some e a tela relê; a recusa do servidor fica no aviso", async () => {
    await abrirObra();
    await clicar($("[data-dispensar-sugestao]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.url)).toEqual(["/api/projetos/p1/sugestao/dispensar"]);
    expect($("[data-sugestao-obra]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalled();
    respostas["POST /api/projetos/p1/sugestao/dispensar"] = { status: 409, corpo: { erro: "Não há sugestão para esta obra." } };
    await abrirObra();
    await clicar($("[data-dispensar-sugestao]"));
    expect($("[data-sugestao-obra]")).toBeTruthy();
    expect(texto($$("[data-toast='erro'] [data-toast-texto]").at(-1) ?? null)).toBe("Não há sugestão para esta obra.");
  });
});

describe("o PMOC obrigatório por lei no cartão", () => {
  const OBRIGATORIO = (extra: Partial<SugestaoTela> = {}) => SUGESTAO({
    pmocObrigatorio: true, capacidadeBtuh: 72_000, semCapacidade: 3, motivoPmoc: "Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de 60.000 BTU/h precisam de PMOC.", ...extra,
  });

  it("a partir do limite: o selo com a dica da lei, o total do local e os equipamentos sem capacidade", async () => {
    await abrirObra(OBRIGATORIO());
    expect(texto($("[data-sugestao-obra] [data-selo-pmoc-obrigatorio]"))).toBe("Obrigatório por lei");
    const dica = $("[data-pmoc-obrigatorio] [data-dica]")!;
    expect(dica.getAttribute("aria-label")).toBe("Ajuda: PMOC obrigatório");
    expect(texto(document.getElementById(dica.getAttribute("aria-describedby")!))).toBe("Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de 60.000 BTU/h precisam de PMOC.");
    expect(texto($("[data-total-local]"))).toBe("Total no local: 72.000 BTU/h");
    expect(texto($("[data-sem-capacidade]"))).toBe("3 equipamentos sem capacidade em BTU/h ou TR");
    // Os botões e o texto não mudam
    expect(texto($("[data-sugestao-texto]"))).toBe("3 equipamentos instalados sem contrato de manutenção nem plano PMOC");
    expect(botoesDoCartao().filter((b) => b !== "")).toEqual(["Criar contrato de manutenção", "Criar plano PMOC", "Agora não"]);
  });

  it("todos com capacidade: sem a linha dos sem capacidade; 1 só: no singular", async () => {
    await abrirObra(OBRIGATORIO({ semCapacidade: 0 }));
    expect($("[data-selo-pmoc-obrigatorio]")).toBeTruthy();
    expect($("[data-sem-capacidade]")).toBeNull();
    await abrirObra(OBRIGATORIO({ semCapacidade: 1 }));
    expect(texto($("[data-sem-capacidade]"))).toBe("1 equipamento sem capacidade em BTU/h ou TR");
  });

  it("abaixo do limite: sem selo nem total; o aviso dos sem capacidade aparece (pode ser o que falta para chegar ao limite)", async () => {
    await abrirObra(SUGESTAO({ semCapacidade: 2 }));
    expect($("[data-sugestao-obra]")).toBeTruthy();
    expect($("[data-pmoc-obrigatorio]")).toBeNull();
    expect($("[data-selo-pmoc-obrigatorio]")).toBeNull();
    expect($("[data-sugestao-obra] [data-dica]")).toBeNull();
    expect($("[data-total-local]")).toBeNull();
    expect(texto($("[data-sem-capacidade]"))).toBe("2 equipamentos sem capacidade em BTU/h ou TR");
    // Sem nenhum sem capacidade, o cartão fica exatamente como antes
    await abrirObra(SUGESTAO({ semCapacidade: 0 }));
    expect($("[data-sem-capacidade]")).toBeNull();
  });

  it("sem poder criar o PMOC, o selo não aparece (é da parte do PMOC)", async () => {
    await abrirObra(OBRIGATORIO(), montarPermissoes({ projetos: ["visualizar"], contratos: ["criar"] }));
    expect(botoesDoCartao()).toEqual(["Criar contrato de manutenção"]);
    expect($("[data-selo-pmoc-obrigatorio]")).toBeNull();
  });
});

/* ───────── o contrato novo preenchido ───────── */

describe("o contrato novo pela sugestão", () => {
  const CLIENTE = { id: "c1", nome: "Condomínio Aurora (fictício)", endereco: "Rua A", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO" };
  async function abrirContrato(busca: string) {
    nav.sp = new URLSearchParams(busca);
    respostas["GET /api/clientes"] = { status: 200, corpo: [{ id: "c1", nome: CLIENTE.nome }] };
    respostas["GET /api/clientes/c1"] = { status: 200, corpo: CLIENTE };
    // A Torre A tem o endereço do cliente: sem a sugestão, é ela que entra sozinha
    respostas["GET /api/unidades?clienteId=c1"] = { status: 200, corpo: [{ id: "u1", nome: "Casa de máquinas", logradouro: "Rua C", numero: "1" }, { id: "u2", nome: "Torre A", logradouro: "Rua A", numero: "10" }] };
    respostas["POST /api/contratos"] = { status: 200, corpo: { id: "ct-novo" } };
    const [{ ContratoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/contrato-form"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContratoForm, {}) }));
  }

  it("os locais da URL (só os do cliente) e a descrição com a obra; sem o endereço sugerido; vão ao salvar", async () => {
    await abrirContrato("clienteId=c1&unidadeIds=u1,uOutroCliente&origemObra=OBR-7");
    expect($$("[data-local]").map((e) => e.getAttribute("data-local"))).toEqual(["u1"]);
    expect($("[data-local-pendente]")).toBeNull();
    expect($<HTMLTextAreaElement>("[data-descricao-servicos]")!.value).toBe("Manutenção dos equipamentos da obra OBR-7");
    expect(pedidos.filter((p) => p.metodo === "POST")).toEqual([]);
    // O contrato ativo não se salva sem item com valor
    await clicar([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Linha em branco")) ?? null);
    await digitar(document.querySelector("[data-itens-contrato] [aria-label='Descrição do item']") as HTMLInputElement, "Visita mensal");
    await digitar(document.querySelector("[data-itens-contrato] [data-campo='unitario']") as HTMLInputElement, "100");
    await clicar(botao("Salvar"));
    const post = pedidos.find((p) => p.metodo === "POST" && p.url === "/api/contratos")!;
    expect(post.corpo).toMatchObject({ clienteId: "c1", unidadeIds: ["u1"], descricaoServicos: "Manutenção dos equipamentos da obra OBR-7", tipo: "MANUTENCAO_PREVENTIVA" });
  });

  it("sem os parâmetros, como antes: o local com o endereço do cliente e a descrição vazia", async () => {
    await abrirContrato("clienteId=c1");
    expect($$("[data-local]").map((e) => e.getAttribute("data-local"))).toEqual(["u2"]);
    expect($<HTMLTextAreaElement>("[data-descricao-servicos]")!.value).toBe("");
  });
});

/* ───────── o PMOC novo preenchido ───────── */

describe("o PMOC novo pela sugestão", () => {
  const DA_OBRA = { clienteId: "c1", unidadeId: "u1", equipamentoIds: ["e1", "e2"], numero: "OBR-7" };
  async function abrirPmoc(daObra: typeof DA_OBRA | null) {
    respostas["GET /api/clientes"] = { status: 200, corpo: [{ id: "c1", nome: "Condomínio Aurora (fictício)", nomeFantasia: null, cpfCnpj: "11222333000181" }, { id: "c2", nome: "Outro (fictício)", nomeFantasia: null, cpfCnpj: "22333444000181" }] };
    respostas["GET /api/unidades?clienteId=c1"] = { status: 200, corpo: [{ id: "u1", nome: "Torre A" }, { id: "u2", nome: "Torre B" }] };
    respostas["POST /api/pmocs"] = { status: 201, corpo: { id: "pNovo" } };
    const { Avisos } = await import("@/components/ui/avisos");
    const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, createElement(PmocEditor, { daObra }), createElement(Avisos)) }));
    await digitar($("input[aria-label='Nome do PMOC']"), "PMOC 2027 — Torre A (fictício)");
  }
  const posts = () => pedidos.filter((p) => p.metodo === "POST");

  it("o cliente e o local escolhidos; nada criado antes de salvar; criado o plano, os equipamentos entram e abre a aba", async () => {
    await abrirPmoc(DA_OBRA);
    expect(texto($("[data-campo-nome='clienteId'] button"))).toContain("Condomínio Aurora (fictício)");
    expect(texto($("[data-campo-nome='unidadeId'] button"))).toContain("Torre A");
    expect(texto($("[data-equipamentos-da-obra]"))).toBe("2 equipamentos da obra OBR-7 entram no plano ao salvar.");
    expect(posts()).toEqual([]);
    await clicar(botao("Criar PMOC"));
    expect(posts().map((p) => p.url)).toEqual(["/api/pmocs", "/api/pmocs/pNovo/equipamentos"]);
    expect(posts()[0].corpo).toMatchObject({ clienteId: "c1", unidadeId: "u1", status: "RASCUNHO" });
    expect(posts()[1].corpo).toEqual({ equipamentoIds: ["e1", "e2"] });
    expect(nav.push).toHaveBeenCalledWith("/pmoc/pNovo?aba=equipamentos&criado=1");
  });

  it("a recusa dos equipamentos: o plano fica criado, o aviso diz o porquê e abre a aba", async () => {
    respostas["POST /api/pmocs/pNovo/equipamentos"] = { status: 400, corpo: { erro: "A seleção tem equipamento inativo ou de outro cliente." } };
    await abrirPmoc(DA_OBRA);
    await clicar(botao("Criar PMOC"));
    expect(texto($$("[data-toast='erro'] [data-toast-texto]").at(-1) ?? null)).toBe("A seleção tem equipamento inativo ou de outro cliente.");
    expect(nav.push).toHaveBeenCalledWith("/pmoc/pNovo?aba=equipamentos&criado=1");
  });

  it("trocou o cliente: os equipamentos da obra não vão", async () => {
    await abrirPmoc(DA_OBRA);
    await clicar($("[data-campo-nome='clienteId'] button"));
    await clicar($$("[data-campo-nome='clienteId'] .overflow-y-auto button").find((b) => texto(b).startsWith("Outro")));
    expect($("[data-equipamentos-da-obra]")).toBeNull();
  });

  it("sem a sugestão, como antes: cliente vazio e nenhum pedido de equipamentos", async () => {
    await abrirPmoc(null);
    expect($("[data-equipamentos-da-obra]")).toBeNull();
    await clicar(botao("Criar PMOC"));
    expect(posts()).toEqual([]);
    expect($$("[data-campo-com-erro]").map((c) => c.getAttribute("data-campo-nome"))).toEqual(["clienteId", "unidadeId"]);
  });
});
