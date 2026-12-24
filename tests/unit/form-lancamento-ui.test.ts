// @vitest-environment happy-dom
/**
 * O FORMULÁRIO COMUM de receita e despesa (docs/contas-pagar/componente-comum.md, itens 1 a 4; proposta do receber,
 * 1.8), num DOM de verdade:
 *  - o tipo decide: Cliente obrigatório × Fornecedor opcional, Conta de recebimento × Conta de pagamento, NSU só
 *    na receita, a rota, os avisos e a lista para onde Salvar volta;
 *  - os encaixes da despesa aparecem nos lugares pedidos e o que eles gravam vai no corpo (`extras`);
 *  - o botão Nova receita ▾ igual ao do Conta Azul (pergunta 9): serviço, produto e diversa, cada um com destino.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
  "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Distribuidora Exemplo", ativo: true }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Tarifas Bancárias", cor: "#0E7490", ativo: true }] },
  "POST /api/contas-pagar": { status: 201, corpo: { ok: true } },
  "POST /api/contas-receber": { status: 201, corpo: { ok: true } },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/lancamento/form-lancamento");
  await import("@/components/financeiro/lancamento/botao-nova-receita");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
/** O texto do rótulo de um campo (com " *" quando é obrigatório) */
const rotulo = (nome: string) => txt($(`[data-campo-nome="${nome}"] label, [data-campo-nome="${nome}"] span`));
const rotulos = () => $$("[data-campo-nome] label").map(txt);

async function form(tipo: "receita" | "despesa", props: Record<string, unknown> = {}) {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, { tipo, contaPadraoId: "cb1", ...props }));
}

describe("o desenho do Conta Azul (a11 e a12)", () => {
  it.each(["receita", "despesa"] as const)("%s: contraparte, competência, descrição e valor na 1ª linha; a chave Habilitar rateio abre a 2ª, antes de Categoria", async (tipo) => {
    await form(tipo);
    const linha1 = $("[data-linha-contraparte]")!;
    expect([...linha1.children].map((c) => c.getAttribute("data-campo-nome"))).toEqual([tipo === "receita" ? "clienteId" : "fornecedorId", "dataCompetencia", "descricao", "valor"]);
    expect(linha1.nextElementSibling!.querySelector("[data-habilitar-rateio]")).not.toBeNull();
    const rateio = $("[data-habilitar-rateio]")!;
    expect(rateio.querySelector("input")!.getAttribute("role")).toBe("switch");
    expect(txt(rateio)).toBe("Habilitar rateio");
    expect(rateio.nextElementSibling!.getAttribute("data-campo-nome")).toBe("categoriaId");
    // O Parcelamento do CA: À vista, 1x, 2x…
    expect([...$<HTMLSelectElement>("[data-parcelamento]")!.options].slice(0, 4).map((o) => o.textContent)).toEqual(["À vista", "1x", "2x", "3x"]);
  });
});

