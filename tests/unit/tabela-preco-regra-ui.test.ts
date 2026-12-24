// @vitest-environment happy-dom
/**
 * Frente F (item 1): regra automática, vigência, rascunho e "Contratos desta tabela" no editor da tabela de preços,
 * num DOM de verdade, API simulada:
 *  - regra: desconto/acréscimo em %, onde vale e o exemplo; o POST manda o percentual com sinal (−20) e as datas;
 *  - tabela nova: "Salvar como rascunho" (rascunho: true) ou "Salvar e ativar" (rascunho: false); a publicada só "Salvar" (não mexe);
 *  - fim da vigência antes do início não manda nada;
 *  - contratos: ligados, busca, adicionar/tirar; Salvar grava a tabela e depois a lista (PUT .../contratos);
 *  - quem não edita contratos vê a lista sem busca; quem não vê contratos não vê a seção.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes/tabelas-preco", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: () => {}, confirmar: vi.fn(async () => true) }));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const ct = (id: string, numero: string, cliente: string, extra: Record<string, unknown> = {}) => ({ id, numero, cliente, ativo: true, tabelaAtual: null, ...extra });
const LIGADOS = [ct("ct1", "CT-001", "Hospital Central", { tabelaAtual: { id: "tb1", nome: "Hospital" } })];
const BUSCA = [ct("ct1", "CT-001", "Hospital Central"), ct("ct2", "CT-002", "Shopping Norte", { tabelaAtual: { id: "tb9", nome: "Contrato Shopping" } }), ct("ct3", "CT-003", "Padaria")];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/cadastros/editores/editor-tabela-preco");
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = {
    "GET /api/cadastros/servicos": { status: 200, corpo: [] },
    "GET /api/cadastros/produtos": { status: 200, corpo: [] },
    "GET /api/cadastros/tabelas-preco/tb1": { status: 200, corpo: { id: "tb1", itens: [] } },
    "GET /api/cadastros/tabelas-preco/tb1/clientes": { status: 200, corpo: { clientes: [] } },
    "GET /api/cadastros/tabelas-preco/tb1/contratos": { status: 200, corpo: { contratos: LIGADOS } },
    "GET /api/cadastros/tabelas-preco/tb1/contratos?q=": { status: 200, corpo: { contratos: BUSCA } },
    "GET /api/cadastros/tabelas-preco/nova/contratos?q=": { status: 200, corpo: { contratos: BUSCA } },
    "PATCH /api/cadastros/tabelas-preco/": { status: 200, corpo: { id: "tb1", nome: "Hospital" } },
    "POST /api/cadastros/tabelas-preco": { status: 201, corpo: { id: "tbNova", nome: "Belma" } },
    "PUT /api/cadastros/tabelas-preco/": { status: 200, corpo: { ok: true, adicionados: 1, removidos: 0 } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas)
      .filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; document.body.style.overflow = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = (ms = 0) => act(async () => { if (ms) await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | string | null) => {
  const alvo = typeof el === "string" ? $(el) : el;
  expect(alvo, String(el)).toBeTruthy(); await act(async () => { (alvo as HTMLElement).click(); }); await esperar();
};
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo) ?? null;
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const enviados = (metodo: string, parte: string) => chamadas.filter((c) => c.metodo === metodo && c.url.includes(parte));
const ligados = () => $$("[data-contrato-tabela]").map((c) => c.getAttribute("data-contrato-tabela"));
const escolher = async (sel: string, valor: string) => {
  const el = $<HTMLSelectElement>(sel); expect(el, sel).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
/** Abre a busca e espera a consulta (250 ms) */
const buscar = async (q = "") => {
  const campo = $<HTMLInputElement>("[data-busca-contrato-tabela]");
  await act(async () => { campo!.focus(); campo!.dispatchEvent(new FocusEvent("focus", { bubbles: true })); });
  if (q) await digitar(campo, q);
  await esperar(300);
};

