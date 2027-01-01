// @vitest-environment happy-dom
/**
 * NOVO CONTRATO NO FORMULÁRIO DA VENDA (23/12, como no Conta Azul) — num DOM de verdade, com o fetch falso: a Venda
 * recorrente é o contrato; uma página só, com os padrões preenchidos; trocar o tipo leva o cliente e os itens; quem não
 * pode vender só faz contrato, e quem não pode criar contrato segue com a proposta.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const rota = vi.hoisted(() => ({ replace: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: (u: string) => { rota.replace.push(u); }, back: vi.fn() }),
  usePathname: () => "/contratos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const foiPara: string[] = [];
const HOJE = "2026-12-23";
const VENDEDORES = [{ id: "u1", nome: "Marina Lopes" }, { id: "u2", nome: "Caio Prado" }];
const VENDA = { codigo: "ORC-2027-0010", vendedorId: "u1", vendedores: VENDEDORES, podeTrocar: true };
const CONTRATO = {
  horarioComercial: "Seg a sex, 8h às 18h", regraMateriaisEmpresa: "INCLUSO", categoriaPadrao: null, catalogoProdutos: [],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  novo: { codigo: "CT-2026-0040", vendedorId: "u1", vendedores: VENDEDORES, podeTrocar: true },
};

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara", email: "compras@hospital.exemplo" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};

beforeAll(async () => {
  await Promise.all([import("@/components/contratos/nova-venda-contrato"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${HOJE}T12:00:00-03:00`) });
  chamadas.length = 0; foiPara.length = 0; rota.replace.length = 0;
  sessionStorage.clear();
  respostas = {
    "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null },
    "POST /api/orcamentos": { status: 201, corpo: { id: "o1" } },
    "GET /api/contratos/previa-cobranca": { status: 400, corpo: { erro: "Prévia indisponível" } },
    "POST /api/contratos": { status: 201, corpo: { id: "ct1" } },
    "GET /api/clientes/c1": { status: 200, corpo: { id: "c1", nome: "Hospital Santa Clara" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
});
afterEach(() => { vi.useRealTimers(); act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const [{ NovaVendaOuContrato }, { PermissoesProvider }, { Avisos }] = await Promise.all([import("@/components/contratos/nova-venda-contrato"), import("@/components/providers/permissoes-provider"), import("@/components/ui/avisos")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(NovaVendaOuContrato as any, { mode: "novo", clienteIdInicial: "c1", venda: VENDA, contrato: CONTRATO, ...BASE, ...props }), createElement(Avisos)) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function escolher(el: HTMLSelectElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function adicionarServico() {
  await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Limpe");
  await clicar($$("button").find((b) => b.textContent?.includes("Limpeza de split")));
}
/** O contrato ativo não se salva sem item: o seletor do contrato só pesquisa serviços */
async function adicionarAoContrato() {
  await digitar($("[data-itens-do-contrato] input[placeholder^='Pesquisar serviço']"), "Limpe");
  await clicar($$("[data-itens-do-contrato] button").find((b) => b.textContent?.includes("Limpeza de split")));
}
const salvar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); await esperar(); };
const postOrcamento = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;
const postContrato = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contratos")?.corpo;

