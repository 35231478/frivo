// @vitest-environment happy-dom
/**
 * A17 (segunda rodada, item 1): as telas do escritório com a API simulada.
 *  - Cadastro do serviço › Material do campo: linha fechada (produto, Por OS / Por equipamento, quantidade), editar e
 *    excluir em cada linha; aberta, a prévia da conta; Por OS esconde a faixa de capacidade e manda `por: "OS"`;
 *  - fila "Conferir materiais": cartões com destaques, lançado e previsto; aprovação em lote; correção da linha;
 *    aba Conferidas com quem e quando; desligada, o aviso com o caminho para ligar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null; let caixa: HTMLDivElement;
beforeEach(async () => {
  (Element.prototype as any).scrollIntoView = function () {};
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string, base: ParentNode = document.body) => base.querySelector(sel) as T | null;
const $$ = (sel: string, base: ParentNode = document.body) => [...base.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
const montar = async (el: ReturnType<typeof createElement>) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
};

describe("Cadastro do serviço › Material do campo", () => {
  const produtos = [
    { id: "pBac", codigo: 1, nome: "Bactericida", unidade: "L", ativo: true },
    { id: "pFita", codigo: 2, nome: "Fita PVC", unidade: "un", ativo: true },
  ];
  async function abrirSecao(linhas: unknown[]) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => json(String(url).startsWith("/api/cadastros/servicos/s1") ? { materiaisEquipamento: linhas } : produtos)));
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const campo = CADASTROS.servicos.campos.find((c) => c.key === "materiaisEquipamento")!;
    const mudar = vi.fn();
    const { SecaoMaterialEquipamento } = await import("@/components/servicos/secao-material-equipamento");
    await montar(createElement(SecaoMaterialEquipamento, { campos: [campo], valores: {}, mudar, bloqueado: () => false, item: { id: "s1" } as any }));
    await esperarAte(() => $$("[data-linha-material-equipamento]").length === linhas.length && texto().includes("Bactericida"), "as linhas");
    return mudar;
  }
  const ultimoCorpo = (mudar: ReturnType<typeof vi.fn>) => JSON.parse(mudar.mock.calls.at(-1)![1]);

  it("fechada: produto, Por OS / Por equipamento, quantidade e faixa (só quando há); editar e excluir em cada linha", async () => {
    await abrirSecao([
      { produtoId: "pBac", quantidade: "0.5", por: "EQUIPAMENTO", capacidadeMinBtuh: 18000, capacidadeMaxBtuh: 30000 },
      { produtoId: "pFita", quantidade: "2", por: "OS", capacidadeMinBtuh: null, capacidadeMaxBtuh: null },
    ]);
    const [bac, fita] = $$("[data-linha-material-equipamento]");
    expect(texto($("[data-rotulo-por]", bac))).toBe("Por equipamento");
    expect(texto($("[data-rotulo-por]", fita))).toBe("Por OS");
    expect(texto(bac)).toMatch(/0,5 L/);
    expect(texto(bac)).toMatch(/18\.000/);
    expect(texto(fita)).toMatch(/2 un/);
    expect(texto(fita)).not.toMatch(/BTU/);
    for (const l of [bac, fita]) {
      expect($("[data-acao=editar-material-equipamento]", l)).toBeTruthy();
      expect($("[data-acao=excluir-material-equipamento]", l)).toBeTruthy();
    }
  });

  it("editar mostra a prévia da conta; Por OS esconde a faixa e grava por OS; excluir tira a linha", async () => {
    const mudar = await abrirSecao([{ produtoId: "pBac", quantidade: "0.5", por: "EQUIPAMENTO", capacidadeMinBtuh: 18000, capacidadeMaxBtuh: 30000 }]);
    await clicar($("[data-acao=editar-material-equipamento]"));
    expect(texto($("[data-previa-material]"))).toBe("Para 10 equipamentos de 30.000 BTU/h: 5 L");
    expect($("[data-capacidade-min]")).toBeTruthy();
    await clicar($("[data-por-opcao=OS]"));
    expect($("[data-capacidade-min]")).toBeNull();
    expect($("[data-capacidade-max]")).toBeNull();
    expect(texto($("[data-previa-material]"))).toBe("Por OS: 0,5 L, com qualquer número de equipamentos");
    expect(ultimoCorpo(mudar)).toEqual([{ produtoId: "pBac", quantidade: expect.stringMatching(/^0[.,]5$/), por: "OS", capacidadeMin: null, capacidadeMax: null }]);
    await digitar($<HTMLInputElement>("[data-quantidade-material-equipamento]"), "0");
    expect($("[data-previa-material]")).toBeNull();
    expect($("[data-erro-material]")).toBeTruthy();
    await clicar($("[data-acao=excluir-material-equipamento]"));
    expect($$("[data-linha-material-equipamento]")).toHaveLength(0);
    expect(ultimoCorpo(mudar)).toEqual([]);
  });
});

describe("fila Conferir materiais", () => {
  const item = (id: string, o: Record<string, unknown> = {}) => ({
    id, numero: `OS-${id}`, cliente: "Cliente Teste", concluidaEm: "2026-12-01T15:00:00.000Z", tipos: ["Higienização"], tecnicos: ["João"],
    lancados: [{ id: `l-${id}`, produtoId: "pBac", descricao: "Bactericida", unidade: "L", quantidade: 3, tecnico: "João", corrigido: false }],
    previstos: [{ produtoId: "pBac", nome: "Bactericida", unidade: "L", quantidade: 1 }],
    destaques: [{ tipo: "FORA_DO_PREVISTO", texto: "Bactericida: lançado 3 L, previsto 1 L" }],
    conferidoEm: null, conferidoPor: null, ...o,
  });
  function api(estado: { pendentes: any[]; conferidas: any[] }) {
    const chamadas: { url: string; metodo: string; corpo: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      const corpo = init?.body ? JSON.parse(String(init.body)) : null;
      chamadas.push({ url: String(url), metodo, corpo });
      if (metodo === "POST") {
        const ids: string[] = corpo.osIds;
        const sai = estado.pendentes.filter((i) => ids.includes(i.id));
        estado.pendentes = estado.pendentes.filter((i) => !ids.includes(i.id));
        estado.conferidas.push(...sai.map((i) => ({ ...i, conferidoEm: "2026-12-02T12:00:00.000Z", conferidoPor: "Ana" })));
        return json({ conferidas: sai.length });
      }
      if (metodo === "PATCH") {
        for (const i of estado.pendentes) for (const l of i.lancados) if (String(url).endsWith(`/${l.id}`)) Object.assign(l, { quantidade: corpo.quantidade, corrigido: true });
        return json({ ok: true });
      }
      const itens = String(url).includes("situacao=conferidas") ? estado.conferidas : estado.pendentes;
      return json({ itens, total: itens.length, pagina: 1, porPagina: 50, toleranciaPct: 50 });
    }));
    return chamadas;
  }
  const abrirFila = async (props: Partial<{ ligada: boolean; podeCorrigir: boolean; podeConfigurar: boolean }> = {}) => {
    const { ConferirMateriaisClient } = await import("@/components/materiais/conferir-materiais-client");
    await montar(createElement(ConferirMateriaisClient, { ligada: true, toleranciaPct: 50, podeCorrigir: true, podeConfigurar: true, ...props }));
  };

  it("cartões com destaque, lançado e previsto; aprovação em lote das marcadas", async () => {
    const chamadas = api({
      pendentes: [item("1"), item("2", { lancados: [], destaques: [{ tipo: "SEM_MATERIAL", texto: "Concluída sem material lançado" }] }), item("3")],
      conferidas: [],
    });
    await abrirFila();
    await esperarAte(() => $$("[data-os-conferencia]").length === 3, "os cartões");
    expect(texto($("[data-cabecalho-lista] [data-total-lista]"))).toBe("3");
    expect(texto($("[data-cabecalho-lista] h1"))).toBe("Conferir materiais");
    const c1 = $("[data-os-conferencia='1']")!;
    expect(texto($("[data-destaque]", c1))).toMatch(/Fora do previsto: Bactericida: lançado 3 L, previsto 1 L/);
    expect(texto($("[data-lancados]", c1))).toMatch(/Bactericida · João\s*3 L/);
    expect(texto($("[data-previstos]", c1))).toMatch(/Bactericida 1 L/);
    expect($("[data-sem-lancado]", $("[data-os-conferencia='2']")!)).toBeTruthy();
    expect($<HTMLButtonElement>("[data-acao=aprovar-lote]")!.disabled).toBe(true);

    await clicar($("[data-marcar-os]", c1));
    await clicar($("[data-marcar-os]", $("[data-os-conferencia='3']")!));
    await clicar($("[data-acao=aprovar-lote]"));
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({ osIds: ["1", "3"] });
    await esperarAte(() => $$("[data-os-conferencia]").length === 1, "sobra a OS 2");

    await clicar($("[data-aba=conferidas]"));
    await esperarAte(() => $$("[data-conferido]").length === 2, "as conferidas");
    expect(texto($("[data-conferido]"))).toMatch(/^Conferido por Ana/);
    // conferidas: sem seleção, sem aprovar, sem corrigir
    expect($("[data-barra-lote]")).toBeNull();
    expect($("[data-acao=corrigir-linha]")).toBeNull();
  });

  it("a busca fica no cabeçalho e vale enquanto se digita (sem botão Pesquisar)", async () => {
    const chamadas = api({ pendentes: [item("1")], conferidas: [] });
    await abrirFila();
    await esperarAte(() => $$("[data-os-conferencia]").length === 1, "o cartão");
    expect($$("button").some((b) => texto(b) === "Pesquisar")).toBe(false);
    await digitar($<HTMLInputElement>("[data-cabecalho-lista] [data-busca-lista] input"), "OS-1");
    await esperarAte(() => chamadas.some((c) => c.url.includes("busca=OS-1")), "a busca na API");
  });

  it("marcar todas e corrigir a quantidade de uma linha (PATCH da correção de sempre)", async () => {
    const chamadas = api({ pendentes: [item("1"), item("2")], conferidas: [] });
    await abrirFila();
    await esperarAte(() => $$("[data-os-conferencia]").length === 2, "os cartões");
    await clicar($("[data-marcar-todas]"));
    expect(texto($("[data-acao=aprovar-lote]"))).toMatch(/Aprovar \(2\)/);

    await clicar($("[data-acao=corrigir-linha]"));
    await digitar($<HTMLInputElement>("[data-quantidade-correcao]"), "1,5");
    await clicar($("[data-acao=salvar-correcao]"));
    const patch = chamadas.find((c) => c.metodo === "PATCH");
    expect(patch).toMatchObject({ url: "/api/ordens/1/materiais-campo/l-1", corpo: { quantidade: 1.5 } });
    await esperarAte(() => !!$("[data-corrigido]"), "a marca de corrigido");
    expect(texto($("[data-linha-lancada='l-1']"))).toMatch(/1,5 L/);
  });

  it("sem permissão de corrigir: nada de lápis", async () => {
    api({ pendentes: [item("1")], conferidas: [] });
    await abrirFila({ podeCorrigir: false });
    await esperarAte(() => $$("[data-os-conferencia]").length === 1, "o cartão");
    expect($("[data-acao=corrigir-linha]")).toBeNull();
  });

  it("desligada: nenhum pedido à API e o caminho para ligar (só para quem configura)", async () => {
    const chamadas = api({ pendentes: [], conferidas: [] });
    await abrirFila({ ligada: false });
    expect($("[data-desligada]")).toBeTruthy();
    expect(texto()).toMatch(/Ligar em Configurações › Preferências/);
    expect(chamadas).toHaveLength(0);
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    await abrirFila({ ligada: false, podeConfigurar: false });
    expect(texto()).not.toMatch(/Ligar em Configurações/);
  });
});
