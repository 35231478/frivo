// @vitest-environment happy-dom
/**
 * Contas a receber, PR 9 — Importar ▾ num DOM de verdade:
 *  - topo: Importar ▾ abre com "Com ajuda da IA" (com o módulo Frivo IA) e "Por planilha manualmente";
 *  - sem a permissão de lançar conta a receber, o Importar some (do topo e do "Mais opções");
 *  - no celular, "Importar por planilha" fica no "Mais opções";
 *  - a tela (página real): sem a permissão vai para /sem-permissao; com ela, o assistente de receitas mostra o modelo,
 *    a prévia (nada grava antes de confirmar) e o resultado, com o caminho de volta para a lista.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), redirect: vi.fn((u: string) => { throw new Error(`REDIRECT ${u}`); }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(), redirect: nav.redirect,
}));
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => sessao.atual) }));

let root: Root;
let caixa: HTMLDivElement;

beforeAll(async () => {
  for (const m of [
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/app/(dashboard)/financeiro/contas-receber/importar/page"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  try { localStorage.clear(); } catch { /* sem storage */ }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", children: el } as any)); });
  await esperar();
}

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Fictício São Lucas", clienteCnpj: null, clienteLogo: null,
  whatsapp: null, email: null, notificacaoEnviadaEm: null,
  boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: null, contaBancariaId: null, notas: [], valorRecebido: 0,
};
const FILTROS = {
  q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "",
  contas: "", origem: "", lancDe: "", lancAte: "", prevDe: "", prevAte: "", ordem: "", dir: "",
};
async function lista(permissoes: Permissoes = permissoesTotais()) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  const props = {
    contas: [base], clientes: [{ id: "c1", nome: "Hospital Fictício São Lucas" }], categorias: [], centros: [], interAtivo: false,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1234.56, q: 1 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 1234.56, q: 1 } },
    contasBancarias: [{ id: "cb1", nome: "Banco Fictício", ativo: true }], contasEscolhidas: null,
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 1, totalFiltrado: 1234.56, pagina: 1, porPagina: 25, filtros: FILTROS,
  };
  await montar(createElement(ContasReceberView, props as any), permissoes);
}
const SO_VER = montarPermissoes({ financeiro: ["visualizar"] });

describe("lista: Importar ▾", () => {
  it("abre com 'Com ajuda da IA' e 'Por planilha manualmente', como no Conta Azul (prova de 22/12, linha 61)", async () => {
    await lista();
    const botao = $("[data-botoes-topo] [data-importar]");
    expect(txt(botao)).toBe("Importar");
    await clicar(botao);
    const itens = $$("[data-menu-acoes] [data-item]");
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([["importar-ia", "Com ajuda da IA"], ["importar-planilha", "Por planilha manualmente"]]);
    expect(itens[0].getAttribute("href")).toBe("/financeiro/contas-receber/importar?modo=ia");
    expect(itens[1].tagName).toBe("A");
    expect(itens[1].getAttribute("href")).toBe("/financeiro/contas-receber/importar");
  });

  it("sem a permissão de lançar conta a receber, o Importar some (topo e 'Mais opções')", async () => {
    await lista(SO_VER);
    expect($("[data-botoes-topo]")).not.toBeNull();
    expect($("[data-importar]")).toBeNull();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).not.toContain("importar-planilha");
  });

  it("celular: 'Importar por planilha' no 'Mais opções', com o mesmo destino", async () => {
    await lista();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    const item = $("[data-menu-acoes] [data-item=importar-planilha]");
    expect(txt(item)).toBe("Importar por planilha");
    expect(item!.getAttribute("href")).toBe("/financeiro/contas-receber/importar");
  });
});

/* ═════════════ A tela de importação ═════════════ */
const logar = (permissoes: Permissoes) => { sessao.atual = { user: { id: "u1", empresaId: "e1", role: "OPERADOR", permissoes } }; };
/** `de`: a tela que abriu a importação (o Importar ▾ do Extrato e da Competência) */
const params = (de?: string) => ({ searchParams: Promise.resolve(de ? { de } : {}) });
async function pagina(permissoes: Permissoes = permissoesTotais(), de?: string) {
  logar(permissoes);
  const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/importar/page");
  await montar(await Pagina(params(de)), permissoes);
}
function rede(respostas: { status: number; json: unknown }[]) {
  const enviados: { url: string; body: FormData }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    enviados.push({ url, body: init?.body as FormData });
    const r = respostas.shift()!;
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  return enviados;
}
async function escolherArquivo() {
  const input = $("[data-campo='arquivo']") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "receitas.csv")], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const ERRO_DUP = "Já lançada: CR-2026-0042 (mesmo cliente, código de referência e vencimento). A planilha só lança receitas novas: para mudar essa, use Editar na lista.";
const PREVIA = {
  podeAtualizar: true,
  analise: {
    linhas: [
      { linha: 2, status: "criar", rotulo: "Manutenção preventiva — Clínica Alfa (fictícia) · R$ 1.250,00 · vence 10/01/2027", erros: [], valores: {} },
      { linha: 3, status: "erro", rotulo: "Instalação — Mercado Beta (fictício)", erros: [ERRO_DUP], valores: {} },
    ],
    resumo: { total: 2, criar: 1, atualizar: 0, erros: 1, avisos: 0 }, colunasIgnoradas: [], colunas: { cabecalho: [], ligadas: {}, faltando: [] },
  },
};