const titulo = () => $("[role=dialog]")!.getAttribute("aria-labelledby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
const tipo = (t: string) => clicar($(`[data-tipo-venda-opcao=${t}]`));

describe("Novo contrato = a Nova venda com Venda recorrente marcada", () => {
  it("abre em tela cheia já na Venda recorrente, com tudo preenchido, e salva um contrato", async () => {
    await montar({ vendaInicial: "RECORRENTE" });
    expect($("[role=dialog]")).not.toBeNull();
    expect(titulo()).toContain("Novo contrato");
    expect(titulo()).toContain("CT-2026-0040");
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("RECORRENTE");
    // Uma página só, na ordem do preenchimento
    const ordem = ["[data-informacoes-contrato]", "[data-classificacao]", "[data-recorrencia]", "[data-itens-do-contrato]", "[data-valor-do-contrato]", "[data-informacoes-pagamento]", "[data-bloco-recolhido=atendimento]"].map((s) => $(s)!);
    for (let i = 1; i < ordem.length; i++) expect(ordem[i - 1].compareDocumentPosition(ordem[i]) & Node.DOCUMENT_POSITION_FOLLOWING, String(i)).toBeTruthy();
    // Como no Conta Azul (linha 397): não pergunta a situação, o contrato nasce ativo
    expect($("[data-situacao-venda]")).toBeNull();
    expect($("[data-formulario-contrato]")!.textContent).not.toContain("Situação da negociação");
    // Os campos calculados e os padrões
    expect($<HTMLInputElement>("[data-recorrencia] input:not([type=hidden]):not([type=number])")!.value).toBe("23/12/2026");
    expect($<HTMLSelectElement>("[data-dia-geracao]")!.value).toBe("23");
    expect($("[data-primeira-venda]")!.textContent).toBe("23/12/2026");
    expect($("[data-data-termino]")!.textContent).toBe("22/12/2027");
    expect($<HTMLInputElement>("input[name=numero]")!.value).toBe("CT-2026-0040");
    // Quem só quer cobrar todo mês não esbarra na climatização
    expect($<HTMLDetailsElement>("[data-bloco-recolhido=atendimento]")!.open).toBe(false);
    // Um Salvar e um Cancelar, no rodapé
    expect($$("button").filter((b) => b.textContent?.trim() === "Salvar")).toHaveLength(1);
    expect($$("button").filter((b) => b.textContent?.trim() === "Cancelar")).toHaveLength(1);
    await adicionarAoContrato();
    await salvar();
    expect(postContrato()).toMatchObject({ clienteId: "c1", numero: "CT-2026-0040", numeroAutomatico: true, status: "ATIVO", periodicidade: "MENSAL", dataInicio: HOJE, dataFim: "2027-12-22", diaFaturamento: 23 });
    expect(postOrcamento()).toBeUndefined();
  });

  it("trocar o tipo não perde o que já foi preenchido: cliente e itens passam da venda para o contrato e voltam", async () => {
    await montar();
    await adicionarServico();
    await tipo("RECORRENTE");
    expect(titulo()).toContain("Novo contrato");
    expect($$<HTMLInputElement>("[data-itens-do-contrato] input, [data-itens-do-contrato] textarea").map((i) => i.value)).toContain("Limpeza de split");
    await tipo("AVULSA");
    expect(titulo()).toContain("Nova venda");
    expect(document.body.innerHTML).toContain("Limpeza de split");
    await tipo("RECORRENTE");
    await salvar();
    expect(postContrato()).toMatchObject({ clienteId: "c1", itens: [{ servicoId: "s1", quantidade: 1, valorUnitario: 500 }] });
    expect(postContrato().itens).toHaveLength(1);
  });

  it("número digitado vai como está (sem o pedido do próximo); o vendedor trocado vai junto", async () => {
    await montar({ vendaInicial: "RECORRENTE" });
    await digitar($("input[name=numero]"), "CT-77");
    await escolher($<HTMLSelectElement>("[data-vendedor-venda]"), "u2");
    await adicionarAoContrato();
    await salvar();
    expect(postContrato()).toMatchObject({ numero: "CT-77", vendedorId: "u2" });
    expect(postContrato()).not.toHaveProperty("numeroAutomatico");
  });

  it("sem a permissão de orçamento: só a Venda recorrente responde, com o motivo", async () => {
    await montar({ vendaInicial: "RECORRENTE", venda: undefined, soContrato: "Pede a permissão Orçamentos › Criar." });
    expect(titulo()).toContain("Novo contrato");
    for (const t of ["ORCAMENTO", "AVULSA"]) expect($(`[data-tipo-venda-opcao=${t}]`)!.hasAttribute("disabled") || $(`[data-tipo-venda-opcao=${t}]`)!.getAttribute("aria-disabled") === "true", t).toBe(true);
  });

  it("Mandar antes como proposta, ao lado do tipo da venda, leva ao orçamento em andamento, com o cliente e os itens; Aprovada volta ao contrato", async () => {
    await montar();
    await adicionarServico();
    await tipo("RECORRENTE");
    expect($$("[data-aguardar-assinatura] button[role=switch]")).toHaveLength(1);
    const chave = $("[data-informacoes-contrato] [data-mandar-proposta] button[role=switch]");
    expect(chave).not.toBeNull();
    await clicar(chave);
    expect($("[data-formulario-contrato]")).toBeNull();
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("EM_ANDAMENTO");
    expect(document.body.innerHTML).toContain("Limpeza de split");
    await escolher($<HTMLSelectElement>("[data-situacao-venda]"), "APROVADA");
    expect($("[data-formulario-contrato]")).not.toBeNull();
    await salvar();
    expect(postContrato()).toMatchObject({ clienteId: "c1", status: "ATIVO", itens: [{ servicoId: "s1" }] });
  });

  // Início em 23/12/2026: 22/06/2027 fecha 6 meses; 30/06/2027 não fecha, e antes virava 12 meses sem aviso
  it.each([["22/06/2027", "6", HOJE], ["30/06/2027", null, null]])("Mandar antes como proposta com término em %s: vigência %s", async (data, meses, inicio) => {
    await montar();
    await adicionarServico();
    await tipo("RECORRENTE");
    await escolher($$<HTMLSelectElement>("select").find((x) => [...x.options].some((o) => o.value === "DATA"))!, "DATA");
    await digitar($("input[aria-label='Data de término']"), data);
    await clicar($$("[data-aguardar-assinatura] button[role=switch]")[1]);
    expect(document.body.textContent!.includes("O término em 30/06/2027 não fecha em meses inteiros")).toBe(meses === null);
    await salvar();
    expect(postOrcamento()).toMatchObject({ vigenciaMeses: meses, dataInicioContrato: inicio });
  });

  it("sem a permissão de orçamento, a proposta não é oferecida", async () => {
    await montar({ vendaInicial: "RECORRENTE", venda: undefined, soContrato: "Pede a permissão Orçamentos › Criar." });
    expect($("[data-mandar-proposta]")).toBeNull();
  });

  it("Mandar antes como proposta leva o que já foi digitado no contrato", async () => {
    await montar();
    await adicionarServico();
    await tipo("RECORRENTE");
    await digitar($("input[name=nome]"), "Manutenção com PMOC");
    await escolher($<HTMLSelectElement>("[data-dia-geracao]"), "5");
    await clicar($("[data-mandar-proposta] button[role=switch]"));
    expect($<HTMLInputElement>("[data-nome-orcamento]")!.value).toBe("Manutenção com PMOC");
    await salvar();
    expect(postOrcamento()).toMatchObject({ tipo: "PROPOSTA_CONTRATO", nome: "Manutenção com PMOC", valorMensal: "500", diaFaturamento: "5", vigenciaMeses: "12", frequenciaContrato: "MENSAL" });
    // O início de hoje é só o padrão do formulário: a proposta aprovada depois começa no dia da conversão
    expect(postOrcamento().dataInicioContrato).toBeNull();
  });

  // À mão: 500,00 menos 50,00 = 450,00 por mês. A proposta sai com o mesmo total, e o contrato aprovado leva os itens e o desconto
  it("Mandar antes como proposta leva o desconto: total e valor mensal iguais", async () => {
    await montar();
    await adicionarServico();
    await tipo("RECORRENTE");
    await digitar($("[aria-label='Desconto em reais']"), "50,00");
    expect($("[data-valor-do-contrato]")!.textContent).toContain("450,00");
    await clicar($$("[data-aguardar-assinatura] button[role=switch]")[1]);
    expect($("[data-usar-total-itens]")).toBeNull();
    await salvar();
    const o = postOrcamento();
    expect([Number(o.valorMensal), o.descontoServicos, o.tipoDescontoServicos]).toEqual([450, 50, "VALOR"]);
    const { itensDaPropostaNoContrato } = await import("@/lib/contratos/itens-do-orcamento");
    expect(itensDaPropostaNoContrato({ ...o, codigo: "ORC-1", totalGeral: 450 })).toMatchObject({ itens: [{ quantidade: 1, valorUnitario: 500 }], desconto: 50 });
  });

  it("proposta: o valor mensal vem com o total dos itens e acompanha a revisão do preço", async () => {
    await montar({ contrato: null });
    await adicionarServico();
    await tipo("RECORRENTE");
    expect($("[data-usar-total-itens]")).toBeNull();
    const preco = () => $$<HTMLInputElement>("input").find((i) => /^Valor unitário/.test(i.getAttribute("aria-label") ?? ""));
    await digitar(preco(), "450,00");
    expect($("[data-usar-total-itens]")).toBeNull();
    await salvar();
    expect(Number(postOrcamento().valorMensal)).toBe(450);
  });

  it("proposta: o valor mensal combinado à mão não muda com o total, e apagado continua em branco", async () => {
    await montar({ contrato: null });
    await adicionarServico();
    await tipo("RECORRENTE");
    const mensal = () => $$<HTMLLabelElement>("label").find((l) => l.textContent?.startsWith("Valor mensal"))!.control as HTMLInputElement;
    await digitar(mensal(), "300,00");
    const preco = () => $$<HTMLInputElement>("input").find((i) => /^Valor unitário/.test(i.getAttribute("aria-label") ?? ""));
    await digitar(preco(), "450,00");
    expect($("[data-usar-total-itens]")!.textContent).toContain("450,00");
    await digitar(mensal(), "");
    await digitar(preco(), "460,00");
    expect(mensal().value).toBe("");
  });

  it("quem não cria contratos: a Venda recorrente segue como proposta", async () => {
    await montar({ contrato: null });
    await tipo("RECORRENTE");
    expect($("[data-formulario-contrato]")).toBeNull();
    expect(titulo()).toContain("Nova venda recorrente");
  });
});
