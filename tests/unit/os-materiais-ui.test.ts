// @vitest-environment happy-dom
/**
 * Estoque E3.3b — "Itens da OS" (aba Comercial) num DOM de verdade, API simulada:
 *  - serviço do catálogo com composição: o painel "Materiais e peças" aparece (kit explodido), tubo 3→5 ajusta o total
 *    da linha, a peça entra como item PRODUTO derivado só de leitura; o POST leva o snapshot e o total que vale;
 *  - valor manual (badge) e Recalcular; produto do catálogo; linha livre como sempre;
 *  - item que veio do orçamento: só leitura, snapshot à vista (sem edição); peça derivada sem editar/remover;
 *  - totais separados (serviços × peças/produtos); marcar executado como sempre.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const M = (produtoId: string, descricao: string, quantidade: number, venda: number, comportamento: string, custoUnit: number | null, origem = "SOLTO", kitNome: string | null = null) =>
  ({ produtoId, descricao, unidade: "un", comportamento, quantidade, quantidadePadrao: quantidade, valorVendaUnit: venda, custoUnit, origem, kitNome });
const MATERIAIS = [M("tubo", "Tubo de cobre 1/4", 3, 20, "INCLUSO_NO_SERVICO", 12, "KIT", "Kit instalação"), M("suporte", "Suporte", 1, 60, "INCLUSO_NO_SERVICO", null), M("cap", "Capacitor 35uF", 1, 80, "VENDA_A_PARTE", 45)];
const SERVICOS = [{ id: "sInst", nome: "Instalação split", ativo: true }, { id: "sLimp", nome: "Limpeza", ativo: true }];
const PRODUTOS = [{ id: "cobre", nome: "Tubo de cobre 1/4", ativo: true, unidade: "kg", unidadeUso: "m", fatorUso: "0.123" }, { id: "fita", nome: "Fita", ativo: true }, { id: "cap", nome: "Capacitor 35uF", ativo: true }];
let proximo = 0;

beforeAll(async () => { await import("@/components/os/os-orcamento"); }, 120_000);
beforeEach(() => {
  chamadas.length = 0; proximo = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const u = new URL(url, "http://localhost");
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/cadastros/servicos") return json(SERVICOS);
    if (u.pathname === "/api/cadastros/produtos") return json(PRODUTOS);
    if (u.pathname === "/api/ordens/os1/orcamento/catalogo") {
      if (u.searchParams.get("servicoId") === "sInst") return json({ tipo: "SERVICO", servicoId: "sInst", descricao: "Instalação split", unidade: "un", valorUnitario: 800, origemPreco: "padrao", materiais: MATERIAIS });
      if (u.searchParams.get("servicoId") === "sLimp") return json({ tipo: "SERVICO", servicoId: "sLimp", descricao: "Limpeza", unidade: "un", valorUnitario: 150, origemPreco: "contrato", materiais: [] });
      if (u.searchParams.get("produtoId") === "fita") return json({ tipo: "PRODUTO", produtoId: "fita", descricao: "Fita", unidade: "un", valorUnitario: 15, origemPreco: "padrao", material: { ...M("fita", "Fita", 1, 15, "INCLUSO_NO_SERVICO", null, "AVULSO"), quantidadePadrao: 0 } });
      return json({ erro: "não mapeado" }, 404);
    }
    const respostaItem = (id: string, status: number) => {
      const pecas = (corpo.materiais ?? []).filter((m: any) => m.comportamento === "VENDA_A_PARTE" && m.quantidade > 0).map((m: any, i: number) => ({ id: `${id}-p${i}`, tipo: "PRODUTO", produtoId: m.produtoId, descricao: m.descricao, quantidade: m.quantidade, valorUnitario: m.valorVendaUnit, valorTotal: m.quantidade * m.valorVendaUnit, executado: false, materialId: `m${i}`, material: { osItemId: id } }));
      const ajuste = (corpo.materiais ?? []).filter((m: any) => m.comportamento !== "VENDA_A_PARTE").reduce((s: number, m: any) => s + (m.quantidade - m.quantidadePadrao) * m.valorVendaUnit, 0);
      const total = corpo.valorTotal ?? corpo.quantidade * corpo.valorUnitario;
      return json({ id, ...corpo, executado: false, valorTotal: total, valorBase: corpo.materiais?.length ? corpo.quantidade * corpo.valorUnitario : null, ajusteMateriais: ajuste, materiais: (corpo.materiais ?? []).map((m: any, i: number) => ({ ...m, id: `m${i}` })), pecas }, status);
    };
    if (u.pathname === "/api/ordens/os1/orcamento" && metodo === "POST") return respostaItem(`i${++proximo}`, 201);
    if (u.pathname.startsWith("/api/ordens/os1/orcamento/") && metodo === "PUT") {
      if (corpo.executado !== undefined) return json({ id: u.pathname.split("/").pop(), ...corpo, executadoEm: new Date().toISOString() });
      return respostaItem(u.pathname.split("/").pop()!, 200);
    }
    if (u.pathname.startsWith("/api/ordens/os1/orcamento/") && metodo === "DELETE") return json({ ok: true });
    return json({ erro: `não mapeado: ${u.pathname}` }, 404);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(sel: Element | null | undefined, v: string) {
  expect(sel).toBeTruthy();
  // O seletor de cadastro virou o campo COM BUSCA da casa: aqui o teste faz o que a pessoa
  // faz (abre a lista e clica). O <select> nativo (enum curto) continua sendo setado direto.
  if (!(sel instanceof HTMLSelectElement)) { await escolherNaBusca(sel, v); await esperar(); return; }
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v); sel!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(itens: unknown[] = [], extra: object = {}) {
  const { OsOrcamento } = await import("@/components/os/os-orcamento");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  // Leva 2 da padronização: lápis, lixeira e "novo item" seguem a permissão de editar OS (antes apareciam para todos)
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { permissoesTotais } = await import("@/lib/permissoes");
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OsOrcamento as any, { osId: "os1", itens, clienteId: "c1", ...extra }) })); });
  await esperar(); await esperar();
}
const linhas = () => $$("[data-item-os]");
const salvarItem = () => clicar($('[data-acao="salvar-item"]'));
const posts = () => chamadas.filter((c) => c.metodo === "POST" && c.url === "/api/ordens/os1/orcamento").map((c) => c.corpo);

describe("Mês do almoxarifado: a aba Produtos", () => {
  it("vazia: diz onde está o material lançado em campo e leva até lá", async () => {
    const onIrMovimentacoes = vi.fn();
    await montar([], { soTipo: "PRODUTO", onIrMovimentacoes });
    expect(txt($("[data-itens-vazio]"))).toContain("O material lançado em campo fica em Movimentações.");
    expect($('[data-acao="adicionar-produto"]')).toBeTruthy();
    await clicar($('[data-acao="ir-movimentacoes"]'));
    expect(onIrMovimentacoes).toHaveBeenCalledTimes(1);
  });
  it("a quantidade sai com a unidade do produto e a de uso", async () => {
    await montar([{ id: "p1", tipo: "PRODUTO", produtoId: "cobre", descricao: "Tubo de cobre 1/4", quantidade: "0.62", valorUnitario: 100, valorTotal: 62, executado: false }], { soTipo: "PRODUTO" });
    expect(txt($("[data-qtd-item]"))).toBe("5,04 m · 0,62 kg");
  });
  it("ao digitar: avisa que a terceira casa não fica e mostra em metros", async () => {
    const { avisoQuantidadeDoItem } = await import("@/lib/os/quantidade-item");
    const cobre = { unidade: "kg", unidadeUso: "m", fatorUso: "0.123" };
    expect(avisoQuantidadeDoItem(0.615, cobre)).toBe("Fica 5,04 m · 0,62 kg: a quantidade vai até 2 casas.");
    expect(avisoQuantidadeDoItem(0.62, cobre)).toBe("5,04 m · 0,62 kg");
    expect(avisoQuantidadeDoItem(1.255, { unidade: "kg" })).toBe("Fica 1,26 kg: a quantidade vai até 2 casas.");
    expect(avisoQuantidadeDoItem(2, { unidade: "un" })).toBeNull();
    expect(avisoQuantidadeDoItem(2, null)).toBeNull();
  });
});

describe("Itens da OS sem orçamento", () => {
  it("o ambiente do item do orçamento aparece na linha, sem precisar passar o mouse; item sem ele tem só o nome", async () => {
    const item = (id: string, descricao: string) => ({ id, tipo: "PRODUTO", produtoId: "fita", descricao, quantidade: 1, valorUnitario: 15, valorTotal: 15, executado: false, materiais: [] });
    await montar([item("a", "Fita — Subsolo · Garagem"), item("b", "Fita")]);
    expect(linhas().map((l) => [txt(l.querySelector("[data-nome-item-os]")), txt(l.querySelector("[data-detalhe-item-os]"))])).toEqual([["Fita", "Subsolo · Garagem"], ["Fita", ""]]);
  });

  it("mudar a quantidade do serviço multiplica os materiais, e a quantidade ajustada à mão fica", async () => {
    for (const m of MATERIAIS) Object.assign(m, { quantidadePorUnidade: m.quantidade });
    try {
      await montar();
      await clicar($('[data-acao="novo-servico"]'));
      await escolher($("[name='servicoId']"), "sInst");
      const qtds = () => $$<HTMLInputElement>("[data-qtd-material]").map((i) => i.value);
      await digitar($("[data-quantidade-item]"), "5");
      expect(qtds()).toEqual(["15", "5", "5"]);
      expect($<HTMLInputElement>("[data-total-item-edicao]")!.value).toBe("4.000,00");
      await digitar($("[data-material='tubo'] [data-qtd-material]"), "14");
      await digitar($("[data-quantidade-item]"), "4");
      expect(qtds()).toEqual(["14", "4", "4"]);
      await salvarItem();
      // 4 × 800,00 + (14 − 12) × 20,00
      expect(posts()[0]).toMatchObject({ quantidade: 4, valorTotal: 3240 });
      expect(posts()[0].materiais.map((m: any) => [m.quantidade, m.quantidadePadrao, m.quantidadePorUnidade])).toEqual([[14, 12, 3], [4, 4, 1], [4, 4, 1]]);
    } finally { for (const m of MATERIAIS) delete (m as any).quantidadePorUnidade; }
  });

  it("serviço do catálogo com composição: painel (kit explodido), tubo 3→5 = 840, peça derivada só leitura; POST com snapshot e total; totais separados", async () => {
    await montar();
    expect(txt(document.body)).toContain("Nenhum item na OS.");
    await clicar($('[data-acao="novo-servico"]'));
    await escolher($("[name='servicoId']"), "sInst");
    expect(chamadas.some((c) => c.url === "/api/ordens/os1/orcamento/catalogo?servicoId=sInst")).toBe(true);
    const painel = $("[data-materiais-linha]")!;
    expect(painel.getAttribute("data-total-materiais")).toBe("3");
    // a edição do item abre a planilha de materiais já expandida (a pessoa pediu "Materiais deste item")
    expect(painel.getAttribute("data-aberto")).toBe("true");
    expect($("[data-material='tubo'] [data-qtd-padrao]")!.getAttribute("data-texto-padrao")).toBe("3 un");
    expect($<HTMLInputElement>("[data-descricao-item]")!.value).toBe("Instalação split");
    expect($<HTMLInputElement>("[data-total-item-edicao]")!.value).toBe("800,00");
    await digitar($("[data-material='tubo'] [data-qtd-material]"), "5");
    expect($("[data-ajuste]")!.getAttribute("data-ajuste")).toBe("40");
    expect($<HTMLInputElement>("[data-total-item-edicao]")!.value).toBe("840,00");
    await salvarItem();
    expect(posts()).toHaveLength(1);
    expect(posts()[0]).toMatchObject({ tipo: "SERVICO", servicoId: "sInst", descricao: "Instalação split", quantidade: 1, valorUnitario: 800, valorTotal: 840, valorManual: false });
    expect(posts()[0].materiais.map((m: any) => [m.produtoId, m.quantidade, m.quantidadePadrao])).toEqual([["tubo", 5, 3], ["suporte", 1, 1], ["cap", 1, 1]]);
    // A lista: serviço 840 + peça derivada 80 (só leitura), totais separados
    expect(linhas().map((l) => [l.getAttribute("data-tipo-item"), l.getAttribute("data-linha-derivada"), txt(l.querySelector("[data-total-item]"))])).toEqual([["SERVICO", null, "Total R$ 840,00"], ["PRODUTO", "true", "Total R$ 80,00"]]);
    expect(txt(linhas()[1].querySelector("[data-peca-de]"))).toBe("Peça · Instalação split");
    // Leva 2: a linha que não se edita mostra o cadeado desabilitado, com o motivo no ⓘ (antes, nenhum botão)
    const cadeadoPeca = linhas()[1].querySelector<HTMLButtonElement>("button[aria-label^='Editar']")!;
    expect([cadeadoPeca.disabled, cadeadoPeca.getAttribute("aria-label")]).toEqual([true, "Editar Capacitor 35uF: edição travada"]);
    expect(linhas()[1].querySelector("[data-edicao-travada]")).not.toBeNull();
    expect(linhas()[1].querySelector("button[aria-label^='Excluir']")).toBeNull();
    expect(txt(linhas()[0].querySelector("[data-com-materiais]"))).toMatch(/3 materiais · ajuste R\$\s?40,00/);
    expect(txt($("[data-total-os]"))).toMatch(/920,00/);
    expect(txt($("[data-total-servicos]"))).toMatch(/840,00/);
    expect(txt($("[data-total-produtos]"))).toMatch(/80,00/);
    // Marcar executado continua igual
    await clicar([...linhas()[0].querySelectorAll("button")].find((b) => txt(b) === "Marcar executado"));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PUT", url: "/api/ordens/os1/orcamento/i1", corpo: { executado: true } });
    expect(txt(linhas()[0])).toContain("Executado");
  });

  it("valor manual + Recalcular; produto do catálogo vira item PRODUTO; linha livre como sempre; editar um item regrava pelo PUT", async () => {
    await montar();
    await clicar($('[data-acao="novo-servico"]'));
    await escolher($("[name='servicoId']"), "sInst");
    await digitar($("[data-total-item-edicao]"), "1000");
    expect(txt($("[data-materiais-linha] [data-valor-manual]"))).toMatch(/Valor manual na linha: R\$\s?1\.000,00/);
    await salvarItem();
    expect(posts()[0]).toMatchObject({ valorTotal: 1000, valorManual: true });
    expect(txt(linhas()[0])).toContain("Valor manual");
    // Editar (leva 2 da padronização): o lápis abre o painel "Editando este item da OS"; os materiais continuam
    // no editor completo, por "Materiais e peças deste item". Lá: unitário base, Recalcular tira o manual, PUT regrava
    await clicar(linhas()[0].querySelector("button[aria-label^='Editar']"));
    expect(document.querySelector('[role="dialog"] h3')?.textContent).toBe("Editando este item da OS");
    await clicar(document.querySelector("[data-acao-secundaria]"));
    expect($<HTMLInputElement>("[data-unitario-item]")!.value).toBe("800,00");
    await clicar($("[data-recalcular]"));
    await salvarItem();
    const put = chamadas.filter((c) => c.metodo === "PUT").at(-1)!;
    expect(put.url).toBe("/api/ordens/os1/orcamento/i1");
    expect(put.corpo).toMatchObject({ valorManual: false, valorTotal: 800 });
    expect(put.corpo.materiais).toHaveLength(3);
    // Produto do catálogo
    await clicar($('[data-acao="novo-produto"]'));
    await escolher($("[name='produtoId']"), "fita");
    expect($("[data-materiais-linha]")).toBeNull();
    await digitar($("[data-quantidade-item]"), "3");
    await salvarItem();
    expect(posts().at(-1)).toMatchObject({ tipo: "PRODUTO", produtoId: "fita", descricao: "Fita", quantidade: 3, valorUnitario: 15 });
    expect(posts().at(-1).materiais).toBeUndefined();
    // Linha livre
    await clicar($('[data-acao="novo-livre"]'));
    await digitar($("[data-descricao-item]"), "Deslocamento");
    await digitar($("[data-unitario-item]"), "50");
    await salvarItem();
    expect(posts().at(-1)).toEqual({ tipo: "SERVICO", servicoId: null, produtoId: null, descricao: "Deslocamento", quantidade: 1, valorUnitario: 50 });
    expect(linhas().map((l) => l.getAttribute("data-tipo-item"))).toEqual(["SERVICO", "PRODUTO", "PRODUTO", "SERVICO"]);
    // Remover o serviço tira a peça derivada junto
    await clicar(linhas()[0].querySelector("button[aria-label^='Excluir']"));
    expect(linhas().map((l) => l.getAttribute("data-tipo-item"))).toEqual(["PRODUTO", "SERVICO"]);
  });

  it("item que veio do orçamento: só leitura com o snapshot à vista; item antigo (sem tipo) renderiza como serviço", async () => {
    await montar([
      { id: "a1", descricao: "Instalação split", quantidade: 1, valorUnitario: 840, valorTotal: 840, executado: false, tipo: "SERVICO", orcamentoServicoId: "orcS1", servicoId: "sInst", valorBase: 800, ajusteMateriais: 40, valorManual: false, materiais: MATERIAIS.map((m, i) => ({ ...m, id: `m${i}`, quantidade: m.produtoId === "tubo" ? 5 : m.quantidade })) },
      { id: "a2", descricao: "Capacitor 35uF", quantidade: 1, valorUnitario: 80, valorTotal: 80, executado: false, tipo: "PRODUTO", produtoId: "cap", materialId: "m2", material: { osItemId: "a1" } },
      { id: "velho", descricao: "Item antigo", quantidade: 2, valorUnitario: 100, valorTotal: 200, executado: true },
    ]);
    expect(linhas().map((l) => [l.getAttribute("data-tipo-item"), txt(l.querySelector("[data-total-item]"))])).toEqual([["SERVICO", "Total R$ 840,00"], ["PRODUTO", "Total R$ 80,00"], ["SERVICO", "Total R$ 200,00"]]);
    expect(txt(linhas()[0])).toContain("Do orçamento");
    // Leva 2: item do orçamento aprovado = cadeado desabilitado, com o motivo no ⓘ (antes, nenhum botão)
    expect(linhas()[0].querySelector<HTMLButtonElement>("button[aria-label^='Editar']")!.disabled).toBe(true);
    expect(linhas()[0].querySelector("[data-edicao-travada]")).not.toBeNull();
    expect(linhas()[0].querySelector("button[aria-label^='Excluir']")).toBeNull();
    const painel = linhas()[0].querySelector("[data-materiais-linha]")!;
    expect(painel.getAttribute("data-somente-leitura")).toBe("true");
    expect(painel.getAttribute("data-total-materiais")).toBe("3");
    // Anotações 01/12: recolhido por padrão (só o resumo); abrir mostra a planilha, só leitura
    expect(painel.getAttribute("data-aberto")).toBe("false");
    await clicar(painel.querySelector("[data-abrir-materiais]"));
    expect(painel.querySelector("[data-qtd-material]")!.hasAttribute("disabled")).toBe(true);
    expect(painel.querySelector("select[name='material-avulso']")).toBeNull();
    expect(painel.querySelector("button[aria-label^='Tirar']")).toBeNull();
    expect(txt(painel)).toMatch(/Ajuste no serviço: \+R\$\s?40,00/);
    expect(txt(linhas()[1].querySelector("[data-peca-de]"))).toBe("Peça · Instalação split");
    expect(txt(linhas()[2])).toContain("Executado");
    expect(txt($("[data-total-os]"))).toMatch(/1\.120,00/);
  });
});