const PREVIA_OK = { ...PREVIA, analise: { ...PREVIA.analise, linhas: [PREVIA.analise.linhas[0]], resumo: { total: 1, criar: 1, atualizar: 0, erros: 0, avisos: 0 } } };

describe("tela: Importar receitas", () => {
  it("sem a permissão de lançar conta a receber, a página manda para /sem-permissao", async () => {
    logar(SO_VER);
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/importar/page");
    await expect(Pagina(params())).rejects.toThrow("REDIRECT /sem-permissao");
  });

  it("modelo, prévia (nada grava antes de confirmar) e resultado, com o caminho de volta para a lista", async () => {
    const enviados = rede([
      { status: 200, json: PREVIA },
      { status: 200, json: {} },
      { status: 200, json: PREVIA_OK },
      { status: 200, json: { ok: true, criados: 1, atualizados: 0, comErro: 0, erros: [], observacoes: ["1 receita entrou recebida, com o recebimento na data da planilha (sem e-mail de confirmação ao cliente)."], avisos: [] } },
    ]);
    await pagina();
    expect(txt($("h1"))).toBe("Importar receitas");
    // 1. Modelo: os dois formatos, as obrigatórias e o "só lança"; sem "baixar cadastrados" (não é edição em massa)
    expect($("[data-importacao=receitas]")).not.toBeNull();
    expect($("[data-acao='baixar-modelo-xlsx']")!.getAttribute("href")).toBe("/api/importacao/receitas/modelo?formato=xlsx");
    expect($("[data-acao='baixar-modelo-csv']")!.getAttribute("href")).toBe("/api/importacao/receitas/modelo?formato=csv");
    expect(txt($("[data-importacao=receitas]"))).toMatch(/Obrigatórias: cnpj_cpf, descricao, valor, vencimento, categoria/);
    expect(txt($("[data-so-cadastra]"))).toMatch(/A planilha só lança receitas novas/);
    expect($("[data-acao='baixar-cadastrados']")).toBeNull();
    expect($("[data-dica-exportar]")).toBeNull();

    // 2. Prévia: só analisa
    await escolherArquivo();
    expect(enviados.map((e) => [e.url, e.body.get("etapa")])).toEqual([["/api/importacao/receitas", "previa"]]);
    expect($$("[data-linha-status]").map((l) => l.getAttribute("data-linha-status"))).toEqual(["criar", "erro"]);
    expect(txt($("[data-linha-status=erro]"))).toContain(ERRO_DUP);
    expect(txt($("[data-aviso-previa]"))).toMatch(/sem rateio, parcelamento ou repetição/);
    // Só lança: sem o contador "serão atualizados" (seria sempre 0)
    expect($$("[data-contador]").map((c) => c.getAttribute("data-contador"))).toEqual(["criar", "erro"]);
    // O contador concorda com a planilha (receita é feminino) e com o número
    expect(txt($("[data-contador=criar]"))).toMatch(/^1\s*será criada$/);
    expect(document.body.textContent).not.toMatch(/atualizaç/);

    // Tudo ou nada: com uma linha em erro, a confirmação fica fechada e a planilha com os erros traz TODAS as linhas
    const confirmar = $("[data-acao='confirmar-importacao']") as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    expect(txt($("[data-bloqueada]"))).toBe("Nenhuma linha entra enquanto houver erro. Corrija a linha marcada e envie a planilha de novo.");
    await clicar($("[data-acao='baixar-erros']"));
    expect(JSON.parse(String(enviados[1].body)).erros.map((e: any) => e.linha)).toEqual([2, 3]);
    await escolherArquivo();

    // 3. Confirmação → resultado
    await clicar($("[data-acao='confirmar-importacao']"));
    expect(enviados.filter((e) => e.body instanceof FormData).map((e) => e.body.get("etapa"))).toEqual(["previa", "previa", "confirmar"]);
    expect(txt($("[data-resumo-final]"))).toBe("1 criada.");
    expect(txt($("[data-observacoes]"))).toMatch(/entrou recebida/);
    expect($("[data-resultado] [data-acao='ver-contas-receber']")!.getAttribute("href")).toBe("/financeiro/contas-receber");
  });

  it("aberta pelo Importar ▾ do Extrato ou da Competência: o voltar e o botão do fim levam de volta para lá", async () => {
    for (const [de, href, rotulo] of [["extrato", "/financeiro/extrato", "Ver extrato"], ["competencia", "/financeiro/competencia", "Ver competência"]]) {
      rede([{ status: 200, json: PREVIA_OK }, { status: 200, json: { ok: true, criados: 1, atualizados: 0, comErro: 0, erros: [], observacoes: [], avisos: [] } }]);
      await pagina(permissoesTotais(), de);
      expect($("[data-voltar]")!.getAttribute("href")).toBe(href);
      await escolherArquivo();
      await clicar($("[data-acao='confirmar-importacao']"));
      const botao = $(`[data-resultado] [data-acao='ver-${de}']`);
      expect(botao!.getAttribute("href")).toBe(href);
      expect(txt(botao)).toBe(rotulo);
    }
  });

  it("origem desconhecida volta para o Contas a receber", async () => {
    await pagina(permissoesTotais(), "qualquer-coisa");
    expect($("[data-voltar]")!.getAttribute("href")).toBe("/financeiro/contas-receber");
  });
});
