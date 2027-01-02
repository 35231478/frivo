// @vitest-environment happy-dom
/**
 * Contas financeiras: a lista no padrão das listas do Financeiro e o selo de cada banco.
 *  - o selo (lib/financeiro/bancos-marcas + components/financeiro/logo-banco): a sigla na cor da marca pelo código
 *    COMPE, as iniciais num selo neutro para o banco fora da tabela, a carteira para a conta sem banco; o nome do
 *    banco no aria-label e no title; a sigla fora do texto da página;
 *  - a lista: cabeçalho "Saldo atual" (o R$ vai no valor, igual em toda linha), Tipo vazio com traço, ações da linha
 *    em ícones (Editar abre a gaveta, não a página), "Lançamentos sem conta" com a ⓘ no lugar do "(Em branco)",
 *    nenhum link dentro de link (a hidratação quebrava), Excluir pergunta com título de verdade;
 *  - Reativar na aba Inativas: as abas continuam e a lista acompanha o refresh;
 *  - Agência: só números.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { BANCOS, bancoDoCodigo } from "@/lib/financeiro/bancos";
import { MARCAS_BANCO, iniciaisDoBanco, logoDaMarca, marcaDoBanco, nomeCurtoBanco } from "@/lib/financeiro/bancos-marcas";
import { AGENCIA_VALIDA, MSG, errosDosDados, limparAgencia } from "@/lib/financeiro/contas-financeiras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras", useSearchParams: () => new URLSearchParams(nav.busca),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => false) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("O logo do banco: a tabela de marcas", () => {
  it("os onze bancos principais têm logo, pelo código COMPE", () => {
    const codigo = (c: string) => marcaDoBanco(c)?.codigo;
    const principais = ["077", "341", "237", "001", "104", "033", "260", "756", "748", "336", "208"];
    expect(principais.map(codigo)).toEqual(principais);
  });

  it("toda marca é de um banco da lista do Banco Central e tem o SVG oficial em public/bancos, sem script", () => {
    for (const [codigo, m] of Object.entries(MARCAS_BANCO)) {
      expect(bancoDoCodigo(codigo), codigo).not.toBeNull();
      expect(m.codigo).toBe(codigo);
      expect(logoDaMarca(m)).toBe(`/bancos/${codigo}.svg`);
      const svg = ler(`public/bancos/${codigo}.svg`);
      expect(svg, codigo).toMatch(/^<svg[\s>]/);
      expect(svg, codigo).not.toMatch(/<script|\son[a-z]+=|<foreignObject|href="https?:/i);
    }
    // Os dez do topo do seletor de banco têm logo
    for (const b of BANCOS.slice(0, 10)) expect(marcaDoBanco(b.codigo), b.codigo).not.toBeNull();
    // A origem de cada arquivo está documentada
    const doc = ler("docs/financeiro/logos-bancos.md");
    for (const codigo of Object.keys(MARCAS_BANCO)) expect(doc, codigo).toContain(`| ${codigo} |`);
  });

  it("banco fora da tabela: sem marca, as iniciais do que diz o banco; a conta antiga acha a marca pelo nome digitado", () => {
    expect(marcaDoBanco("707")).toBeNull();
    expect(iniciaisDoBanco("Banco Daycoval S.A.")).toBe("D");
    expect(iniciaisDoBanco("Banco Exemplo")).toBe("E");
    expect(iniciaisDoBanco("BANESTES S.A. Banco do Estado do Espírito Santo")).toBe("BE");
    expect(iniciaisDoBanco("")).toBe("");
    expect(marcaDoBanco(null, "Itaú")?.codigo).toBe("341");
    expect(marcaDoBanco(null, " Banco do Brasil ")?.codigo).toBe("001");
    expect(marcaDoBanco(null, "Banco Exemplo")).toBeNull();
    expect(marcaDoBanco(null, null)).toBeNull();
  });

  it("o nome curto quando a lista traz a razão social; senão o nome que veio", () => {
    expect(nomeCurtoBanco("290", "PAGSEGURO INTERNET INSTITUIÇÃO DE PAGAMENTO S.A.")).toBe("PagBank");
    expect(nomeCurtoBanco("323", "MERCADO PAGO INSTITUIÇÃO DE PAGAMENTO LTDA.")).toBe("Mercado Pago");
    expect(nomeCurtoBanco("341", "Itaú Unibanco")).toBe("Itaú Unibanco");
    expect(nomeCurtoBanco(null, "Banco Exemplo")).toBe("Banco Exemplo");
    expect(nomeCurtoBanco(null, "")).toBe("");
  });

  it("os logos não passam pelo middleware (arquivo estático, sem sessão)", () => {
    expect(ler("middleware.ts")).toMatch(/\|bancos\/\.\*\|/);
  });
});

describe("O logo do banco: o componente", () => {
  let LogoBanco: typeof import("@/components/financeiro/logo-banco").LogoBanco;
  beforeAll(async () => { ({ LogoBanco } = await import("@/components/financeiro/logo-banco")); });
  const html = (props: Record<string, unknown>) => {
    const d = document.createElement("div");
    d.innerHTML = renderToStaticMarkup(createElement(LogoBanco, props));
    // O React 19 põe um <link rel="preload"> antes do logo com <img>: o logo é o [data-logo-banco]
    return d.querySelector("[data-logo-banco]") as HTMLElement;
  };

  it("banco da tabela: o SVG oficial num círculo, o nome no aria-label e no title, sem texto na página", () => {
    const el = html({ codigoBanco: "341" });
    expect([el.getAttribute("role"), el.getAttribute("aria-label"), el.getAttribute("title")]).toEqual(["img", "Itaú Unibanco", "Itaú Unibanco"]);
    expect(el.getAttribute("data-logo-banco")).toBe("341");
    expect(el.className).toMatch(/rounded-full/);
    expect(el.querySelector("img")?.getAttribute("src")).toBe("/bancos/341.svg");
    expect(el.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(el.textContent).toBe("");
    expect(html({ codigoBanco: "290" }).getAttribute("aria-label")).toBe("PagBank");
    // Conta antiga, sem código: o logo pelo nome digitado
    expect(html({ banco: "Bradesco" }).querySelector("img")?.getAttribute("src")).toBe("/bancos/237.svg");
  });

  it("outro banco: as iniciais num círculo neutro; conta antiga com o nome digitado", () => {
    const el = html({ codigoBanco: "707" });
    expect([el.getAttribute("data-logo-banco"), el.getAttribute("aria-label")]).toEqual(["neutro", "Banco Daycoval S.A."]);
    expect(el.className).toMatch(/rounded-full/);
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("[data-sigla]")?.getAttribute("data-sigla")).toBe("D");
    expect(html({ banco: "Banco Exemplo" }).querySelector("[data-sigla]")?.getAttribute("data-sigla")).toBe("E");
  });

  it("sem banco (Caixinha, dinheiro): a carteira, com o nome acessível", () => {
    const el = html({ codigoBanco: null, banco: "", semBanco: "Caixinha, sem banco" });
    expect([el.getAttribute("data-logo-banco"), el.getAttribute("aria-label"), el.getAttribute("title")]).toEqual(["sem-banco", "Caixinha, sem banco", "Caixinha, sem banco"]);
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("o mesmo logo no seletor de banco, na página da conta, nos seletores de conta e em Integrações bancárias", () => {
    expect(ler("components/cadastros/editores/editor-conta-financeira.tsx")).toMatch(/icone: <LogoBanco codigoBanco=\{b\.codigo\} banco=\{b\.nome\} \/>/);
    expect(ler("components/ui/busca-select.tsx")).toMatch(/icone\?: ReactNode;/);
    expect(ler("components/financeiro/conta-financeira-editar.tsx")).toMatch(/<LogoBanco codigoBanco=\{conta\.codigoBanco\}/);
    expect(ler("components/cadastros/seletor-cadastro.tsx")).toMatch(/icone: iconeDoItem\(entidade, o\.item\)/);
    expect(ler("components/config/integracoes-bancarias.tsx")).toMatch(/<LogoBanco codigoBanco=\{b\.compe\}/);
  });
});

describe("Agência: só números", () => {
  const ok = { tipo: "CORRENTE", nome: "Itaú PJ", codigoBanco: "341", agencia: "1234", conta: "12345-6", modalidade: "PJ" };
  it("letra ou dígito na agência não passa (a tela e o servidor usam a mesma regra)", () => {
    expect(errosDosDados(ok)).toEqual({});
    expect(errosDosDados({ ...ok, agencia: "12a34" })).toEqual({ agencia: MSG.agenciaNumeros });
    expect(errosDosDados({ ...ok, agencia: "1234-5" })).toEqual({ agencia: MSG.agenciaNumeros });
    expect(errosDosDados({ ...ok, agencia: "" })).toEqual({ agencia: MSG.agencia });
    expect(AGENCIA_VALIDA.test("0001")).toBe(true);
  });
  it("o campo guarda só os números enquanto se digita; colar com o dígito deixa a agência", () => {
    expect(limparAgencia("12a34")).toBe("1234");
    expect(limparAgencia("1234-5")).toBe("1234");
    expect(limparAgencia("ag. 0001")).toBe("0001");
    expect(limparAgencia("12345678")).toBe("123456");
    expect(ler("components/cadastros/editores/editor-conta-financeira.tsx")).toMatch(/onChange=\{\(e\) => setAgencia\(limparAgencia\(e\.target\.value\)\)\}/);
  });
});

// ── A lista ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Conta = Record<string, any>;
const ITAU: Conta = { id: "itau", nome: "QA Conta Itau", ativo: true, padrao: false, tipo: "CORRENTE", codigoBanco: "341", banco: "Itaú Unibanco", bancoNome: "Itaú Unibanco", saldo: 1234.5, contaPagamentoId: null, conciliacao: { pendencias: 3 } };
const PRINCIPAL: Conta = { id: "principal", nome: "Conta principal", ativo: true, padrao: true, tipo: null, codigoBanco: null, banco: "Banco Exemplo", bancoNome: "Banco Exemplo", saldo: -80, contaPagamentoId: null, conciliacao: null };
const CAIXA: Conta = { id: "caixa", nome: "Caixa da loja", ativo: true, padrao: false, tipo: "CAIXINHA", codigoBanco: null, banco: null, bancoNome: "", saldo: 0, contaPagamentoId: null, conciliacao: null };
const ANTIGA: Conta = { id: "antiga", nome: "Bradesco antiga", ativo: false, padrao: false, tipo: "CORRENTE", codigoBanco: "237", banco: "Bradesco", bancoNome: "Bradesco", saldo: 0, contaPagamentoId: null, conciliacao: null };

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [() => import("@/components/providers/permissoes-provider"), () => import("@/components/financeiro/contas-financeiras-view")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); avisos.toast.mockClear(); avisos.confirmar.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : null });
    // A conferência antes de excluir (encerrar-conta-server): esta conta nunca foi usada
    if (url.endsWith("/encerrar")) return new Response(JSON.stringify({ semUso: true, saldo: 0, tipo: null, bloqueio: null, emAberto: {} }), { status: 200 });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function elemento(contas: Conta[], extra: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ContasFinanceirasView } = await import("@/components/financeiro/contas-financeiras-view");
  const props = { contas, emBranco: -150.25, total: 1004.25, podeEditar: true, podeVerDetalhe: true, hoje: "2026-12-16", ...extra };
  return createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContasFinanceirasView, props as any) });
}
async function montar(contas: Conta[], extra: Record<string, unknown> = {}) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const el = await elemento(contas, extra);
  await act(async () => { root.render(el); });
  await esperar();
}
async function renderDeNovo(contas: Conta[]) {
  const el = await elemento(contas);
  await act(async () => { root.render(el); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string, de: ParentNode = document) => de.querySelector(sel) as T | null;
const $$ = (sel: string, de: ParentNode = document) => [...de.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const tabela = () => $("[data-tabela-contas]")!;
const celula = (linha: string, col: string) => $(`[data-linha-conta="${linha}"] [data-celula="${col}"]`, tabela());

describe("A lista de contas financeiras", () => {
  it("o cabeçalho no padrão: título com Voltar e ⓘ, Nova conta financeira; Saldo atual sem o (R$) e o R$ em todo valor", async () => {
    await montar([ITAU, PRINCIPAL, CAIXA, ANTIGA]);
    expect(txt($("h1"))).toBe("Contas financeiras");
    expect($("[data-voltar]")?.getAttribute("href")).toBe("/financeiro");
    expect($("[data-nova-conta]")).not.toBeNull();
    const titulos = $$("th", tabela()).map(txt);
    // Auditoria CA (23/12): a Situação começa escondida (as inativas têm a aba delas); o Extrato bancário (o Importar de cada conta) à vista, como no Conta Azul
    expect(titulos).toEqual(["Banco", "Nome da conta", "Tipo de conta", "Conciliações", "Extrato bancário", "Saldo atual", "Ações"]);
    expect(titulos.join(" ")).not.toMatch(/R\$/);
    for (const id of ["itau", "principal", "caixa"]) expect(txt(celula(id, "saldo"))).toMatch(/^-?R\$\s/);
    expect(txt(celula("principal", "saldo"))).toBe("-R$ 80,00");
  });

  it("Banco com o selo; Tipo vazio com traço; a conta sem banco diz que não tem banco", async () => {
    await montar([ITAU, PRINCIPAL, CAIXA]);
    expect($("[data-logo-banco]", celula("itau", "banco")!)?.getAttribute("aria-label")).toBe("Itaú Unibanco");
    expect(txt(celula("itau", "banco"))).toBe("Itaú Unibanco");
    expect($("[data-logo-banco]", celula("principal", "banco")!)?.getAttribute("data-logo-banco")).toBe("neutro");
    expect(txt(celula("principal", "tipo"))).toBe("—");
    expect(txt(celula("itau", "tipo"))).toBe("Corrente");
    expect($("[data-logo-banco]", celula("caixa", "banco")!)?.getAttribute("aria-label")).toBe("Caixinha, sem banco");
    expect(txt(celula("caixa", "banco"))).toBe("Sem banco");
  });

  it("o Caixinha não tem Importar (não há banco nem extrato); as outras têm, e ele também se já importou um", async () => {
    await montar([ITAU, CAIXA, { ...CAIXA, id: "antigo", conciliacao: { pendencias: 0 } }]);
    const tem = (id: string) => !!$(`[data-importar-extrato="${id}"]`);
    expect(["itau", "caixa", "antigo"].map(tem)).toEqual([true, false, true]);
  });

  it("Editar e Excluir escritos na linha, como no Conta Azul, com o nome da conta no rótulo; o Editar abre a gaveta, não a página", async () => {
    await montar([ITAU, PRINCIPAL]);
    const acoes = celula("itau", "acoes")!;
    expect($$("button[aria-label]", acoes).map((b) => b.getAttribute("aria-label")).filter((r) => !r!.startsWith("Ações"))).toEqual(["Editar QA Conta Itau", "Excluir QA Conta Itau", "Mais opções de QA Conta Itau"]);
    expect($$("a", acoes)).toHaveLength(0);
    expect(txt($("[data-editar-conta]", acoes))).toBe("Editar");
    expect(txt($("[data-excluir-conta]", acoes))).toBe("Excluir");
    await clicar($("[data-editar-conta]", acoes));
    expect(nav.push).not.toHaveBeenCalled();
    expect($("[data-editor-conta-financeira]")).not.toBeNull();
  });

  it("a linha abre a conta: o detalhe com o Fluxo de caixa; sem ele, a página da conta", async () => {
    await montar([ITAU]);
    expect($("[data-linha-conta=\"itau\"]")?.getAttribute("data-abrir")).toBe("/financeiro/contas-financeiras/itau");
    act(() => root.unmount()); caixa.remove();
    await montar([ITAU], { podeVerDetalhe: false });
    await clicar(celula("itau", "nome"));
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-financeiras/itau/editar");
  });

  it("nenhum link dentro de outro link (o cartão da conta com pendências quebrava a hidratação)", async () => {
    await montar([ITAU, PRINCIPAL, CAIXA]);
    expect($$("a a")).toHaveLength(0);
    expect($("[data-cartao-conta=\"itau\"] [data-abrir-pendencias]")).not.toBeNull();
    // E no HTML do servidor: o navegador desmonta <a> dentro de <a>, e a árvore deixa de bater com a do React
    const { renderToString } = await import("react-dom/server");
    const d = document.createElement("div");
    d.innerHTML = renderToString(await elemento([ITAU, PRINCIPAL, CAIXA]));
    expect($$("a a", d)).toHaveLength(0);
    expect($$("[data-abrir-pendencias]", d).length).toBeGreaterThan(0);
  });

  it("no celular: o Ordenar fica ao lado da pesquisa, o nome aparece inteiro e a linha do extrato só existe na conta com extrato", async () => {
    await montar([ITAU, CAIXA]);
    expect($("[data-busca-contas]")!.nextElementSibling?.getAttribute("data-lugar-barra-cartoes")).toBe("contas-financeiras");
    expect($("[data-ordenar-cartoes]", $("[data-lugar-barra-cartoes]")!)).not.toBeNull();
    const itau = $("[data-cartao-conta=\"itau\"]")!, cartaoCaixa = $("[data-cartao-conta=\"caixa\"]")!;
    for (const parte of ["Itaú Unibanco", "Corrente", "QA Conta Itau", "R$ 1.234,50", "3 pendências", "Importar"]) expect(txt(itau)).toContain(parte);
    expect($("[data-extrato-da-conta]", itau)).not.toBeNull();
    expect($("[data-extrato-da-conta]", cartaoCaixa)).toBeNull();
    for (const c of [itau, cartaoCaixa]) expect($("[data-mais-acoes-conta], [data-mais-acoes]", c)).not.toBeNull();
    expect($$(".truncate", itau).map(txt)).not.toContain("QA Conta Itau");
    await montar([]);
    expect($("[data-contas-financeiras]:last-of-type [data-lugar-barra-cartoes]", caixa)).toBeNull();
  });

  it("o rodapé: Lançamentos sem conta, com a ⓘ do que ele junta e o número que veio; o saldo de todas as contas", async () => {
    await montar([ITAU, PRINCIPAL]);
    const linha = $("[data-saldo-em-branco]")!;
    expect(txt($("dt", linha))).toBe("Lançamentos sem conta");
    expect(txt($("dd", linha))).toBe("-R$ 150,25");
    const dica = $("[data-dica]", linha)!;
    expect(dica.getAttribute("aria-label")).toBe("Ajuda: Lançamentos sem conta");
    expect(txt(document.getElementById(dica.getAttribute("aria-describedby")!))).toBe(
      "Pagamentos e recebimentos registrados sem conta financeira. Entram no saldo de todas as contas.");
    expect(document.body.textContent).not.toMatch(/Em branco/);
    expect(txt($("[data-saldo-total] dd"))).toBe("R$ 1.004,25");
  });

  it("Excluir pergunta com título de verdade", async () => {
    await montar([ITAU]);
    await clicar($("[data-excluir-conta=\"itau\"]"));
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    const o = avisos.confirmar.mock.calls[0][0] as { titulo?: string; mensagem: string; confirmarTexto?: string };
    expect(o.titulo).toBe("Excluir conta financeira?");
    expect(o.mensagem).toContain("QA Conta Itau");
    expect(o.confirmarTexto).toBe("Excluir");
    expect(chamadas.filter((c) => c.metodo === "DELETE")).toHaveLength(0);
  });

  it("?novo=1 (o botão do Painel financeiro sem conta): abre o cadastro uma vez e tira o parâmetro; só para quem edita", async () => {
    nav.busca = "novo=1"; nav.replace.mockClear();
    try {
      await montar([]);
      expect(nav.replace).toHaveBeenCalledWith("/financeiro/contas-financeiras", { scroll: false });
      expect($("[role=dialog]")).not.toBeNull();
      act(() => root.unmount()); caixa.remove();
      await montar([], { podeEditar: false });
      expect($("[role=dialog]")).toBeNull();
    } finally { nav.busca = ""; }
  });

  it("as abas ficam à vista mesmo sem conta inativa", async () => {
    await montar([ITAU, PRINCIPAL]);
    expect($$("[role=tab]").map(txt)).toEqual(["Ativas (2)", "Inativas (0)"]);
  });

  it("Reativar na aba Inativas: grava, atualiza e as abas continuam; a lista acompanha o que veio do servidor", async () => {
    await montar([ITAU, ANTIGA]);
    await clicar($("[role=tab][data-aba=\"inativas\"]"));
    expect($("[data-linha-conta=\"antiga\"]")).not.toBeNull();
    const reativar = $("[data-reativar-conta=\"antiga\"]")!;
    expect(reativar.getAttribute("aria-label")).toBe("Reativar Bradesco antiga");
    expect($("[data-excluir-conta=\"antiga\"]")).toBeNull();
    await clicar(reativar);
    expect(chamadas.find((c) => c.metodo === "PATCH")).toEqual({ url: "/api/cadastros/contas-bancarias/antiga", metodo: "PATCH", corpo: { ativo: true } });
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // O refresh traz a conta ativa: as abas continuam, a aba Inativas fica vazia e diz isso
    await renderDeNovo([ITAU, { ...ANTIGA, ativo: true }]);
    expect($$("[role=tab]").map(txt)).toEqual(["Ativas (2)", "Inativas (0)"]);
    expect($("[role=tab][data-aba=\"inativas\"]")?.getAttribute("aria-selected")).toBe("true");
    expect(txt($("[data-lista-vazia]"))).toContain("Nenhuma conta inativa.");
    await clicar($("[role=tab][data-aba=\"ativas\"]"));
    expect($("[data-linha-conta=\"antiga\"]")).not.toBeNull();
    expect($("[data-excluir-conta=\"antiga\"]")).not.toBeNull();
  });

  it("a busca sem resultado: o estado vazio da casa, com Limpar busca", async () => {
    await montar([ITAU]);
    const campo = $<HTMLInputElement>("[data-busca-contas] input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(campo, "zzz");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await esperar();
    expect(txt($("[data-lista-vazia]"))).toContain("Nenhum resultado para “zzz”.Limpar filtros");
  });
});

describe("Contas financeiras: saldos do rodapé, situação e ações com nome", () => {
  it("197: nada entre os botões e a busca; os saldos por grupo ficam no rodapé, só dos grupos que têm conta ativa", async () => {
    const CARTAO: Conta = { id: "cartao", nome: "Cartão Itaú", ativo: true, padrao: false, tipo: "CARTAO_CREDITO", codigoBanco: "341", banco: "Itaú", bancoNome: "Itaú Unibanco", saldo: -300, contaPagamentoId: "itau", conciliacao: null };
    await montar([ITAU, PRINCIPAL, { ...CAIXA, saldo: 50 }, CARTAO, ANTIGA]);
    expect($("[data-cartoes-saldo]")).toBeNull();
    const grupo = (d: string) => [txt($("dt", $(`[data-saldo-grupo="${d}"]`)!)), txt($("dd", $(`[data-saldo-grupo="${d}"]`)!))];
    // Em bancos: Itaú (1.234,50) + Conta principal sem tipo (-80); a inativa fica de fora
    expect(grupo("bancos")).toEqual(["Em bancos (2)", "R$ 1.154,50"]);
    expect(grupo("caixinha")).toEqual(["Em caixinha (1)", "R$ 50,00"]);
    expect(grupo("cartoes")).toEqual(["Cartões de crédito (1)", "-R$ 300,00"]);
    await renderDeNovo([ITAU]);
    expect($$("[data-saldo-grupo]")).toHaveLength(1);
  });

  it("199: o boleto com problema aparece junto do nome, com a causa; o que está ligado, não", async () => {
    await montar([{ ...ITAU, boleto: { codigo: "LIGADA", tom: "ok", texto: "Ligada" } }, { ...PRINCIPAL, boleto: { codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: "Falha ao obter token (401)" } }]);
    expect(txt(celula("itau", "nome"))).not.toContain("Boleto");
    expect(txt(celula("principal", "nome"))).toContain("Boleto: com erro");
    expect($("[data-boleto-alerta=\"ERRO\"]", celula("principal", "nome")!)!.parentElement!.getAttribute("title")).toBe("Falha ao obter token (401)");
  });

  it("200, 201 e 203: ordena por Conciliações (quem nunca importou no fim); Ações com texto na linha; a lupa é um botão", async () => {
    await montar([CAIXA, { ...ITAU, conciliacao: { pendencias: 7 } }, { ...PRINCIPAL, conciliacao: { pendencias: 2 } }]);
    const ordem = () => $$("[data-linha-conta]").map((l) => l.getAttribute("data-linha-conta"));
    const cabecalho = () => $$("th button", tabela()).find((b) => txt(b).startsWith("Conciliações"))!;
    await clicar(cabecalho());
    expect(ordem()).toEqual(["principal", "itau", "caixa"]);
    await clicar(cabecalho());
    expect(ordem()).toEqual(["itau", "principal", "caixa"]);
    expect(txt($("[data-linha-conta] [data-mais-acoes-conta]"))).toBe("Ações");
    expect(txt($("[data-busca-contas] label > span"))).toBe("Pesquise pelo nome da conta"); // o rótulo em cima do campo
    expect($("[data-busca-contas] [data-botao-lupa]")).not.toBeNull();
  });

  it("a encerrada: aparece nas Inativas com o nome marcado e sem Excluir; Reativar tira a marca", async () => {
    await montar([ITAU, { ...ANTIGA, nome: "Bradesco antiga (Encerrada)" }]);
    await clicar($("[role=tab][data-aba=\"inativas\"]"));
    await clicar($("[data-mais-acoes-conta=\"antiga\"]"));
    expect($("[data-excluir-conta=\"antiga\"]")).toBeNull();
    await clicar($("[data-reativar-conta=\"antiga\"]"));
    expect(chamadas.find((c) => c.metodo === "PATCH")?.corpo).toEqual({ ativo: true, nome: "Bradesco antiga" });
  });

  it("o ⋮ da linha: Ver extrato, Importar extrato, Tornar padrão e Inativar, cada um com nome; Tornar padrão e Inativar gravam", async () => {
    await montar([ITAU, PRINCIPAL, CAIXA]);
    await clicar($("[data-mais-acoes-conta=\"itau\"]"));
    expect($$("[role=menuitem], [data-item]").map(txt).filter(Boolean)).toEqual(["Ver extrato", "Importar extrato", "Tornar padrão", "Inativar"]);
    expect($("[data-ver-extrato=\"itau\"]")?.getAttribute("href")).toBe("/financeiro/contas-financeiras/itau");
    await clicar($("[data-tornar-padrao=\"itau\"]"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toEqual({ url: "/api/cadastros/contas-bancarias/itau", metodo: "PATCH", corpo: { padrao: true } });
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // A padrão não oferece Tornar padrão; a caixinha também não (padrão é de conta corrente)
    await clicar($("[data-mais-acoes-conta=\"principal\"]"));
    expect($("[data-tornar-padrao=\"principal\"]")).toBeNull();
    // D-15: a principal tem saldo (-80,00): a confirmação mostra o saldo, pede a transferência e não grava
    const pedidos: unknown[] = [];
    const ouvir = (e: Event) => pedidos.push((e as CustomEvent).detail);
    window.addEventListener("frivo:transferir-saldo", ouvir);
    avisos.confirmar.mockResolvedValueOnce(true);
    await clicar($("[data-inativar-conta=\"principal\"]"));
    window.removeEventListener("frivo:transferir-saldo", ouvir);
    expect(avisos.confirmar.mock.calls.at(-1)?.[0]).toMatchObject({ titulo: "Transfira o saldo antes", confirmarTexto: "Transferir saldo" });
    expect((avisos.confirmar.mock.calls.at(-1)?.[0] as { mensagem: string }).mensagem).toMatch(/^A conta tem saldo de -?R\$\s?-?80,00\. Transfira o saldo para outra conta antes de inativar\.$/);
    expect(pedidos).toEqual([{ contaId: "principal", nome: "Conta principal", saldo: -80 }]);
    expect(chamadas.filter((c) => c.metodo === "PATCH" && (c.corpo as { ativo?: boolean }).ativo === false)).toEqual([]);
    await clicar($("[data-mais-acoes-conta=\"caixa\"]"));
    expect($("[data-tornar-padrao=\"caixa\"]")).toBeNull();
  });

  it("a inativa se exclui pelo ⋮, sem reativar antes (a mesma pergunta do Excluir da ativa)", async () => {
    await montar([ITAU, ANTIGA]);
    await clicar($("[role=tab][data-aba=\"inativas\"]"));
    await clicar($("[data-mais-acoes-conta=\"antiga\"]"));
    expect($$("[role=menuitem], [data-item]").map(txt).filter(Boolean)).toEqual(["Ver extrato", "Excluir"]);
    await clicar($("[data-excluir-conta=\"antiga\"]"));
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect((avisos.confirmar.mock.calls[0][0] as { titulo?: string }).titulo).toBe("Excluir conta financeira?");
  });

  it("sem permissão de editar: só o que é de ver (Ver extrato), sem lápis nem lixeira", async () => {
    await montar([ITAU], { podeEditar: false });
    expect($("[data-editar-conta]")).toBeNull();
    expect($("[data-excluir-conta]")).toBeNull();
    await clicar($("[data-mais-acoes-conta=\"itau\"]"));
    expect($("[data-ver-extrato=\"itau\"]")).not.toBeNull();
    expect($("[data-tornar-padrao=\"itau\"]")).toBeNull();
    expect($("[data-inativar-conta=\"itau\"]")).toBeNull();
  });
});

describe("A gaveta de editar abre com o número da conta", () => {
  it("o número da conta vem preenchido e volta igual no Salvar (antes ia vazio e apagava a conta)", async () => {
    const COMPLETA = { ...ITAU, agencia: "1500", conta: "12345-6", modalidade: "PJ", saldoInicial: 100, saldoInicialEm: "2026-11-01" };
    await montar([COMPLETA]);
    await clicar($("[data-tabela-contas] [data-editar-conta=\"itau\"]"));
    const passo2 = $("[data-passo=\"2\"]")!;
    if (!passo2.hasAttribute("data-passo-aberto")) await clicar($("[data-editar-passo=\"2\"]", passo2));
    expect($<HTMLInputElement>("[data-editor-conta-financeira] [data-campo=\"conta\"]")!.value).toBe("12345-6");
    expect(ler("components/cadastros/editores/editor-conta-financeira.tsx")).toMatch(/^\s+setConta\(texto\(item\?\.conta\)\);$/m);
  });
});

describe("O motivo de não excluir", () => {
  it("conta as importações de extrato como arquivos importados", () => {
    const s = ler("lib/financeiro/contas-bancarias-server.ts");
    expect(s).toMatch(/"arquivo de extrato foi importado" : "arquivos de extrato foram importados"/);
    expect(s).not.toMatch(/extratos do banco foram importados/);
  });
});
