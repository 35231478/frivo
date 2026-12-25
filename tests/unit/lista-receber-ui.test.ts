// @vitest-environment happy-dom
/**
 * Contas a receber, PR 6 (proposta, Parte 2 e linha/gaveta da Parte 3), num DOM de verdade:
 *  - topo: título sem ícone; Nova receita e Exportar (Relatórios ▾ e Imprimir vieram no PR 8, Importar ▾ no PR 9); no celular, num menu;
 *  - faixa: 5 partes em "(R$)", sem ícones, cor por token, ⓘ só no Total; clicar filtra e marca;
 *  - seleção em cima da tabela: "N registros selecionados", Renegociar e "Ações em lote ▾";
 *  - colunas do Conta Azul, ordenáveis (clicar de novo inverte); as do Frivo desligadas no "Colunas";
 *    a preferência da lista antiga vem para a nova uma vez;
 *  - Conta na barra (o cadastro, "(inativa)") e Mais filtros na ordem, com origem, data do lançamento e previsão;
 *  - menu ⋮ na ordem do Conta Azul (itens numa linha, à esquerda) e "Ver detalhes do lançamento" na parcela;
 *  - clicar na conta abre "Detalhes da receita" (o painel do PR A) com Editar (previsão) e Informar recebimento (só quando a linha deixa).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(nav.qs),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/financeiro/conta-receber-acoes"),
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); nav.replace.mockClear(); nav.qs = ""; avisos.toast.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ }
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [] },
    "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Luzia" }] },
    "GET /api/preferencias/": { status: 200, corpo: { valor: null } },
    "PUT /api/preferencias/": { status: 200, corpo: { ok: true } },
    "PUT /api/contas-receber/": { status: 200, corpo: { ok: true } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 404, corpo: { erro: "não mapeado" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z")); // "hoje" = 15/11/2026
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); // o painel do detalhe põe ?conta= no endereço
  vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", children: el } as any)); });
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
async function escolher(el: Element | null, v: string) {
  expect(el).toBeInstanceOf(HTMLSelectElement);
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? nav.push.mock.calls.at(-1)?.[0] ?? "");

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", clienteCnpj: null, clienteLogo: null,
  whatsapp: "11999990000", email: "fin@hosp.com", notificacaoEnviadaEm: null, interAtivo: true,
  boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: null, contaBancariaId: null, notas: [], valorRecebido: 0,
  previsaoRecebimento: "2026-11-25T00:00:00.000Z", dataCompetencia: "2026-11-01T00:00:00.000Z",
};
const contas = [
  base,
  { ...base, id: "cr2", numero: "CR-2026-0043", descricao: "Instalação", valor: 500, status: "RECEBIDO", valorRecebido: 500, dataRecebimento: "2026-11-10T00:00:00.000Z", formaPagamento: "BOLETO", previsaoRecebimento: null },
];
const resumo = {
  VENCIDO: { v: 400, q: 1 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1234.56, q: 1 }, RECEBIDO: { v: 500, q: 1 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 2134.56, q: 3 },
};
const FILTROS = {
  q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "",
  contas: "", origem: "", lancDe: "", lancAte: "", prevDe: "", prevAte: "", ordem: "", dir: "",
};
const props = (o: Record<string, unknown> = {}) => ({
  contas, clientes: [{ id: "c1", nome: "Hospital Santa Luzia" }], categorias: [], interAtivo: true, resumo,
  contasBancarias: [{ id: "cb1", nome: "Inter PJ", ativo: true }, { id: "cb2", nome: "Caixa", ativo: false }], contasEscolhidas: null,
  periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
  total: 2, totalFiltrado: 1734.56, pagina: 1, porPagina: 25,
  ...o, filtros: { ...FILTROS, ...(o.filtros as object | undefined) },
});
async function tela(o: Record<string, unknown> = {}, permissoes?: Permissoes) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  await montar(createElement(ContasReceberView, props(o) as any), permissoes);
}

describe("ícones ao lado de Ações (diferença 7)", () => {
  it("a conta com boleto emitido e cobrança enviada mostra os dois; o anexo vem antes", async () => {
    await tela({ contas: [{ ...base, boletoStatus: "EMITIDO", notificacaoEnviadaEm: "2026-11-12T12:00:00.000Z", anexos: [{ href: "/a.pdf", nome: "a.pdf" }] }] });
    const icones = $("[data-linha-conta=cr1] [data-icones-linha]")!;
    expect(icones.children).toHaveLength(4); // anexo, cobrança enviada, boleto e Ações
    expect(icones.firstElementChild?.hasAttribute("data-clipe-anexo")).toBe(true);
    expect(icones.querySelector("[data-cobranca-enviada]")?.getAttribute("title")).toContain("Cobrança enviada em 12/11/2026");
  });
});

describe("topo e faixa", () => {
  it("título sem ícone; Nova receita, Relatórios, Importar, Exportar e Imprimir; no celular, num menu", async () => {
    await tela();
    const h1 = $("h1")!;
    expect(txt(h1)).toBe("Contas a receber");
    expect(h1.parentElement!.querySelector(":scope > svg")).toBeNull();
    expect(h1.querySelector("svg")).toBeNull();
    expect($("[data-botoes-topo] [data-exportar]")).not.toBeNull();
    expect($("[data-botoes-topo]")!.className).toContain("hidden md:flex");
    // PR 8: Relatórios ▾ e Imprimir entraram (tests/unit/relatorios-receber-ui); PR 9: o Importar ▾ (importar-receitas-ui)
    expect($("[data-botoes-topo] [data-relatorios]")).not.toBeNull();
    expect($("[data-botoes-topo] [data-imprimir]")).not.toBeNull();
    expect($("[data-botoes-topo] [data-importar]")).not.toBeNull();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([
      ["faturar-mes", "Faturar o mês"], ["inadimplentes", "Inadimplentes"], ["relacao", "Relação de contas a receber/pagar"], ["relatorios-financeiros", "Relatórios financeiros"], ["importar-ia", "Importar com ajuda da IA"], ["importar-planilha", "Importar por planilha"], ["exportar", "Exportar"], ["imprimir", "Imprimir"], ["sincronizar-boletos", "Sincronizar boletos"],
    ]);
  });

  it("faixa: 5 quadros em (R$), sem ícones, valor na cor do significado, quantidade no ⓘ, Total marcado sem filtro; clicar filtra e a escolhida fica marcada", async () => {
    await tela();
    const faixa = $("[data-faixa-resumo]")!;
    expect(faixa.className).toContain("overflow-x-auto"); // no celular, rola para o lado
    expect($$("[data-card]").map((c) => txt(c.querySelector("[data-card-rotulo]")).split(/\d/)[0].trim())).toEqual([
      "Vencidos (R$)", "Vencem hoje (R$)", "A vencer (R$)", "Recebidos (R$)", "Total do período (R$)",
    ]);
    expect($$("[data-card] svg")).toHaveLength(0);
    const cor = (k: string) => $(`[data-card=${k}] [data-card-valor]`)!.className;
    expect(cor("VENCIDO")).toContain("text-atrasado-texto");
    expect(cor("VENCE_HOJE")).toContain("text-atencao-texto");
    expect(cor("A_VENCER")).toContain("text-acento");
    expect(cor("RECEBIDO")).toContain("text-ok-texto");
    expect(cor("TOTAL")).toContain("text-acento");
    // Sem filtro, o Total já vem marcado: é o que a lista mostra
    expect($("[data-card=TOTAL]")!.getAttribute("aria-pressed")).toBe("true");
    expect(txt($("[data-card=A_VENCER] [data-card-valor]"))).toBe("1.234,56");
    // A quantidade saiu da faixa: fica no ⓘ de cada quadro
    expect($("[data-card=A_VENCER]")!.getAttribute("data-quantidade")).toBe("1"); expect($("[data-faixa-resumo] [data-card-qtd]")).toBeNull();
    expect($$("[data-faixa-resumo] [data-dica]")).toHaveLength(5);
    expect($("[data-card-caixa=TOTAL] [data-dica]")).not.toBeNull();
    await clicar($("[data-card=VENCIDO]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?card=VENCIDO");
    await tela({ filtros: { card: "VENCIDO" } });
    expect($("[data-card=VENCIDO]")!.getAttribute("aria-pressed")).toBe("true");
    expect($("[data-card=TOTAL]")!.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("seleção, colunas e ordem", () => {
  it("a seleção fica em cima da tabela, na faixa do 'Colunas': contagem, Renegociar (link) e 'Ações em lote ▾'; sem barra flutuante", async () => {
    await tela();
    const barra = $("[data-tabela-receber] [data-barra-selecao]")!;
    expect(barra).not.toBeNull();
    expect(txt(barra.querySelector("[data-barra-contagem]"))).toBe("0 registros selecionados");
    expect(barra.querySelector("[data-abrir-renegociar]")!.tagName).toBe("BUTTON");
    expect(txt(barra.querySelector("[data-acoes-lote]"))).toBe("Ações em lote");
    expect($("[data-motivo-escolha]")).toBeNull(); // nada de aviso permanente
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr1]"));
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr2]"));
    expect(txt(barra.querySelector("[data-barra-contagem]"))).toBe("2 registros selecionados");
    expect($("[data-espaco-barra]")).toBeNull();
    expect($(".fixed [data-barra-contagem]")).toBeNull();
    await clicar(barra.querySelector("[data-acoes-lote]"));
    // As ações do Conta Azul, na ordem dele, com o Renegociar em 2º (o link da faixa continua)
    expect($$("[data-menu-lote] [data-acao-lote]").map((b) => b.getAttribute("data-acao-lote"))).toEqual(["cobranca", "renegociar", "baixar", "emAberto", "vencimento", "valor", "conta", "editar", "cancelar", "excluir", "boletos"]);
  });

  it("colunas do Conta Azul, todas ordenáveis; as do Frivo no 'Colunas' (desligadas); a Previsão ligada mostra a data", async () => {
    await tela();
    expect($$("[data-tabela-receber] th").map(txt)).toEqual([
      "Selecionar a página", "Vencimento", "Recebimento", "Parcela", "Resumo do lançamento", "Total (R$)", "A receber (R$)", "Situação", "Forma de recebimento", "Ações",
    ]);
    expect($$("[data-tabela-receber] [data-ordenar]").map((b) => b.getAttribute("data-ordenar"))).toEqual([
      "vencimento", "recebimento", "parcela", "resumo", "total", "aReceber", "situacao", "forma",
    ]);
    // A linha: resumo em cima, cliente embaixo; dinheiro na cor do texto
    const linha = $("[data-linha-conta=cr2]")!;
    expect(txt(linha.querySelector("[data-recebimento]"))).toBe("10/11/2026");
    expect(txt(linha.querySelector("[data-resumo-lancamento] [data-abrir-detalhes]"))).toBe("Instalação");
    expect(txt(linha.querySelector("[data-cliente-conta]"))).toBe("Hospital Santa Luzia");
    expect(linha.querySelector("[data-valor]")!.className).toContain("text-ink");
    expect(txt(linha.querySelector("[data-forma]"))).toBe("Boleto");
    expect($("[data-cartao-conta=cr1] [data-valor-cartao]")!.className).toContain("text-ink");
    await clicar($("[data-tabela-receber] [data-colunas-menu]"));
    const opcoes = $$("[data-coluna-opcao]").map((o) => o.getAttribute("data-coluna-opcao"));
    for (const id of ["numero", "categoria", "centro", "competencia", "previsao"]) expect(opcoes).toContain(id);
    await clicar($('[data-coluna-opcao="previsao"]'));
    expect(txt($("[data-linha-conta=cr1] [data-previsao]"))).toBe("25/11/2026");
    expect(txt($("[data-linha-conta=cr2] [data-previsao]"))).toBe("—");
  });

  it("ordem: clicar ordena (na URL), clicar de novo inverte; o padrão (vencimento, do mais antigo) não vai na URL", async () => {
    await tela();
    expect($('[data-tabela-receber] th[aria-sort]')!.textContent).toContain("Vencimento");
    await clicar($('[data-tabela-receber] [data-ordenar="total"]'));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?ordem=total");
    await tela({ filtros: { ordem: "total" } });
    expect($('[data-tabela-receber] th[aria-sort="ascending"]')!.textContent).toContain("Total");
    await clicar($('[data-tabela-receber] [data-ordenar="total"]'));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?ordem=total&dir=desc");
    await tela();
    await clicar($('[data-tabela-receber] [data-ordenar="vencimento"]'));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?ordem=vencimento&dir=desc");
    nav.qs = "ordem=vencimento&dir=desc";
    await tela({ filtros: { ordem: "vencimento", dir: "desc" } });
    await clicar($('[data-tabela-receber] [data-ordenar="vencimento"]'));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber");
  });

  it("a preferência da lista antiga vem uma vez para a nova: a coluna escondida segue escondida, Valor vira Total", async () => {
    respostas["GET /api/preferencias/tabela:contas-receber-lista"] = { status: 200, corpo: { valor: null } };
    respostas["GET /api/preferencias/tabela:contas-receber"] = { status: 200, corpo: { valor: { larguras: { valor: 150 }, ocultas: ["situacao"] } } };
    await tela();
    expect($$("[data-tabela-receber] th").map(txt)).not.toContain("Situação");
    expect($$("[data-tabela-receber] th").map(txt)).toContain("Categoria"); // ela tinha a Categoria ligada
    const gravou = chamadas.filter((c) => c.metodo === "PUT" && c.url === "/api/preferencias/tabela:contas-receber-lista");
    expect(gravou).toHaveLength(1);
    expect(gravou[0].corpo.larguras).toEqual({ total: 150 });
    expect(gravou[0].corpo.ocultas.sort()).toEqual(["centro", "competencia", "numero", "previsao", "situacao"]);
  });
});

describe("barra e Mais filtros", () => {
  it("Conta: o seletor do cadastro na barra, com '(Em branco)' e a inativa marcada; Aplicar põe as escolhidas em ?contas", async () => {
    await tela();
    expect($("[data-seletor-contas]")).not.toBeNull();
    await clicar($("[data-contas-rotulo]"));
    expect($$("[data-conta-opcao]").map(txt)).toEqual(["Selecionar todas", "(Em branco)", "Inter PJ", "Caixa (inativa)"]);
    await clicar($('[data-conta-opcao="todas"] input'));
    await clicar($('[data-conta-opcao="cb1"] input'));
    await clicar($("[data-contas-aplicar]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?contas=cb1");
  });

  it("Mais filtros na ordem do Conta Azul, depois os do Frivo; sem 'Banco'; origem, data do lançamento e previsão vão para a URL", async () => {
    await tela();
    await clicar($("[data-mais-filtros]"));
    expect($$("[data-filtro-opcao]").map((o) => o.getAttribute("data-filtro-opcao"))).toEqual([
      "clienteId", "categoria", "centro", "lancamento", "forma", "origem", "previsao", "recebimento", "recorrencia", "status", "valor", "cadastro", "aviso", "boleto", "cancelados",
    ]);
    // Os nomes dos 12 do Conta Azul (prints de 11/12), na ordem dele
    expect($$("[data-filtro-opcao]").slice(0, 12).map((o) => txt(o))).toEqual([
      "Cliente", "Categoria", "Centro de custo", "Data do lançamento", "Forma de recebimento", "Origem do lançamento", "Previsão de recebimento",
      "Recebimento", "Recorrência", "Situação", "Valor da parcela", "Data de cadastro",
    ]);
    expect($$("[data-filtro-opcao]").map(txt)).not.toContain("Banco");
    await clicar($("[data-filtro-opcao=origem]"));
    const origem = $<HTMLSelectElement>('select[data-filtro="origem"]')!;
    expect([...origem.options].map((o) => o.textContent)).toEqual(["Todas", "Lançamento manual", "Contrato", "Fatura", "OS ou orçamento", "Renegociação", "Repetição", "Obra"]);
    await escolher(origem, "CONTRATO");
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?origem=CONTRATO");
    nav.qs = "prevDe=2026-11-25"; // o filtro ativo vem da URL como etiqueta; clicar nela abre o campo
    await tela({ filtros: { origem: "", prevDe: "2026-11-25" } });
    expect(txt($("[data-etiqueta-filtro=previsao]"))).toBe("Previsão de recebimento: a partir de 25/11/2026");
    await clicar($("[data-etiqueta-filtro=previsao] button"));
    expect($<HTMLInputElement>('[data-filtro-datas="prevDe"] input[aria-label="Previsão de recebimento: de"]')!.value).toBe("25/11/2026");
    await digitar($('[data-filtro-datas="prevDe"] input[aria-label="Previsão de recebimento: até"]'), "30/11/2026");
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?prevDe=2026-11-25&prevAte=2026-11-30");
    nav.qs = "lancDe=2026-11-01";
    await tela({ filtros: { lancDe: "2026-11-01" } });
    expect(txt($("[data-etiqueta-filtro=lancamento]"))).toBe("Data do lançamento: a partir de 01/11/2026");
  });
});

describe("menu ⋮ e detalhes", () => {
  const PARCELA = { ...base, id: "p2", numero: "CR-2026-0050", lancamentoId: "L1", lancamentoNumero: "CR-2026-0049", parcelaNumero: 2, parcelaTotal: 3, boletoStatus: "EMITIDO", boletoLinhaDigitavel: "0779" };
  async function menu(conta: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    await montar(createElement(ContaReceberAcoes, { conta: conta as any, onDetalhes: vi.fn(), ...extra }));
    await clicar($("[data-acao=menu]"));
  }

  it("na ordem do Conta Azul, com os nomes da parcela; Parcelar, Conferir, recibo e NF-e só no detalhe; itens numa linha, à esquerda", async () => {
    const onAbrirConta = vi.fn();
    await menu(PARCELA, { onAbrirConta });
    const itens = $$("[data-menu-acoes] [data-item]");
    expect(itens.map(txt)).toEqual([
      "Acessar cobrança", "Download do boleto", "Enviar cobrança", "Cancelar cobrança",
      "Informar recebimento", "Editar parcela", "Marcar como perda", "Ver detalhes da parcela", "Ver detalhes do lançamento",
      "Clonar lançamento", "Excluir lançamento parcelado", "Renegociar",
    ]);
    for (const i of itens) { expect(i.className).toContain("whitespace-nowrap"); expect(i.className).toContain("text-left"); }
    await clicar($('[data-menu-acoes] [data-item="detalhes-lancamento"]'));
    expect(onAbrirConta).toHaveBeenCalledWith("L1");
  });

  it("conta avulsa: 'Editar', 'Ver detalhes' e 'Excluir'; sem 'Ver detalhes do lançamento'", async () => {
    await menu({ ...base });
    const ids = $$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"));
    expect(ids).not.toContain("detalhes-lancamento");
    expect(txt($('[data-menu-acoes] [data-item="editar"]'))).toBe("Editar lançamento");
    expect(txt($('[data-menu-acoes] [data-item="detalhes"]'))).toBe("Ver detalhes do lançamento");
    expect(txt($('[data-menu-acoes] [data-item="excluir"]'))).toBe("Excluir lançamento");
  });

  const DETALHE = {
    id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, status: "A_RECEBER",
    dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-11-01T12:00:00.000Z", previsaoRecebimento: "2026-11-25T00:00:00.000Z",
    formaPagamento: "PIX", banco: null, observacao: null, canceladaEm: null, motivoCancelamento: null,
    categoria: null, categoriaFinanceira: null, centroCusto: null, contaBancaria: null,
    cliente: { id: "c1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" }, origem: "MANUAL",
    medicao: null, orcamento: null, contrato: null, ordens: [], itens: [], boleto: null, notas: [], eventos: [],
  };

  it("clicar na conta abre 'Detalhes da receita' com a previsão, Voltar, Editar e Informar recebimento; Editar grava a previsão", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: DETALHE };
    await tela();
    await clicar($("[data-linha-conta=cr1] [data-abrir-detalhes]"));
    const gaveta = $("[data-detalhes-conta=cr1]")!.closest('[role="dialog"]') ?? document.body;
    // PR A: o painel "Detalhe do lançamento" (components/financeiro/detalhe) no lugar da gaveta
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da receita");
    expect(txt(gaveta)).toContain("Previsão de recebimento25/11/2026");
    expect($("[data-detalhes-voltar]")).not.toBeNull();
    expect(txt($("[data-acoes-detalhes] [data-detalhes-editar]"))).toBe("Editar");
    expect(txt($("[data-acoes-detalhes] [data-detalhes-receber]"))).toBe("Informar recebimento");
    await clicar($("[data-detalhes-editar]"));
    const prev = $<HTMLInputElement>("[data-editar-previsao] input")!;
    expect(prev.value).toBe("25/11/2026");
    await digitar(prev, "28/11/2026");
    await clicar($("[data-salvar-conta]"));
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contas-receber/cr1")!;
    expect(put.corpo.previsaoRecebimento).toBe("2026-11-28");
    expect(put.corpo).not.toHaveProperty("status");
    // O Editar sem mexer na previsão não manda o campo
    chamadas.length = 0;
    await clicar($("[data-detalhes-editar]"));
    await clicar($("[data-salvar-conta]"));
    const put2 = chamadas.find((c) => c.metodo === "PUT");
    expect(put2?.corpo ?? {}).not.toHaveProperty("previsaoRecebimento");
  });

  it("conta recebida: a gaveta tem Editar e não tem Informar recebimento (a linha também não deixaria)", async () => {
    respostas["GET /api/contas-receber/cr2"] = { status: 200, corpo: { ...DETALHE, id: "cr2", numero: "CR-2026-0043", status: "RECEBIDO", dataRecebimento: "2026-11-10T00:00:00.000Z", previsaoRecebimento: null } };
    await tela();
    await clicar($("[data-linha-conta=cr2] [data-abrir-detalhes]"));
    expect($("[data-detalhes-editar]")).not.toBeNull();
    expect($("[data-detalhes-receber]")).toBeNull();
    expect(txt($("[data-detalhes-conta=cr2]")!.closest('[role="dialog"]') ?? document.body)).toContain("Previsão de recebimento—");
  });
});

describe("Faturar o mês (PR2): a aba Faturas", () => {
  it("'Faturas' filtra as contas que vêm de uma fatura (fatura=1); 'Todas as contas' tira o filtro", async () => {
    await tela();
    expect($("[data-abas-receber] [data-aba=todas]")!.getAttribute("aria-current")).toBe("page");
    await clicar($("[data-abas-receber] [data-aba=faturas]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber?fatura=1");
    nav.qs = "fatura=1";
    await tela({ filtros: { fatura: "1" } });
    expect($("[data-abas-receber] [data-aba=faturas]")!.getAttribute("aria-current")).toBe("page");
    await clicar($("[data-abas-receber] [data-aba=todas]"));
    expect(ultimaUrl()).toBe("/financeiro/contas-receber");
  });
});