describe("o tipo decide", () => {
  it("receita: Cliente obrigatório, Conta de recebimento e Informar NSU", async () => {
    await form("receita");
    expect($("[data-form-lancamento=receita]")).not.toBeNull();
    expect(rotulo("clienteId")).toMatch(/^Cliente ?\*/);
    expect(txt(document.body)).toContain("Conta de recebimento");
    expect(txt(document.body)).not.toContain("Conta de pagamento");
    expect($("[data-informar-nsu]")).not.toBeNull();
    await clicar($("[data-salvar]"));
    expect(chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
    expect($$("[data-campo-com-erro]").map((c) => c.getAttribute("data-campo-nome"))).toContain("clienteId");
  });

  it("despesa: Fornecedor opcional, Conta de pagamento, sem NSU; grava em /api/contas-pagar e volta para a lista dela", async () => {
    await form("despesa");
    expect($("[data-form-lancamento=despesa]")).not.toBeNull();
    expect(rotulo("fornecedorId")).toMatch(/^Fornecedor/);
    expect(rotulo("fornecedorId")).not.toContain("*");
    expect(txt(document.body)).toContain("Conta de pagamento");
    expect(txt(document.body)).not.toContain("Conta de recebimento");
    expect($("[data-informar-nsu]")).toBeNull();
    expect(rotulos().some((r) => r.startsWith("Cliente"))).toBe(false);

    // Sem fornecedor, salva (tarifa de banco, imposto)
    await digitar($('[data-campo-nome="descricao"] input'), "Tarifa de manutenção da conta");
    await digitar($("[data-input-dinheiro]"), "39,90");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    await clicar($("[data-salvar]"));
    const posts = chamadas.filter((c) => c.metodo === "POST");
    expect(posts.map((c) => c.url)).toEqual(["/api/contas-pagar"]);
    expect(posts[0].corpo).toMatchObject({
      fornecedorId: null, valorTotal: 39.9, descricao: "Tarifa de manutenção da conta", categoriaId: "cat1",
      dataCompetencia: "2026-12-10", dataVencimento: "2026-12-10", contaBancariaId: "cb1",
    });
    expect(posts[0].corpo).not.toHaveProperty("clienteId");
    expect(posts[0].corpo).not.toHaveProperty("nsu");
    expect(avisos.toast).toHaveBeenCalledWith("Despesa criada.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-pagar");
  });
});

describe("os encaixes da despesa", () => {
  it("aparecem nos lugares pedidos e o que gravam vai no corpo", async () => {
    await form("despesa", {
      encaixes: {
        aoLadoDaContraparte: createElement("div", { "data-campo-pedido": "" }, "Pedido de compra"),
        fimDasInformacoes: createElement("div", { "data-campo-obra": "" }, "Obra"),
        abaixoDaForma: createElement("div", { "data-campo-boleto": "" }, "Linha digitável"),
      },
      extras: { pedidoCompraId: "pc1", projetoId: "ob1", boleto: "" },
    });
    const informacoes = $('[data-bloco="informacoes"]')!;
    const condicao = $('[data-bloco="condicao"]')!;
    // Pedido de compra: logo abaixo da linha do CA (fornecedor, competência, descrição e valor)
    const linhaContraparte = $('[data-campo-nome="fornecedorId"]')!.parentElement!;
    expect(linhaContraparte.matches("[data-linha-contraparte]")).toBe(true);
    expect(linhaContraparte.nextElementSibling!.querySelector("[data-encaixe=contraparte] [data-campo-pedido]")).not.toBeNull();
    // Obra: o último item de Informações do lançamento
    expect(informacoes.lastElementChild!.matches("[data-encaixe=informacoes]")).toBe(true);
    expect(informacoes.querySelector("[data-campo-obra]")).not.toBeNull();
    // Linha digitável: em Condição de pagamento, logo depois da linha da forma de pagamento
    const boleto = condicao.querySelector("[data-encaixe=forma]")!;
    expect(boleto).not.toBeNull();
    expect(boleto.previousElementSibling!.textContent).toContain("Forma de pagamento");

    await digitar($('[data-campo-nome="descricao"] input'), "Gás R-410A");
    await digitar($("[data-input-dinheiro]"), "800");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="cat1"]'));
    await clicar($("[data-salvar]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ pedidoCompraId: "pc1", projetoId: "ob1", boleto: "" });
  });

  it("a receita não tem encaixe nenhum", async () => {
    await form("receita");
    expect($$("[data-encaixe]")).toHaveLength(0);
  });
});

describe("Nova receita ▾, igual ao do Conta Azul", () => {
  it("a ajuda da IA primeiro e com a etiqueta (como lá), depois serviço, produto e diversa, cada um com destino", async () => {
    const { BotaoNovaReceita } = await import("@/components/financeiro/lancamento/botao-nova-receita");
    await montar(createElement(BotaoNovaReceita));
    expect(txt($("[data-nova-receita]"))).toBe("Nova receita");
    await clicar($("[data-nova-receita]"));
    const itens = $$("[data-menu-acoes] [role=menuitem]");
    // Prova de 22/12 (linha 60): com o módulo Frivo IA, o "Preencher com a ajuda da IA" do Conta Azul abre a Nova receita com o Ler documento
    expect(itens.map(txt)).toEqual(["Preencher com a ajuda da IANovidade", "Receita de serviço", "Receita de produto", "Receita diversa"]);
    expect(itens.map((i) => i.getAttribute("href"))).toEqual([
      "/financeiro/contas-receber/nova?ler=1",
      "/ordens?faturar=os&periodo=todos", "/financeiro/contas-receber/nova?receita=produto", "/financeiro/contas-receber/nova",
    ]);
  });

  it("sem o módulo Frivo IA, o Preencher com a ajuda da IA não aparece", async () => {
    const { BotaoNovaReceita } = await import("@/components/financeiro/lancamento/botao-nova-receita");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    await montar(createElement(ModulosProvider, { desligados: ["frivoIa"], children: createElement(BotaoNovaReceita) }));
    await clicar($("[data-nova-receita]"));
    expect($$("[data-menu-acoes] [role=menuitem]").map(txt)).toEqual(["Receita de serviço", "Receita de produto", "Receita diversa"]);
  });

  it("sem acesso às OS, Receita de serviço fica apagada com o motivo (nunca um botão sem destino)", async () => {
    const { BotaoNovaReceita } = await import("@/components/financeiro/lancamento/botao-nova-receita");
    await montar(createElement(BotaoNovaReceita), montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await clicar($("[data-nova-receita]"));
    const servico = $('[data-menu-acoes] [data-item="receita-servico"]')!;
    expect(servico.getAttribute("aria-disabled")).toBe("true");
    expect(servico.getAttribute("title")).toBe("Sem acesso às ordens de serviço.");
    expect(servico.getAttribute("href")).toBeNull();
    expect($('[data-menu-acoes] [data-item="receita-diversa"]')!.getAttribute("href")).toBe("/financeiro/contas-receber/nova");
  });
});

describe("o padrão das telas novas: um jeito só de campo, e as buscas acham", () => {
  it("todo campo de uma linha tem a mesma altura (py-2.5) e toda lista nativa tem a seta da casa", async () => {
    await form("receita");
    const campos = [
      ...$$("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([data-campo-busca])"),
      ...$$("[data-busca-select]"),
    ].filter((el) => !el.className.includes("opacity-0") && /\bborder\b/.test(el.className)); // o campo com a borda (o do cliente fica dentro da caixa dele)
    expect(campos.length).toBeGreaterThan(4);
    for (const el of campos) expect(el.className, el.outerHTML.slice(0, 120)).toMatch(/\bpy-2\.5\b/);
    const selects = $$("select");
    expect(selects.length).toBeGreaterThanOrEqual(2);
    for (const s of selects) expect(s.className, s.outerHTML.slice(0, 120)).toMatch(/\bselect-seta\b/);
    // "Selecione…" vazio no cinza do placeholder, como o BuscaSelect
    const forma = selects.find((s) => (s as HTMLSelectElement).value === "")!;
    expect(forma.className).toMatch(/text-ink-subtle/);
  });

  it("a busca do seletor ignora acento: \"servico\" acha \"Serviços de campo\" no Centro de custo", async () => {
    respostas["GET /api/cadastros/centros-custo"] = { status: 200, corpo: [{ id: "cc1", nome: "Serviços de campo", ativo: true }, { id: "cc2", nome: "Administrativo", ativo: true }] };
    try {
      await form("receita");
      const centro = $('[data-seletor-cadastro="centros-custo"] [data-busca-select]')!;
      await clicar(centro);
      await digitar($("[data-campo-busca]"), "servico");
      expect($$("[data-lista-busca] [role=option]").map(txt)).toEqual(["Serviços de campo"]);
    } finally {
      respostas["GET /api/cadastros/centros-custo"] = { status: 200, corpo: [] };
    }
  });

  it("como no Conta Azul (auditoria, linhas 706 a 710): linha embaixo dos títulos, campos vazios em branco, R$ na caixa e ⓘ em Categoria e Centro de custo", async () => {
    for (const tipo of ["receita", "despesa"] as const) {
      await form(tipo);
      for (const id of ["titulo-info-lancamento", "titulo-condicao"]) expect($(`#${id}`)!.className).toContain("border-b");
      expect($("[data-caixa-moeda]")!.textContent).toBe("R$");
      expect($("[data-input-dinheiro]")!.className).not.toContain("text-right");
      const tela = txt($("[data-form-lancamento]"));
      for (const t of ["Opcional", "Selecione", "Não definida"]) expect(tela).not.toContain(t);
      const ajudas = $$('button[aria-label^="Ajuda"]').map((b) => b.getAttribute("aria-label"));
      expect(ajudas).toEqual(expect.arrayContaining(["Ajuda: Categoria", "Ajuda: Centro de custo"]));
      expect(ajudas).not.toContain("Ajuda: Data de competência");
    }
  });
});

describe("despesa no cartão (padrão Conta Azul): o vencimento é o da fatura em que a compra cai", () => {
  const cartao = { id: "vs", nome: "Visa", ativo: true, tipo: "CARTAO_CREDITO", diaFechamento: 20, diaVencimento: 28 };
  const chave = "GET /api/cadastros/contas-bancarias";
  const antes = respostas[chave];
  beforeEach(() => { respostas[chave] = { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true, tipo: "CORRENTE" }, cartao] }; });
  afterEach(() => { respostas[chave] = antes; });
  const venc = () => $('[data-campo-nome="dataVencimento"]')!;
  const enviar = async () => {
    await digitar($('[data-campo-nome="descricao"] input'), "Bomba");
    await digitar($('[data-campo-nome="valor"] input'), "1000,00");
  };

  it("à vista e pago: vence na fatura de dez, a baixa é no dia da compra", async () => {
    await form("despesa", { contaInicialId: "vs", categoriaInicial: "cat1" });
    expect(venc().querySelector("input")!.value).toMatch(/28\/12\/2026|2026-12-28/);
    expect(txt(venc())).toContain("Fatura de dez/2026");
    await enviar();
    await clicar($("[data-pago]"));
    await clicar($("[data-salvar]"));
    const c = chamadas.find((x) => x.metodo === "POST")!.corpo;
    expect(JSON.stringify(c)).toContain("2026-12-28");
    expect(c).toMatchObject({ contaBancariaId: "vs", baixaEm: "2026-12-10" });
  });

  it("3x: uma parcela em cada fatura; a conta corrente e a receita seguem como antes", async () => {
    await form("despesa", { contaInicialId: "vs", categoriaInicial: "cat1" });
    await enviar();
    await act(async () => { const s = $<HTMLSelectElement>("[data-parcelamento]")!; s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    await clicar($("[data-salvar]"));
    const c = JSON.stringify(chamadas.find((x) => x.metodo === "POST")!.corpo);
    for (const v of ["2026-12-28", "2027-01-28", "2027-02-28"]) expect(c).toContain(v);
  });

  it("na conta corrente, o vencimento continua o dia da compra", async () => {
    await form("despesa");
    expect(venc().querySelector("input")!.value).toMatch(/10\/12\/2026|2026-12-10/);
    expect(txt(venc())).not.toContain("Fatura");
  });
});
