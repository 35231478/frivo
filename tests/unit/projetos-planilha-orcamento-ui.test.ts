// @vitest-environment happy-dom
/** D-52 — "Trazer do orçamento" na grade da planilha: prévia, escolha, sem duplicar, capítulo pelo grupo. Dados fictícios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const BASE = "/api/projetos/p1/planilhas/contrato";
const PLANILHA = (extra: Record<string, unknown> = {}) => ({
  planilha: "CONTRATO", valorFechado: 150000, versao: "v1", total: 145357.6,
  capitulos: [
    { id: "c1", codigo: "1", nome: "Dutos e difusão", grupo: null, subtotal: 29757.6, itens: [
      { id: "i1", codigo: "1.1", descricao: "Duto em chapa galvanizada", unidade: "m²", quantidade: 120, valorUnitario: 185.5, etapaId: null, origem: "CONTRATO" },
      { id: "i2", codigo: "1.2", descricao: "Grelha 625x625", unidade: "un", quantidade: 24, valorUnitario: 312.4, etapaId: "et1", origem: "CONTRATO" },
    ] },
    { id: "c2", codigo: "2", nome: "Equipamentos", grupo: null, subtotal: 115600, itens: [
      { id: "i3", codigo: "2.1", descricao: "Split hi-wall 12.000 BTU/h", unidade: "un", quantidade: 40, valorUnitario: 2890, etapaId: null, origem: "CONTRATO" },
    ] },
  ],
  ...extra,
});
const ETAPAS = [{ id: "et1", nome: "Instalação dos aparelhos" }, { id: "et2", nome: "Infraestrutura" }];

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown } | { status: number; corpo: unknown }[]>;
beforeEach(() => {
  navegacao.refresh.mockClear();
  pedidos = []; respostas = { [`GET ${BASE}`]: { status: 200, corpo: PLANILHA() } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name])) : init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r0 = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    const r = Array.isArray(r0) ? (r0.length > 1 ? r0.shift()! : r0[0]) : r0;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const descricoes = (ci: number) => $$(`[data-capitulo="${ci}"] [data-cel$="-descricao"]`).map((e) => (e as HTMLInputElement).value);

async function montar(props: Record<string, unknown> = {}) {
  const { PlanilhaGrade } = await import("@/components/projetos/planilha-grade");
  const { Avisos } = await import("@/components/ui/avisos");
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement("div", null, createElement(PlanilhaGrade, { projetoId: "p1", planilha: "CONTRATO", podeEditar: true, etapas: ETAPAS, valorFechado: 150000, totalEtapas: null, ...props } as any), createElement(Avisos)));
  });
  await esperar();
}

const ITEM = (descricao: string, quantidade: number, valorUnitario: number) => ({ id: null, codigo: null, descricao, unidade: "un", quantidade, valorUnitario, etapaId: null, produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null });
const ORCAMENTO = {
  codigo: "ORC-9", total: 116912.4, totalOrcamento: 115912.4,
  grupos: [
    { nome: "Dutos e difusão", grupo: null, itens: [ITEM("Grelha 625x625", 24, 312.4), ITEM("Difusor linear", 10, 250)] },
    { nome: "Serviços", grupo: null, itens: [ITEM("Instalação", 40, 500)] },
  ],
};
const preparar = async (extra: Record<string, unknown> = {}) => {
  respostas[`GET ${BASE}`] = { status: 200, corpo: PLANILHA({ orcamento: { id: "o9", codigo: "ORC-9" }, ...extra }) };
  respostas[`GET ${BASE}/orcamento`] = { status: 200, corpo: ORCAMENTO };
  await montar();
};
const botaoPor = () => $<HTMLButtonElement>("[data-por-na-planilha]");

describe("Trazer do orçamento", () => {
  it("a prévia: grupos, total do escolhido, o que já está na planilha travado e o desconto fora dos itens", async () => {
    await preparar();
    await clicar($("[data-trazer-do-orcamento]"));
    expect(texto($("[data-resumo-orcamento]"))).toBe("2 de 2 itens · total R$ 22.500,00");
    expect(texto($("[data-fora-dos-itens]"))).toBe("Desconto do orçamento fora dos itens: R$ 1.000,00.");
    const repetido = $("[data-item-orcamento='0-0'] input") as HTMLInputElement;
    expect([repetido.checked, repetido.disabled]).toEqual([false, true]);
    expect(texto($("[data-item-orcamento='0-0']"))).toContain("já na planilha");
  });

  it("os marcados completam o capítulo de mesmo nome e criam o que falta; só salvam no Salvar planilha", async () => {
    await preparar();
    await clicar($("[data-trazer-do-orcamento]"));
    await clicar(botaoPor());
    expect(descricoes(0)).toEqual(["Duto em chapa galvanizada", "Grelha 625x625", "Difusor linear"]);
    expect(($("[data-cap='2-nome']") as HTMLInputElement).value).toBe("Serviços");
    expect(descricoes(2)).toEqual(["Instalação"]);
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
    // De novo, antes de salvar: nada mais a trazer
    await clicar($("[data-trazer-do-orcamento]"));
    expect(texto($("[data-resumo-orcamento]"))).toBe("Todos os itens já estão na planilha.");
    expect(botaoPor()!.disabled).toBe(true);
  });

  it("escolher: desmarcar um item ou o grupo inteiro muda o total e o que vem", async () => {
    await preparar();
    await clicar($("[data-trazer-do-orcamento]"));
    await clicar($("[data-todos-do-grupo='Dutos e difusão']"));
    expect(texto($("[data-resumo-orcamento]"))).toBe("1 de 2 itens · total R$ 20.000,00");
    await clicar(botaoPor());
    expect(descricoes(0)).toEqual(["Duto em chapa galvanizada", "Grelha 625x625"]);
    expect(descricoes(2)).toEqual(["Instalação"]);
  });

  it("obra sem orçamento de origem (ou pessoa sem acesso a ele): sem botão; erro ao carregar com Tentar de novo", async () => {
    await montar();
    expect($("[data-trazer-do-orcamento]")).toBeNull();
    await preparar();
    respostas[`GET ${BASE}/orcamento`] = { status: 404, corpo: { erro: "A obra não tem orçamento de origem." } };
    await clicar($("[data-trazer-do-orcamento]"));
    expect(texto($("[data-trazer-orcamento]"))).toContain("A obra não tem orçamento de origem.");
    expect(botaoPor()).toBeNull();
  });
});

describe("orçamento por pavimento (D-67)", () => {
  const CUSTO = "/api/projetos/p1/planilhas/custo";
  const DO_ANDAR = (descricao: string, quantidade: number, etapaId: string | null, ambiente: string | null = null) => ({ ...ITEM(descricao, quantidade, 100), produtoId: "pr1", etapaId, ambiente });
  const PREDIO = {
    codigo: "ORC-9", total: 1200, totalOrcamento: 1200,
    grupos: [
      { nome: "Térreo", grupo: "MATERIAL", pavimento: "Térreo", itens: [DO_ANDAR("Evaporadora", 4, "et1")] },
      { nome: "1º pavimento", grupo: "MATERIAL", pavimento: "1º pavimento", itens: [DO_ANDAR("Evaporadora", 6, null, "Recepção")] },
      { nome: "Despesas", grupo: "INDIRETOS", itens: [ITEM("Frete", 1, 200)] },
    ],
  };
  const abrir = async () => {
    respostas[`GET ${CUSTO}`] = { status: 200, corpo: { planilha: "CUSTO", valorFechado: 150000, versao: null, total: 0, capitulos: [], orcamento: { id: "o9", codigo: "ORC-9" }, diasPrazo: null } };
    respostas[`GET ${CUSTO}/apoio`] = { status: 200, corpo: { funcoes: [], podeVerOrigem: false, catalogo: [], composicoes: [], capitulosPadrao: { capitulos: [], daEmpresa: false } } };
    respostas[`GET ${CUSTO}/orcamento`] = { status: 200, corpo: PREDIO };
    await montar({ planilha: "CUSTO" });
    await clicar($("[data-trazer-do-orcamento]"));
  };
  const etapa = (nome: string) => $<HTMLSelectElement>(`[data-etapa-do-pavimento='${nome}']`);

  it("a prévia: um grupo por pavimento com o subtotal e a etapa que recebe o material; as despesas sem etapa", async () => {
    await abrir();
    expect($$("[data-subtotal-pavimento]").map(texto)).toEqual(["· R$ 400,00", "· R$ 600,00"]);
    expect(texto($("[data-resumo-orcamento]"))).toBe("3 de 3 itens · total R$ 1.200,00");
    expect([etapa("Térreo")!.value, etapa("1º pavimento")!.value]).toEqual(["et1", ""]);
    expect(etapa("Despesas")).toBeNull();
    expect(texto($("[data-item-orcamento='1-0']"))).toContain("Recepção");
  });

  it("trocar a etapa na prévia: o material chega na grade ligado à escolhida, em capítulos por pavimento", async () => {
    await abrir();
    await act(async () => { const s = etapa("1º pavimento")!; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, "et2"); s.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(botaoPor());
    respostas[`PUT ${CUSTO}`] = { status: 200, corpo: { planilha: "CUSTO", capitulos: [], versao: "v2", total: 1200, mudou: true } };
    await clicar($$("button").find((b) => texto(b) === "Salvar planilha"));
    const put = pedidos.find((p) => p.metodo === "PUT")!;
    expect(put.corpo.capitulos.filter((c: any) => c.itens.length).map((c: any) => [c.nome, c.grupo, c.itens.map((i: any) => [i.descricao, Number(i.quantidade), i.etapaId])])).toEqual([
      ["Térreo", "MATERIAL", [["Evaporadora", 4, "et1"]]], ["1º pavimento", "MATERIAL", [["Evaporadora", 6, "et2"]]], ["Despesas", "INDIRETOS", [["Frete", 1, null]]],
    ]);
  });
});