async function editor(item: Record<string, unknown> | null, permissoes: Permissoes = permissoesTotais()) {
  const [{ PermissoesProvider }, { EditorTabelaPreco }] = await Promise.all([
    import("@/components/providers/permissoes-provider"), import("@/components/cadastros/editores/editor-tabela-preco"),
  ]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(EditorTabelaPreco, { item: item as any, aberto: true, onFechar: () => {}, onSalvo: () => {} }) }));
  });
  await esperar();
}
const TB1 = { id: "tb1", nome: "Hospital", descricao: null, ativo: true, rascunho: false, regraPercentual: "-20.00", regraAplicaEm: "TODOS", vigenciaInicio: null, vigenciaFim: "2027-12-31T00:00:00.000Z" };

describe("Regra de ajuste de preços, vigência e rascunho", () => {
  it("tabela nova com regra de 20% de desconto em serviços: o exemplo e o POST com −20, as datas e rascunho", async () => {
    await editor(null);
    expect(botao("Salvar como rascunho")).toBeTruthy();
    expect(botao("Salvar e ativar")).toBeTruthy();
    expect(botao("Criar")).toBeNull();
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Clínicas");
    await escolher("[data-regra-sentido]", "DESCONTO");
    await digitar($("[data-regra-percentual]"), "20");
    await escolher("[data-regra-aplica]", "SERVICOS");
    expect(texto($("[data-regra-exemplo]"))).toMatch(/Um serviço de R\$\s?100,00 no catálogo sai por R\$\s?80,00/);
    await digitar($("[data-vigencia-inicio] input[data-input-data]"), "01/01/2027");
    await clicar(botao("Salvar como rascunho"));
    const [post] = enviados("POST", "/api/cadastros/tabelas-preco");
    expect(post.corpo).toMatchObject({ nome: "Clínicas", regraPercentual: -20, regraAplicaEm: "SERVICOS", vigenciaInicio: "2027-01-01", vigenciaFim: null, rascunho: true });
  });

  it("Salvar e ativar manda rascunho: false; acréscimo vai positivo; sem regra vai null", async () => {
    await editor(null);
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Acima");
    await escolher("[data-regra-sentido]", "ACRESCIMO");
    await digitar($("[data-regra-percentual]"), "7,5");
    await clicar(botao("Salvar e ativar"));
    expect(enviados("POST", "/api/cadastros/tabelas-preco")[0].corpo).toMatchObject({ regraPercentual: 7.5, regraAplicaEm: "TODOS", rascunho: false });

    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    await editor(null);
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Sem regra");
    await clicar(botao("Salvar e ativar"));
    expect(enviados("POST", "/api/cadastros/tabelas-preco")[0].corpo).toMatchObject({ regraPercentual: null, regraAplicaEm: null, vigenciaInicio: null, vigenciaFim: null });
  });

  it("tabela publicada: abre com a regra e a vigência gravadas; só Salvar, que não mexe no rascunho", async () => {
    await editor(TB1);
    expect($<HTMLSelectElement>("[data-regra-sentido]")!.value).toBe("DESCONTO");
    expect($<HTMLInputElement>("[data-regra-percentual]")!.value).toBe("20");
    expect($<HTMLInputElement>("[data-vigencia-fim] input[data-input-data]")!.value).toBe("31/12/2027");
    expect(botao("Salvar e ativar")).toBeNull();
    await clicar(botao("Salvar"));
    const [patch] = enviados("PATCH", "/tabelas-preco/tb1");
    expect(patch.corpo).toMatchObject({ regraPercentual: -20, vigenciaFim: "2027-12-31" });
    expect(patch.corpo).not.toHaveProperty("rascunho");
  });

  it("tabela em rascunho: aviso no topo e Salvar e ativar", async () => {
    await editor({ ...TB1, rascunho: true });
    expect(texto($("[data-aviso-rascunho]"))).toContain("Rascunho");
    await clicar(botao("Salvar e ativar"));
    expect(enviados("PATCH", "/tabelas-preco/tb1")[0].corpo).toMatchObject({ rascunho: false });
  });

  it("datas no campo do sistema (dd/mm/aaaa), não o do navegador", async () => {
    await editor(null);
    expect($('[data-vigencia-inicio] input[type="date"]:not([aria-hidden])')).toBeNull();
    expect($<HTMLInputElement>("[data-vigencia-inicio] input[data-input-data]")!.placeholder).toBe("dd/mm/aaaa");
    expect($<HTMLInputElement>("[data-vigencia-fim] input[data-input-data]")!.placeholder).toBe("dd/mm/aaaa");
  });

  it("fim da vigência antes do início: erro e nada é enviado", async () => {
    await editor(null);
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Datas");
    await digitar($("[data-vigencia-inicio] input[data-input-data]"), "02/05/2027");
    await digitar($("[data-vigencia-fim] input[data-input-data]"), "01/05/2027");
    await clicar(botao("Salvar e ativar"));
    expect(texto($("[role='alert']"))).toContain("fim da vigência");
    expect(enviados("POST", "/api/cadastros/tabelas-preco")).toHaveLength(0);
  });
});

describe("Contratos desta tabela", () => {
  it("mostra os ligados; a busca diz em que tabela o contrato está; adicionar, tirar e o Salvar grava a lista", async () => {
    await editor(TB1);
    expect(texto($("[data-contratos-tabela] h5"))).toBe("Contratos desta tabela (1)");
    expect(ligados()).toEqual(["ct1"]);
    await buscar();
    expect($$("[data-opcao-contrato-tabela]").map((o) => o.getAttribute("data-opcao-contrato-tabela"))).toEqual(["ct2", "ct3"]);
    expect(texto($("[data-opcao-contrato-tabela='ct2'] [data-tabela-atual]"))).toBe("Hoje em Contrato Shopping");
    await clicar("[data-opcao-contrato-tabela='ct2']");
    await clicar($("[data-contrato-tabela='ct1'] button"));
    expect(ligados()).toEqual(["ct2"]);
    await clicar(botao("Salvar"));
    const ordem = chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url}`);
    expect(ordem).toEqual(["PATCH /api/cadastros/tabelas-preco/tb1", "PUT /api/cadastros/tabelas-preco/tb1/contratos"]);
    expect(enviados("PUT", "/contratos")[0].corpo).toEqual({ contratoIds: ["ct2"], contratoIdsAntes: ["ct1"] });
  });

  it("sem mudança nos contratos, o Salvar não chama o PUT; falha no PUT avisa e mantém aberto", async () => {
    await editor(TB1);
    await clicar(botao("Salvar"));
    expect(enviados("PUT", "/contratos")).toHaveLength(0);

    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    respostas["PUT /api/cadastros/tabelas-preco/"] = { status: 403, corpo: { erro: "Sem permissão para editar contratos" } };
    await editor(TB1);
    await clicar($("[data-contrato-tabela='ct1'] button"));
    await clicar(botao("Salvar"));
    expect(texto($("[role='alert']"))).toContain("Tabela salva, mas os contratos não: Sem permissão para editar contratos");
  });

  it("quem não edita contratos vê a lista sem busca e sem X; quem não vê contratos não vê a seção", async () => {
    await editor(TB1, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], clientes: ["visualizar"], contratos: ["visualizar"] } as any));
    expect(ligados()).toEqual(["ct1"]);
    expect($("[data-busca-contrato-tabela]")).toBeNull();
    expect($("[data-contrato-tabela='ct1'] button")).toBeNull();

    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    await editor(TB1, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], clientes: ["visualizar"] } as any));
    expect($("[data-contratos-tabela]")).toBeNull();
    expect(enviados("GET", "/contratos").length).toBe(0);
  });
});
