// @vitest-environment happy-dom
/**
 * Detalhe do lançamento (docs/financeiro/detalhe-do-lancamento.md, PR A — receber), num DOM de verdade:
 *  - clicar na linha (não na caixa nem no ⋮) abre o painel por cima da lista e EMPILHA `?conta=` no endereço
 *    (pushState, sem ir ao servidor);
 *  - Voltar, X, Esc e o voltar do navegador fecham; a lista fica como estava (endereço igual, seleção, rolagem);
 *  - link direto (?conta= vindo do servidor): fechar tira o parâmetro no lugar, sem voltar para outra página;
 *  - os blocos e rótulos do Conta Azul na conta sem parcelas e na parcela;
 *  - "Ações ▾" de cada linha na ordem do Conta Azul, por situação, com o motivo no item apagado;
 *  - a ação principal do rodapé por situação; "Outras ações ▾" da parcela;
 *  - o lápis manda só o campo; "Inserir observação" manda só a observação;
 *  - a dica do "Resumo do lançamento" (mouse parado e teclado): documento, categoria e cliente;
 *  - o filtro lembrado não guarda o `conta`;
 *  - a aba Cobrança da OS (contas vinculadas): "Abrir" abre o mesmo painel ali mesmo.
 * Os dados são inventados (nada de cliente real).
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
    () => import("@/components/financeiro/contas-receber-vinculadas"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); nav.replace.mockClear(); nav.qs = ""; avisos.toast.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ }
  window.history.replaceState(null, "", "/financeiro/contas-receber");
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Banco Exemplo", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [{ id: "cc1", nome: "Manutenção", ativo: true }, { id: "cc2", nome: "Obras", ativo: true }] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: CATEGORIAS },
    "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Clínica Exemplo" }] },
    "GET /api/preferencias/": { status: 200, corpo: { valor: null } },
    "PUT /api/preferencias/": { status: 200, corpo: { ok: true } },
    "PUT /api/contas-receber/": { status: 200, corpo: { ok: true } },
    "GET /api/contas-receber/cr1/anexos": { status: 200, corpo: [] },
    "GET /api/contas-receber/cr1": { status: 200, corpo: DETALHE },
    "GET /api/contas-receber/cr2": { status: 200, corpo: RECEBIDA },
    "GET /api/contas-receber/p2": { status: 200, corpo: PARCELA },
    "GET /api/contas-receber/l1": { status: 200, corpo: LANCAMENTO },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && (url === u || url.startsWith(u.endsWith("/") ? u : `${u}?`)); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 404, corpo: { erro: "não mapeado" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
});
afterEach(() => {
  act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers();
  document.body.innerHTML = ""; window.history.replaceState(null, "", "/");
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1", children: el } as any)); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string, proto: typeof HTMLInputElement | typeof HTMLTextAreaElement = HTMLInputElement) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const tecla = async (key: string) => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); }); await esperar(); };
const voltarNavegador = async () => { await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 20)); }); await esperar(); };
const itensDoMenu = () => $$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i), i.hasAttribute("data-desabilitado")]);
// Os rótulos dos campos do bloco e o do valor grande (sem o quadro de valores, que tem os seus)
const rotulos = (sel: string) => [
  ...$$(`${sel} dt`).filter((d) => !d.closest("[data-quadro-valores]")).map((d) => txt(d)),
  ...$$(`${sel} [data-valor-grande] > p:first-child`).map((p) => txt(p)),
];
const enviados = (metodo: string) => chamadas.filter((c) => c.metodo === metodo && c.url.startsWith("/api/contas-receber/"));

const CATEGORIAS = [
  { id: "cat1", nome: "Serviços de manutenção", cor: "#0E7490", ativo: true, tipo: "RECEITA" },
  { id: "cat2", nome: "Instalações", cor: "#B45309", ativo: true, tipo: "RECEITA" },
];
const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção preventiva", valor: 1500, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Clínica Exemplo", clienteCnpj: null, clienteLogo: null,
  whatsapp: "11999990000", email: "financeiro@exemplo.com", notificacaoEnviadaEm: null, interAtivo: true,
  boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: "cat1", categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: "cc1", contaBancariaId: "cb1", notas: [], valorRecebido: 0,
  previsaoRecebimento: null, dataCompetencia: "2026-11-01T00:00:00.000Z", medicaoId: "m1", medicaoNumero: "MED-2026-0007",
};
const contas = [
  base,
  { ...base, id: "cr2", numero: "CR-2026-0043", descricao: "Instalação de split", valor: 800, status: "RECEBIDO", valorRecebido: 800, dataRecebimento: "2026-11-10T00:00:00.000Z", formaPagamento: "BOLETO", medicaoId: null, medicaoNumero: null, categoriaId: "cat2" },
];
const FILTROS = {
  q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "",
  contas: "", origem: "", lancDe: "", lancAte: "", prevDe: "", prevAte: "", ordem: "", dir: "",
};
const RESUMO = { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1500, q: 1 }, RECEBIDO: { v: 800, q: 1 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 2300, q: 2 } };
const props = (o: Record<string, unknown> = {}) => ({
  contas, clientes: [{ id: "c1", nome: "Clínica Exemplo" }], categorias: CATEGORIAS, interAtivo: true, resumo: RESUMO,
  contasBancarias: [{ id: "cb1", nome: "Banco Exemplo", ativo: true }], contasEscolhidas: null, centros: [{ id: "cc1", nome: "Manutenção" }],
  periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
  total: 2, totalFiltrado: 2300, pagina: 2, porPagina: 25,
  ...o, filtros: { ...FILTROS, ...(o.filtros as object | undefined) },
});
async function tela(o: Record<string, unknown> = {}, permissoes?: Permissoes) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  await montar(createElement(ContasReceberView, props(o) as any), permissoes);
}

const DETALHE = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção preventiva", valor: 1500, status: "A_RECEBER",
  dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-11-01T12:00:00.000Z", previsaoRecebimento: null,
  dataCompetencia: "2026-11-01T00:00:00.000Z", codigoReferencia: "PED-881",
  formaPagamento: "PIX", banco: null, observacao: null, canceladaEm: null, motivoCancelamento: null,
  categoriaId: "cat1", categoria: null, categoriaFinanceira: { nome: "Serviços de manutenção", ativo: true },
  centroCustoId: "cc1", centroCusto: { id: "cc1", nome: "Manutenção", ativo: true }, contaBancariaId: "cb1", contaBancaria: { nome: "Banco Exemplo", ativo: true },
  cliente: { id: "c1", nome: "Clínica Exemplo", cpfCnpj: null }, clienteId: "c1", origem: "MEDICAO",
  medicao: { id: "m1", numero: "MED-2026-0007", avulsa: false, relatorios: [] }, orcamento: null, contrato: null,
  ordens: [{ id: "os1", numero: "OS-2026-0300" }], itens: [], boleto: null, notas: [{ id: "n1", numero: "55", status: "CONCLUIDO" }], eventos: [],
  valorRecebido: 0, saldo: 1500, recebimentos: [], anexos: [], rateio: [],
  contexto: { interAtivo: true, remetente: null, contaPadraoId: "cb1" },
};
const RECEBIDA = {
  ...DETALHE, id: "cr2", numero: "CR-2026-0043", descricao: "Instalação de split", valor: 800, status: "RECEBIDO", origem: "MANUAL",
  medicao: null, ordens: [], notas: [], dataRecebimento: "2026-11-10T00:00:00.000Z", formaPagamento: "BOLETO", valorRecebido: 800, saldo: 0,
  boleto: { status: "PAGO", emitidoEm: "2026-11-02T12:00:00.000Z", vencimento: "2026-11-20T00:00:00.000Z", linhaDigitavel: "0000", temPdf: true },
  recebimentos: [{ id: "rc1", valor: 790, jurosMulta: 15, desconto: 5, data: "2026-11-10T00:00:00.000Z", formaPagamento: "BOLETO", origem: "BOLETO", observacao: null, contaBancaria: "Banco Exemplo", usuario: null }],
};
const PARCELA = {
  ...DETALHE, id: "p2", numero: "CR-2026-0050/2", descricao: "Contrato de manutenção — parcela 2/3", valor: 400, origem: "MANUAL", medicao: null, ordens: [], notas: [],
  saldo: 400, parcelaNumero: 2, parcelaTotal: 3, lancamentoId: "l1", lancamento: { id: "l1", numero: "CR-2026-0050", valor: 1200 },
  parcelas: [1, 2, 3].map((k) => ({ id: `p${k}`, numero: `CR-2026-0050/${k}`, valor: 400, status: "A_RECEBER", dataVencimento: `2026-1${k - 1}-10T00:00:00.000Z`, parcelaNumero: k, parcelaTotal: 3, boletoStatus: null, valorRecebido: 0, saldo: 400 })),
};
const LANCAMENTO = {
  ...PARCELA, id: "l1", numero: "CR-2026-0050", descricao: "Contrato de manutenção", valor: 1200, status: "PARCELADO", parcelaNumero: null, parcelaTotal: null, lancamentoId: null, lancamento: null, saldo: 0,
};

const URL_LISTA = "/financeiro/contas-receber?periodo=mes&mes=2026-11&q=manut&status=A_RECEBER&pagina=2";

describe("abrir e fechar: o endereço e a lista", () => {
  async function abrirPelaLinha() {
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    const rolagem = document.createElement("div"); rolagem.id = "conteudo-scroll"; document.body.appendChild(rolagem);
    rolagem.scrollTop = 300;
    await tela({ filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-tabela-receber] [data-selecao-linha=cr2]"));
    const antes = window.history.length;
    // A caixa e o ⋮ não abrem o painel
    expect($("[data-painel-detalhe]")).toBeNull();
    await clicar($("[data-linha-conta=cr1] [data-acao=menu]"));
    expect($("[data-painel-detalhe]")).toBeNull();
    await tecla("Escape");
    // Clicar na linha (numa célula qualquer) abre
    await clicar($("[data-linha-conta=cr1] [data-valor]"));
    expect($("[data-painel-detalhe]")).not.toBeNull();
    expect(window.history.length).toBe(antes + 1);
    expect(window.location.pathname + window.location.search).toBe(`${URL_LISTA}&conta=cr1`);
    expect((window.history.state as Record<string, unknown>).frivoDetalhe).toBe(true);
    expect(nav.push).not.toHaveBeenCalled(); expect(nav.replace).not.toHaveBeenCalled(); // sem ida ao servidor
    expect($("[data-lista-receber]")!.hasAttribute("inert")).toBe(true);
    rolagem.scrollTop = 0; // o que estiver por baixo pode mexer: ao fechar, volta
    return { rolagem, antes };
  }
  async function conferirFechado(rolagem: HTMLElement) {
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe(URL_LISTA);
    expect($("[data-lista-receber]")!.hasAttribute("inert")).toBe(false);
    expect($<HTMLInputElement>("[data-tabela-receber] [data-selecao-linha=cr2]")!.checked).toBe(true);
    expect(txt($("[data-tabela-receber] [data-barra-contagem]"))).toBe("1 registro selecionado");
    expect(rolagem.scrollTop).toBe(300);
    expect(nav.push).not.toHaveBeenCalled(); expect(nav.replace).not.toHaveBeenCalled();
  }

  it.each([
    ["Voltar", () => clicar($("[data-rodape-detalhe] [data-detalhes-voltar]"))],
    ["X", () => clicar($("[data-fechar-detalhe]"))],
    ["Esc", () => tecla("Escape")],
    ["voltar do navegador", voltarNavegador],
  ])("clicar na linha empilha ?conta= (pushState); %s fecha e a lista volta igual (endereço, seleção, rolagem)", async (_nome, fechar) => {
    const { rolagem, antes } = await abrirPelaLinha();
    await fechar();
    await esperar();
    await conferirFechado(rolagem);
    // Um voltar = um nível: a entrada do painel saiu (o próximo voltar sai da lista, não reabre o painel)
    expect(window.history.length).toBeGreaterThanOrEqual(antes);
  });

  it("'Ver detalhes' do ⋮ e o cartão do celular abrem o mesmo painel", async () => {
    await tela();
    await clicar($("[data-linha-conta=cr1] [data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="detalhes"]'));
    expect(window.location.search).toBe("?conta=cr1");
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da receita");
    await clicar($("[data-fechar-detalhe]"));
    await esperar();
    await clicar($("[data-cartao-conta=cr2] button[aria-label^='Ver detalhes']"));
    expect(window.location.search).toBe("?conta=cr2");
    expect($("[data-detalhes-conta=cr2]")).not.toBeNull();
  });

  it("link direto (?conta= lido pelo servidor): abre; fechar tira o parâmetro no lugar, sem voltar no histórico", async () => {
    window.history.replaceState({ __NA: true }, "", "/financeiro/contas-receber?periodo=todos&conta=cr1");
    const antes = window.history.length;
    await tela({ filtros: { conta: "cr1" } });
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    await clicar($("[data-fechar-detalhe]"));
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(window.location.search).toBe("?periodo=todos");
    expect(window.history.length).toBe(antes);
  });

  it("trocar de conta dentro do painel (parcela → lançamento) troca o endereço no lugar: um voltar fecha", async () => {
    await tela({ contas: [{ ...base, id: "p2", numero: "CR-2026-0050/2", lancamentoId: "l1", parcelaNumero: 2, parcelaTotal: 3 }] });
    const antes = window.history.length;
    await clicar($("[data-linha-conta=p2] [data-abrir-detalhes]"));
    await clicar($("[data-abrir-lancamento]"));
    expect(window.location.search).toBe("?conta=l1");
    expect(window.history.length).toBe(antes + 1);
    expect($("[data-detalhes-conta=l1]")).not.toBeNull();
    await voltarNavegador();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("o filtro lembrado não guarda o ?conta= (é o painel, não filtro)", async () => {
    nav.qs = "periodo=mes&mes=2026-11&q=manut&conta=cr1";
    window.history.replaceState(null, "", `/financeiro/contas-receber?${nav.qs}`);
    await tela({ filtros: { q: "manut", conta: "cr1" } });
    const guardado = localStorage.getItem("frivo:filtros:e1:u1:contas-receber")!;
    expect(guardado).toBeTruthy();
    const { q } = JSON.parse(guardado) as { q: string };
    expect(new URLSearchParams(q).get("q")).toBe("manut");
    expect(new URLSearchParams(q).has("conta")).toBe(false);
  });
});

describe("blocos e rótulos (como o Conta Azul)", () => {
  it("conta sem parcelas: 'Informações de lançamento', origem ao lado do título, tabela do recebimento, quadro e blocos na ordem", async () => {
    await tela({ filtros: { conta: "cr1" } });
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da receita");
    expect(txt($("[data-documento-detalhe] [data-detalhe-numero]"))).toBe("CR-2026-0042");
    expect($$("[data-documento-detalhe] [data-vinculo]").map((a) => [a.getAttribute("href"), txt(a)])).toEqual([
      ["/financeiro/faturas/m1", "Fatura 2026-0007"], ["/ordens/os1", "OS-2026-0300"],
    ]);
    const bloco = "[data-bloco=lancamento]";
    expect(txt($(`${bloco} h3`))).toBe("Informações de lançamento");
    expect(rotulos(bloco)).toEqual([
      "Cliente", "Tipo de receita", "Data de competência", "Categoria", "Centro de custo", "Código de referência", "Vencimento", "Descrição", "Previsão de recebimento", "Valor total",
    ]);
    expect($<HTMLAnchorElement>(`${bloco} [data-link-cliente]`)!.getAttribute("href")).toBe("/clientes/c1");
    expect(txt($(`${bloco} [data-campo-tipo] dd`))).toBe("Fatura");
    expect(txt($(`${bloco} [data-campo-codigo] dd`))).toBe("PED-881");
    expect($(`${bloco} [data-campo-codigo] [data-dica]`)).not.toBeNull(); // o ? do código de referência
    expect(txt($(`${bloco} [data-valor-grande] [data-detalhe-valor]`))).toMatch(/1\.500,00/);
    // Tabela: as colunas do Conta Azul; sem recebimento, uma linha com o que está em aberto
    expect($$(`${bloco} [data-tabela-movimentos] [role=columnheader]`).map((c) => txt(c))).toEqual([
      "Vencimento", "Forma de pagamento", "Conta", "Valor R$", "Juros/Multa R$", "Desconto/Tarifas R$", "Situação", "",
    ]);
    expect($$(`${bloco} [data-linha-movimento]`).map((l) => l.getAttribute("data-linha-movimento"))).toEqual(["em-aberto"]);
    expect(txt($("[data-linha-aberta] [data-situacao-movimento]"))).toBe("A vencer");
    // Quadro: em aberto × recebido, por Parcelas/Descontos/Juros/Multas/Tarifas
    expect(txt($("[data-total-aberto]"))).toBe("Valor em aberto (R$)1.500,00");
    expect(txt($("[data-total-recebido]"))).toBe("Valor recebido (R$)0,00");
    expect($$("[data-linha-quadro]").map((l) => l.getAttribute("data-linha-quadro"))).toEqual(["parcelas", "descontos", "juros", "multas", "tarifas"]);
    await clicar($("[data-alternar-quadro]"));
    expect($("[data-linha-quadro=parcelas]")!.closest("dl")!.hidden).toBe(true);
    // Os blocos que abrem e fecham: os do Conta Azul primeiro, o Histórico no fim
    expect($$("[data-recolhivel] > div h3, [data-recolhivel] h3").map((h) => txt(h)).filter((t, i, a) => a.indexOf(t) === i)).toEqual([
      "Observações", "Anexos", "Informações de categoria e centro de custo", "Boleto e notas fiscais", "NF-e de produto", "Histórico",
    ]);
    expect($("[data-secao=observacoes] [data-inserir-observacao]")).not.toBeNull();
    expect($("[data-secao=anexos] [data-inserir-anexos]")).not.toBeNull();
    // Fechados de saída; a seta abre
    const seta = $("[data-secao=categorias] [data-alternar-secao]")!;
    expect(seta.getAttribute("aria-expanded")).toBe("false");
    await clicar(seta);
    expect(seta.getAttribute("aria-expanded")).toBe("true");
    expect(txt($("[data-detalhe-rateio] tbody"))).toContain("Serviços de manutenção");
  });

  it("parcela: 'Informações sobre a competência' (com o link do lançamento), 'Informações detalhadas do recebimento' e 'Valor da parcela'", async () => {
    await tela({ filtros: { conta: "p2" } });
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da parcela 2/3");
    const comp = "[data-bloco=competencia]";
    expect(txt($(`${comp} h3`))).toBe("Informações sobre a competência");
    expect(txt($(`${comp} [data-frase-parcela]`))).toBe("Esta é a parcela 2/3. Para mais detalhes e ações relacionadas à competência, acesse diretamente o lançamento");
    expect(rotulos(comp)).toEqual(["Cliente", "Categoria", "Centro de custo", "Data de competência", "Recorrente"]);
    expect(txt($(`${comp} [data-campo-recorrente] dd`))).toBe("Não");
    const mov = "[data-bloco=movimento]";
    expect(txt($(`${mov} h3`))).toBe("Informações detalhadas do recebimento");
    expect(rotulos(mov)).toEqual(["Parcela", "Vencimento", "Descrição", "Previsão de recebimento", "Valor da parcela"]);
    expect($(`${mov} [data-valor-grande] [data-dica]`)).not.toBeNull(); // o ? do valor da parcela
    expect($("[data-secao=parcelas]")).not.toBeNull();
    // O link abre o lançamento no mesmo painel
    await clicar($(`${comp} [data-abrir-lancamento]`));
    expect($("[data-detalhes-conta=l1]")).not.toBeNull();
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da receita");
    // O lançamento parcelado: uma linha por parcela, cada uma abre a parcela
    expect($$("[data-linha-parcela]").map((l) => l.getAttribute("data-linha-parcela"))).toEqual(["p1", "p2", "p3"]);
    expect($("[data-detalhes-editar]")).toBeNull(); // o parcelado não se edita (o servidor recusa)
  });
});

describe("Ações ▾ da linha, por situação", () => {
  it("em aberto: Gerar cobrança, Informar recebimento, Editar, Marcar como perda, Renegociar (a ordem do Conta Azul); depois as do Frivo, com o motivo no apagado", async () => {
    await tela({ filtros: { conta: "cr1" } });
    await clicar($("[data-acoes-linha=em-aberto]"));
    const itens = itensDoMenu();
    expect(itens.slice(0, 5).map(([id, t]) => [id, t])).toEqual([
      ["cobranca", "Gerar cobrança"], ["receber", "Informar recebimento"], ["editar", "Editar"], ["perda", "Marcar como perda"], ["renegociar", "Renegociar"],
    ]);
    expect(itens.map(([id]) => id)).toEqual(expect.arrayContaining(["cobrar-whatsapp", "cobrar-email", "parcelar", "cancelar", "excluir"]));
    // Conta de medição com nota: excluir apagado, com o porquê
    const excluir = $('[data-menu-acoes] [data-item="excluir"]')!;
    expect(excluir.hasAttribute("data-desabilitado")).toBe(true);
    expect(excluir.getAttribute("title")).toBeTruthy();
    await clicar($('[data-menu-acoes] [data-item="receber"]'));
    expect($("[data-painel-informar=receita]")).not.toBeNull();
    expect(new URL(window.location.href).searchParams.get("painel")).toBe("receber");
  });

  it("com boleto emitido: 'Acessar cobrança' no lugar de 'Gerar cobrança'", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, boleto: { status: "EMITIDO", emitidoEm: "2026-11-02T12:00:00.000Z", vencimento: "2026-11-20T00:00:00.000Z", linhaDigitavel: "0000", temPdf: true }, boletoLinhaDigitavel: "0000" } };
    await tela({ contas: [{ ...base, boletoStatus: "EMITIDO", boletoLinhaDigitavel: "0000" }, contas[1]], filtros: { conta: "cr1" } });
    await clicar($("[data-acoes-linha=em-aberto]"));
    expect(itensDoMenu()[0].slice(0, 2)).toEqual(["cobranca", "Acessar cobrança"]);
    expect($("[data-linha-aberta] [data-icone-boleto]")).not.toBeNull();
  });

  it("recebida: uma linha por recebimento (juros e desconto nas colunas); Acessar cobrança, Estornar recebimento, Emitir recibo", async () => {
    await tela({ filtros: { conta: "cr2" } });
    const linha = $("[data-recebimento=rc1]")!;
    expect([...linha.querySelectorAll("[role=cell]")].slice(3, 6).map((c) => txt(c.lastElementChild))).toEqual(["790,00", "15,00", "5,00"]);
    expect(txt(linha.querySelector("[data-situacao-movimento]"))).toBe("Recebido");
    expect(txt($("[data-total-recebido]"))).toBe("Valor recebido (R$)800,00");
    expect(txt($("[data-linha-quadro=juros] [data-recebido]"))).toBe("15,00");
    expect(txt($("[data-linha-quadro=descontos] [data-recebido]"))).toBe("5,00");
    expect(txt($("[data-linha-quadro=multas] [data-recebido]"))).toBe("0,00");
    await clicar($("[data-acoes-linha=rc1]"));
    expect(itensDoMenu().map(([id, t]) => [id, t])).toEqual([["acessar-cobranca", "Acessar cobrança"], ["estornar", "Estornar recebimento"], ["recibo", "Emitir recibo"], ["clonar-lancamento", "Clonar lançamento"]]);
    // O recebimento do boleto não se estorna à mão: apagado com o motivo
    expect($('[data-menu-acoes] [data-item="estornar"]')!.hasAttribute("data-desabilitado")).toBe(true);
    expect($('[data-menu-acoes] [data-item="estornar"]')!.getAttribute("title")).toBeTruthy();
    expect($<HTMLAnchorElement>('[data-menu-acoes] [data-item="recibo"]')!.getAttribute("href")).toBe("/financeiro/contas-receber/cr2/recibo");
  });

  it("sem permissão de Perdas: Marcar como perda e Renegociar apagados com o motivo", async () => {
    const p = permissoesTotais(); p.financeiro.perdas = false;
    await tela({ filtros: { conta: "cr1" } }, p);
    await clicar($("[data-acoes-linha=em-aberto]"));
    for (const id of ["perda", "renegociar"]) {
      const item = $(`[data-menu-acoes] [data-item="${id}"]`)!;
      expect(item.hasAttribute("data-desabilitado")).toBe(true);
      expect(item.getAttribute("title")).toBeTruthy();
    }
  });
});

describe("rodapé: Voltar | Editar ou Outras ações | a ação principal", () => {
  it("F5-4: a receita de um mês fechado avisa também dentro do Editar", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, mesFechado: "2026-11" } };
    await tela({ filtros: { conta: "cr1" } });
    await clicar($("[data-rodape-detalhe] [data-detalhes-editar]"));
    expect($("[data-editar-conta] [data-aviso-mes-fechado]")?.textContent).toContain("Novembro de 2026 está fechado");
  });

  it("em aberto: Editar + Informar recebimento; recebida: Editar + Emitir recibo (nova aba)", async () => {
    await tela({ filtros: { conta: "cr1" } });
    const rodape = "[data-rodape-detalhe]";
    expect($$(`${rodape} button, ${rodape} a`).map((b) => txt(b))).toEqual(["Voltar", "Editar", "Informar recebimento"]);
    await clicar($(`${rodape} [data-detalhes-editar]`));
    expect($("[data-painel-editar] [data-editar-conta]")).not.toBeNull();
    expect(new URL(window.location.href).searchParams.get("painel")).toBe("editar"); // PR B2: o Editar empilha
    await clicar($("[data-voltar-editar]"));
    await esperar();
    expect($("[data-painel-editar]")).toBeNull();

    window.history.replaceState(null, "", "/financeiro/contas-receber");
    await tela({ filtros: { conta: "cr2" } });
    expect($$(`${rodape} button, ${rodape} a`).map((b) => txt(b))).toEqual(["Voltar", "Editar", "Emitir recibo"]);
    const recibo = $<HTMLAnchorElement>(`${rodape} [data-detalhes-recibo]`)!;
    expect(recibo.getAttribute("href")).toBe("/financeiro/contas-receber/cr2/recibo");
    expect(recibo.getAttribute("target")).toBe("_blank");
    expect($(`${rodape} [data-detalhes-receber]`)).toBeNull();
  });

  it("em perda: a principal é Reverter perda", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, status: "PERDA", saldo: 0, perda: { valor: 1500, em: "2026-11-12T12:00:00.000Z", motivo: null, por: null } } };
    await tela({ contas: [{ ...base, status: "PERDA", valorPerda: 1500 }], filtros: { conta: "cr1" } });
    expect(txt($("[data-rodape-detalhe] [data-detalhes-reverter]"))).toBe("Reverter perda");
    expect($("[data-detalhe-perda]")).not.toBeNull();
  });

  it("parcela: 'Outras ações ▾' com 'Ações da parcela' e 'Outras ações'; cada item faz o que diz", async () => {
    await tela({ filtros: { conta: "p2" } });
    expect($("[data-rodape-detalhe] [data-detalhes-editar]")).toBeNull();
    await clicar($("[data-rodape-detalhe] [data-outras-acoes]"));
    expect($$("[data-menu-acoes] [data-grupo-menu]").map((g) => txt(g))).toEqual(["Ações da parcela", "Outras ações"]);
    expect(itensDoMenu().map(([id, t]) => [id, t])).toEqual([
      ["adicionar-anexos", "Adicionar anexos"], ["adicionar-observacao", "Adicionar observação"],
      ["visualizar-lancamento", "Visualizar lançamento"], ["editar-parcela", "Editar parcela"],
      ["clonar-lancamento", "Clonar lançamento"], ["excluir-lancamento", "Excluir lançamento parcelado"],
    ]);
    await clicar($('[data-menu-acoes] [data-item="adicionar-observacao"]'));
    expect($("[data-secao=observacoes] [data-alternar-secao]")!.getAttribute("aria-expanded")).toBe("true");
    await digitar($("[data-texto-observacao]"), "Ligar antes de ir", HTMLTextAreaElement);
    await clicar($("[data-salvar-observacao]"));
    const [put] = enviados("PUT");
    expect(put.url).toBe("/api/contas-receber/p2");
    expect(put.corpo).toEqual({ observacao: "Ligar antes de ir", antes: expect.objectContaining({ observacao: expect.any(String) }) });
    expect(nav.refresh).toHaveBeenCalled();

    await clicar($("[data-rodape-detalhe] [data-outras-acoes]"));
    await clicar($('[data-menu-acoes] [data-item="adicionar-anexos"]'));
    expect($("[data-secao=anexos] [data-gerir-anexos]")).not.toBeNull();

    await clicar($("[data-rodape-detalhe] [data-outras-acoes]"));
    await clicar($('[data-menu-acoes] [data-item="editar-parcela"]'));
    expect($("[data-painel-editar] [data-editar-conta]")).not.toBeNull();
    expect(txt($("[data-painel-editar] [data-titulo-detalhe]"))).toBe("Editar parcela 2/3");
    expect(window.location.search).toBe("?conta=p2&painel=editar"); // o `conta` vai junto, mesmo lido pelo servidor
    await tecla("Escape");
    await esperar();
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-detalhes-conta=p2]")).not.toBeNull(); // Esc voltou um nível só

    await clicar($("[data-rodape-detalhe] [data-outras-acoes]"));
    await clicar($('[data-menu-acoes] [data-item="visualizar-lancamento"]'));
    expect($("[data-detalhes-conta=l1]")).not.toBeNull();
  });
});

describe("PR B — Informar recebimento empilhado (?painel=receber): Cancelar, Voltar e Esc voltam um nível", () => {
  const endereco = () => window.location.pathname + window.location.search;
  async function abrirDetalheEPainel() {
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-linha-conta=cr1] [data-valor]"));
    const comDetalhe = window.history.length;
    await clicar($("[data-rodape-detalhe] [data-detalhes-receber]"));
    expect($("[data-painel-informar=receita]")).not.toBeNull();
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull(); // o detalhe continua por baixo
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1&painel=receber`);
    expect(window.history.length).toBe(comDetalhe + 1);
    expect((window.history.state as Record<string, unknown>).frivoPainel).toBe(true);
    expect(nav.push).not.toHaveBeenCalled(); expect(nav.replace).not.toHaveBeenCalled();
  }
  async function conferirNoDetalhe() {
    expect($("[data-painel-informar]")).toBeNull();
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1`);
  }

  it.each([
    ["Cancelar", () => clicar($("[data-painel-informar] [data-cancelar-informar]"))],
    ["X", () => clicar($("[data-painel-informar] [data-fechar-detalhe]"))],
    ["Esc", () => tecla("Escape")],
    ["voltar do navegador", voltarNavegador],
  ])("do detalhe: %s fecha só o Informar; o detalhe fica", async (_nome, fechar) => {
    await abrirDetalheEPainel();
    await fechar();
    await esperar();
    await conferirNoDetalhe();
    expect(enviados("POST")).toEqual([]);
    // O próximo Esc fecha o detalhe: mais um nível
    await tecla("Escape");
    await esperar();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe(URL_LISTA);
  });

  it("da linha (Ações ▾ › Informar recebimento): uma entrada só; Cancelar volta direto para a lista", async () => {
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ filtros: { q: "manut", status: "A_RECEBER" } });
    const antes = window.history.length;
    await clicar($("[data-linha-conta=cr1] [data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="receber"]'));
    expect($("[data-painel-informar=receita]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1&painel=receber`);
    expect(window.history.length).toBe(antes + 1);
    await clicar($("[data-painel-informar] [data-cancelar-informar]"));
    await esperar();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe(URL_LISTA);
  });

  it("Confirmar grava (com os encargos), avisa, atualiza e volta para o detalhe", async () => {
    respostas["POST /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: { ok: true } };
    await abrirDetalheEPainel();
    const p = $("[data-painel-informar]")!;
    expect(txt(p.querySelector("[data-titulo-detalhe]"))).toBe("Informar recebimento");
    await digitar(p.querySelector('[data-encargo="juros"]'), "12");
    await clicar(p.querySelector("[data-confirmar-informar]"));
    const [post] = enviados("POST");
    expect(post.url).toBe("/api/contas-receber/cr1/recebimentos");
    expect(post.corpo).toMatchObject({ valor: 1500, juros: 12, multa: 0, desconto: 0, tarifa: 0, data: "2026-11-15" });
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 recebida.", "sucesso");
    expect(nav.refresh).toHaveBeenCalled();
    await esperar();
    await conferirNoDetalhe();
  });

  it("erro do servidor fica no painel (sem toast; o painel não fecha)", async () => {
    respostas["POST /api/contas-receber/cr1/recebimentos"] = { status: 409, corpo: { erro: "Conta já recebida." } };
    await abrirDetalheEPainel();
    await clicar($("[data-painel-informar] [data-confirmar-informar]"));
    expect(txt($("[data-erro-informar]"))).toBe("Conta já recebida.");
    expect($("[data-painel-informar]")).not.toBeNull();
    expect(avisos.toast).not.toHaveBeenCalled();
  });

  it("link direto com ?painel=receber: abre os dois; Cancelar tira o painel no lugar (sem voltar no histórico)", async () => {
    window.history.replaceState({ __NA: true }, "", "/financeiro/contas-receber?periodo=todos&conta=cr1&painel=receber");
    const antes = window.history.length;
    await tela({ filtros: { conta: "cr1" } });
    expect($("[data-painel-informar=receita]")).not.toBeNull();
    await clicar($("[data-painel-informar] [data-cancelar-informar]"));
    expect($("[data-painel-informar]")).toBeNull();
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect(window.location.search).toBe("?periodo=todos&conta=cr1");
    expect(window.history.length).toBe(antes);
  });

  it("painel desconhecido no endereço (?painel=qualquer) não abre nada por cima", async () => {
    window.history.replaceState(null, "", "/financeiro/contas-receber?conta=cr1&painel=qualquer");
    await tela({ filtros: { conta: "cr1" } });
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect($("[data-painel-informar]")).toBeNull();
  });

  it("recebimento com multa e tarifa: a coluna Desconto/Tarifas soma os dois; o quadro mostra multa e tarifa", async () => {
    respostas["GET /api/contas-receber/cr2"] = { status: 200, corpo: { ...RECEBIDA, recebimentos: [{ ...RECEBIDA.recebimentos[0], jurosMulta: 15, multa: 10, tarifa: 2.5 }] } };
    await tela({ filtros: { conta: "cr2" } });
    const linha = txt($("[data-linha-movimento=rc1]"));
    expect(linha).toMatch(/7,50/); // desconto 5 + tarifa 2,50
    const recebido = (k: string) => txt($(`[data-linha-quadro=${k}] [data-recebido]`));
    expect([recebido("parcelas"), recebido("juros"), recebido("multas"), recebido("descontos"), recebido("tarifas")]).toEqual(["790,00", "5,00", "10,00", "5,00", "2,50"]);
    expect(txt($("[data-total-recebido]"))).toMatch(/797,50$/); // 790 + 5 + 10 − 5 − 2,50
  });
});

describe("PR B2 — Editar lançamento empilhado (?painel=editar)", () => {
  const endereco = () => window.location.pathname + window.location.search;
  async function abrirDetalheEEditar() {
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-linha-conta=cr1] [data-valor]"));
    const comDetalhe = window.history.length;
    await clicar($("[data-rodape-detalhe] [data-detalhes-editar]"));
    expect($("[data-painel-editar=receita]")).not.toBeNull();
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1&painel=editar`);
    expect(window.history.length).toBe(comDetalhe + 1);
  }
  const noDetalhe = () => {
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-detalhes-conta=cr1]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1`);
  };

  it("os blocos do Conta Azul, na ordem; o Valor total grande e Recorrente; Voltar | Outras ações ▾ | Salvar", async () => {
    await abrirDetalheEEditar();
    const p = $("[data-painel-editar]")!;
    expect(txt(p.querySelector("[data-titulo-detalhe]"))).toBe("Editar lançamento");
    expect([...p.querySelectorAll("[data-bloco] h3")].map((h) => txt(h))).toEqual(["Informações do lançamento", "Condição de pagamento"]);
    expect(txt(p.querySelector("[data-valor-total-editar]"))).toMatch(/Valor total.*1\.500,00/);
    expect(txt(p.querySelector("[data-campo-recorrente]"))).toBe("Não");
    // A previsão fica junto do vencimento; o NSU só no cartão; o rateio é uma chave
    expect(p.querySelector("[data-bloco=editar-condicao] [data-editar-previsao]")).not.toBeNull();
    expect(p.querySelector("[data-editar-nsu]")).toBeNull();
    expect(p.querySelector("[data-habilitar-rateio] input[role=switch]")).not.toBeNull();
    // A chave ao lado da categoria e a mesma ordem da despesa (editar-despesa-ui)
    const lancamento = txt(p.querySelector("[data-bloco=editar-lancamento]"));
    const lugares = ["Código", "ompetência", "Habilitar rateio", "Categoria", "Descrição", "Centro de custo", "Valor"].map((r) => lancamento.indexOf(r));
    expect(lugares).not.toContain(-1);
    expect([...lugares].sort((x, y) => x - y)).toEqual(lugares);
    expect([...p.querySelectorAll("[data-rodape-detalhe] button")].map((b) => txt(b))).toEqual(["Voltar", "MaisOutras ações", "Salvar"]);
    // Linha 735: Observações e Anexo no pé do cartão da condição, como na despesa
    expect(p.querySelector("[data-bloco=editar-condicao] [data-bloco=observacoes]")).not.toBeNull();
  });

  // Como no Conta Azul, o destaque do Editar é o Valor total, com ou sem recebimento (o que falta fica no detalhe)
  it.each([
    ["a vencer", { valorRecebido: 0, status: "A_RECEBER" }, "1.500,00"],
    ["recebida em parte", { valorRecebido: 600, status: "A_RECEBER" }, "1.500,00"],
    ["recebida", { valorRecebido: 1500, status: "RECEBIDO" }, "1.500,00"],
  ])("Valor total do Editar: %s", async (_, mudanca, total) => {
    const valorRecebido = mudanca.valorRecebido;
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, ...mudanca, saldo: 1500 - valorRecebido } };
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ contas: [{ ...base, ...mudanca }, contas[1]], filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-linha-conta=cr1] [data-valor]"));
    await clicar($("[data-rodape-detalhe] [data-detalhes-editar]"));
    expect(txt($("[data-painel-editar] [data-valor-total-editar] [data-detalhe-valor]"))).toBe(`R$ ${total}`);
  });

  it.each([
    ["Voltar", () => clicar($("[data-voltar-editar]"))],
    ["X", () => clicar($("[data-painel-editar] [data-fechar-detalhe]"))],
    ["Esc", () => tecla("Escape")],
    ["voltar do navegador", voltarNavegador],
  ])("%s sem alteração fecha só o Editar, sem gravar; o detalhe fica", async (_n, fechar) => {
    await abrirDetalheEEditar();
    await fechar();
    await esperar();
    noDetalhe();
    expect(enviados("PUT")).toEqual([]);
  });

  it.each([
    ["Voltar", () => clicar($("[data-voltar-editar]"))],
    ["X", () => clicar($("[data-painel-editar] [data-fechar-detalhe]"))],
    ["Esc", () => tecla("Escape")],
  ])("%s com alteração pergunta 'Descartar edições?' (CA): Voltar à edição fica; Descartar edições volta ao detalhe sem gravar", async (_n, fechar) => {
    const { Avisos } = await import("@/components/ui/avisos");
    const caixaAvisos = document.createElement("div"); document.body.appendChild(caixaAvisos);
    const rootAvisos = createRoot(caixaAvisos);
    await act(async () => { rootAvisos.render(createElement(Avisos)); });
    try {
      await abrirDetalheEEditar();
      await clicar($('[data-painel-editar] [data-lapis="Descrição"]'));
      await digitar($('[data-painel-editar] input[aria-label="Descrição"]'), "Mudança que não vai");
      await fechar();
      const pergunta = () => $("[data-confirmacao]");
      expect(txt(pergunta())).toContain("Descartar edições?");
      const botao = (t: string) => [...pergunta()!.querySelectorAll("button")].find((b) => txt(b) === t)!;
      await clicar(botao("Voltar à edição"));
      expect(pergunta()).toBeNull();
      expect($<HTMLInputElement>('[data-painel-editar] input[aria-label="Descrição"]')!.value).toBe("Mudança que não vai");
      await fechar();
      await clicar(botao("Descartar edições"));
      await esperar();
      noDetalhe();
      expect(enviados("PUT")).toEqual([]);
    } finally {
      act(() => rootAvisos.unmount()); caixaAvisos.remove();
    }
  });

  it("Salvar manda só o que mudou, avisa, atualiza e volta para o detalhe", async () => {
    await abrirDetalheEEditar();
    await clicar($('[data-painel-editar] [data-lapis="Descrição"]'));
      await digitar($('[data-painel-editar] input[aria-label="Descrição"]'), "Manutenção preventiva — bloco B");
    await clicar($("[data-salvar-conta]"));
    const [put] = enviados("PUT");
    expect(put.url).toBe("/api/contas-receber/cr1");
    expect(put.corpo).toMatchObject({ descricao: "Manutenção preventiva — bloco B" });
    expect(put.corpo).not.toHaveProperty("categoriaId");
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 atualizada.", "sucesso");
    expect(nav.refresh).toHaveBeenCalled();
    await esperar();
    noDetalhe();
  });

  it("Valor com a máscara de moeda: R$ na frente, '1.500,00'; '1850,5' vira '1.850,50' ao sair e vai como 1850.5", async () => {
    // Sem fatura: o valor da cobrança que vem dela é travado (caso seguinte)
    const avulsa = { medicaoId: null, medicaoNumero: null, origem: "MANUAL" };
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, ...avulsa, medicao: null } };
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ contas: [{ ...base, ...avulsa }, contas[1]], filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-linha-conta=cr1] [data-valor]"));
    await clicar($("[data-rodape-detalhe] [data-detalhes-editar]"));
    const campo = $<HTMLInputElement>("[data-painel-editar] [data-valor-editar]")!;
    expect(campo.type).toBe("text");
    expect(campo.inputMode).toBe("decimal");
    expect(campo.value).toBe("1.500,00");
    expect(txt(campo.parentElement)).toContain("R$");
    await digitar(campo, "1850,5");
    await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    await esperar();
    expect(campo.value).toBe("1.850,50");
    await clicar($("[data-salvar-conta]"));
    expect(enviados("PUT")[0].corpo).toMatchObject({ valor: 1850.5 });
  });

  it("a cobrança de fatura abre com o valor travado e o motivo, e ele não vai no Salvar", async () => {
    await abrirDetalheEEditar();
    expect($<HTMLInputElement>("[data-painel-editar] [data-valor-editar]")!.disabled).toBe(true);
    expect(txt($("[data-trava-valor]"))).toBe("O valor vem da fatura. Para mudar, cancele a fatura e gere outra.");
    await clicar($("[data-salvar-conta]"));
    expect(enviados("PUT")[0].corpo).not.toHaveProperty("valor");
  });

  it("Mais ▾ › Salvar e informar recebimento: grava e troca o Editar pelo Informar (o mesmo nível); Cancelar volta ao detalhe", async () => {
    await abrirDetalheEEditar();
    const antes = window.history.length;
    await clicar($("[data-mais-salvar]"));
    await clicar($('[data-menu-acoes] [data-item="salvar-informar"]'));
    expect(enviados("PUT").map((c) => c.url)).toEqual(["/api/contas-receber/cr1"]);
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-painel-informar=receita]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1&painel=receber`);
    expect(window.history.length).toBe(antes); // trocou no lugar
    await clicar($("[data-cancelar-informar]"));
    await esperar();
    expect($("[data-painel-informar]")).toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1`);
  });

  it("conta recebida: 'Salvar e informar recebimento' apagado com o motivo", async () => {
    await tela({ filtros: { conta: "cr2" } });
    await clicar($("[data-rodape-detalhe] [data-detalhes-editar]"));
    await clicar($("[data-mais-salvar]"));
    const item = $('[data-menu-acoes] [data-item="salvar-informar"]')!;
    expect(item.hasAttribute("data-desabilitado")).toBe(true);
    expect(item.getAttribute("title")).toBe("Esta conta não tem o que receber.");
  });

  it("da lista (⋮ › Editar): uma entrada só; Voltar volta direto para a lista", async () => {
    window.history.replaceState(null, "", URL_LISTA);
    nav.qs = URL_LISTA.split("?")[1];
    await tela({ filtros: { q: "manut", status: "A_RECEBER" } });
    await clicar($("[data-linha-conta=cr1] [data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="editar"]'));
    expect($("[data-painel-editar]")).not.toBeNull();
    expect(endereco()).toBe(`${URL_LISTA}&conta=cr1&painel=editar`);
    await clicar($("[data-voltar-editar]"));
    await esperar();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe(URL_LISTA);
  });

  it("a perda não se repete no Editar: fica no menu de ações, como no Conta Azul", async () => {
    await abrirDetalheEEditar();
    expect(txt($("[data-painel-editar]"))).not.toMatch(/perda/i);
  });
});

describe("lápis (✎): só o campo", () => {
  it("Descrição: o lápis abre o campo; salvar manda só a descrição; Esc cancela sem mandar", async () => {
    await tela({ filtros: { conta: "cr1" } });
    await clicar($('[data-campo-descricao] [data-lapis="Descrição"]'));
    await digitar($("[data-input-descricao]"), "Manutenção preventiva mensal");
    await clicar($("[data-campo-descricao] [data-salvar-inline]"));
    const [put] = enviados("PUT");
    expect(put.url).toBe("/api/contas-receber/cr1");
    expect(put.corpo).toEqual({ descricao: "Manutenção preventiva mensal", antes: expect.objectContaining({ descricao: expect.any(String) }) });
    expect(avisos.toast).toHaveBeenCalledWith("Descrição alterada.", "sucesso");

    chamadas.length = 0;
    await clicar($('[data-campo-descricao] [data-lapis="Descrição"]'));
    await act(async () => { $("[data-input-descricao]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await esperar();
    expect($("[data-campo-descricao] [data-editando]")).toBeNull();
    expect($("[data-painel-detalhe]")).not.toBeNull(); // o Esc do campo não fecha o painel
    expect(enviados("PUT")).toHaveLength(0);
  });

  it("Categoria e Centro de custo: mandam só o id; erro do servidor fica no campo", async () => {
    await tela({ filtros: { conta: "cr1" } });
    await clicar($('[data-campo-categoria] [data-lapis="Categoria"]'));
    const sel = $<HTMLSelectElement>("[data-campo-categoria] select");
    if (sel) {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "cat2"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
      await esperar();
    }
    await clicar($("[data-campo-categoria] [data-salvar-inline]"));
    expect(enviados("PUT")[0].corpo).toEqual({ categoriaId: sel ? "cat2" : "cat1", antes: expect.objectContaining({ categoriaId: "cat1" }) });

    chamadas.length = 0;
    respostas["PUT /api/contas-receber/"] = { status: 409, corpo: { erro: "Boleto emitido: o valor e o vencimento não mudam." } };
    await clicar($('[data-campo-centro] [data-lapis="Centro de custo"]'));
    await clicar($("[data-campo-centro] [data-salvar-inline]"));
    expect(Object.keys(enviados("PUT")[0].corpo)).toEqual(["centroCustoId", "antes"]);
    expect(txt($("[data-campo-centro] [data-erro-inline]"))).toBe("Boleto emitido: o valor e o vencimento não mudam.");
  });

  it("com rateio: 'N informadas' e o lápis da categoria abre o Editar (o rateio muda nas linhas)", async () => {
    const rateio = [
      { categoriaId: "cat1", categoriaNome: "Serviços de manutenção", valor: 1000, percentual: 66.67, centros: [{ centroCustoId: "cc1", nome: "Manutenção", valor: 1000, percentual: 100 }] },
      { categoriaId: "cat2", categoriaNome: "Instalações", valor: 500, percentual: 33.33, centros: [{ centroCustoId: "cc2", nome: "Obras", valor: 500, percentual: 100 }] },
    ];
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: { ...DETALHE, rateio } };
    await tela({ contas: [{ ...base, rateio }, contas[1]], filtros: { conta: "cr1" } });
    expect(txt($("[data-campo-categoria] [data-categorias-informadas]"))).toBe("2 informadas");
    expect(txt($("[data-campo-centro] dd, [data-campo-centro]"))).toContain("2 informados");
    await clicar($("[data-categorias-informadas]"));
    expect($("[data-secao=categorias] [data-alternar-secao]")!.getAttribute("aria-expanded")).toBe("true");
    expect($$("[data-detalhe-rateio] [data-linha-rateio-detalhe]")).toHaveLength(2);
    await clicar($('[data-campo-categoria] [data-lapis="Categoria"]'));
    expect($("[data-editar-conta]")).not.toBeNull();
    expect(enviados("PUT")).toHaveLength(0);
  });

  it("sem permissão de Contas a receber: sem lápis, sem Inserir observação", async () => {
    const p = permissoesTotais(); p.financeiro.contasReceber = false;
    await tela({ filtros: { conta: "cr1" } }, p);
    expect($("[data-painel-detalhe] [data-lapis]")).toBeNull();
    expect($("[data-inserir-observacao]")).toBeNull();
  });
});

describe("dica do Resumo do lançamento", () => {
  it("mouse parado em cima: documento, categoria e cliente; sair fecha; pelo teclado, ao focar", async () => {
    await tela();
    const gatilho = $("[data-linha-conta=cr1] [data-resumo-lancamento] [data-dica-gatilho]")!;
    expect(gatilho).not.toBeNull();
    expect($("[data-linha-conta=cr1] [data-abrir-detalhes]")!.hasAttribute("title")).toBe(false); // nada de title nativo duplicado
    // O React monta o onPointerEnter/Leave com pointerover/pointerout
    await act(async () => { gatilho.dispatchEvent(new PointerEvent("pointerover", { pointerType: "mouse", bubbles: true, relatedTarget: document.body })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    const balao = () => $$("[data-dica-texto]").find((b) => !b.hidden) ?? null;
    expect(balao()).not.toBeNull();
    expect($$("[data-dica-texto]:not([hidden]) [data-linha-dica]").map((l) => txt(l))).toEqual([
      "Fatura 2026-0007 · CR-2026-0042", "Categoria: Serviços de manutenção", "Cliente: Clínica Exemplo",
    ]);
    await act(async () => { gatilho.dispatchEvent(new PointerEvent("pointerout", { pointerType: "mouse", bubbles: true, relatedTarget: document.body })); });
    await esperar();
    expect(balao()).toBeNull();
    // Teclado: focar o resumo (sem ponteiro) abre na hora; o botão aponta para a dica
    const botao = $("[data-linha-conta=cr2] [data-abrir-detalhes]")!;
    await act(async () => { botao.focus(); });
    await esperar();
    expect(txt(balao())).toContain("Cliente: Clínica Exemplo");
    expect(botao.getAttribute("aria-describedby")).toBe(balao()!.id);
  });
});

describe("aba Cobrança da OS (contas vinculadas)", () => {
  const VINC = [{ id: "cr1", numero: "CR-2026-0042", valor: 1500, status: "A_RECEBER", dataVencimento: "2026-11-20T00:00:00.000Z" }];

  it("'Abrir' abre o mesmo painel ali mesmo (?conta=); o voltar fecha e a pessoa continua na OS", async () => {
    window.history.replaceState(null, "", "/ordens/os1?aba=financeiro");
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    await montar(createElement(ContasReceberVinculadas, { contas: VINC, podeAbrir: true }));
    const abrir = $<HTMLAnchorElement>("[data-abrir-conta=cr1]")!;
    expect(abrir.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr1"); // Ctrl/⌘ + clique: a lista numa aba nova
    await clicar(abrir);
    expect(window.location.pathname + window.location.search).toBe("/ordens/os1?aba=financeiro&conta=cr1");
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da receita");
    expect(txt($("[data-documento-detalhe] [data-detalhe-numero]"))).toBe("CR-2026-0042");
    expect(nav.push).not.toHaveBeenCalled();
    await voltarNavegador();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe("/ordens/os1?aba=financeiro");
  });

  it("no contrato, as cobranças são uma lista: a linha inteira abre a conta, sem botão Abrir; sem permissão, só leitura", async () => {
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    const contas = VINC.map((c: any) => ({ ...c, rotulo: "Parcela 3 de 12" }));
    await montar(createElement(ContasReceberVinculadas, { contas, podeAbrir: true, variante: "lista" }));
    const linhas = [...document.querySelectorAll("[data-lista-cobrancas] > li")];
    expect(linhas).toHaveLength(contas.length);
    const a = linhas[0].querySelector("a[data-abrir-conta]")!;
    expect(a.parentElement).toBe(linhas[0]);
    expect(linhas[0].children).toHaveLength(1);
    expect(a.querySelector("[data-parcela-contrato]")!.textContent).toBe("Parcela 3 de 12");
    expect(a.textContent).toMatch(/Vencimento \d{2}\/\d{2}\/\d{4}|Sem vencimento/);
    expect(a.textContent).toMatch(/R\$/);
    expect(document.body.textContent).not.toContain("Abrir");
  });

  it("as cobranças do contrato para quem não vê o financeiro: a mesma lista, sem link", async () => {
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    await montar(createElement(ContasReceberVinculadas, { contas: VINC, podeAbrir: false, variante: "lista" }));
    expect(document.querySelectorAll("[data-lista-cobrancas] > li")).toHaveLength(VINC.length);
    expect(document.querySelector("[data-lista-cobrancas] a")).toBeNull();
  });

  it("dentro da OS, o link da própria OS no título do painel fecha o painel (já está nela); o link de outro lugar segue", async () => {
    window.history.replaceState(null, "", "/ordens/os1?aba=cobranca");
    const { ContasReceberVinculadas, linkParaEstaPagina } = await import("@/components/financeiro/contas-receber-vinculadas");
    expect(linkParaEstaPagina("/ordens/os1", "http://x.test/ordens/os1?aba=cobranca&conta=cr1")).toBe(true);
    expect(linkParaEstaPagina("/ordens/os2", "http://x.test/ordens/os1?aba=cobranca")).toBe(false);
    expect(linkParaEstaPagina("/orcamentos/o1", "http://x.test/ordens/os1")).toBe(false);
    await montar(createElement(ContasReceberVinculadas, { contas: VINC, podeAbrir: true }));
    await clicar($("[data-abrir-conta=cr1]"));
    const daOs = $<HTMLAnchorElement>("[data-documento-detalhe] a[data-vinculo='/ordens/os1']")!;
    expect(txt(daOs)).toBe("OS-2026-0300");
    await clicar(daOs);
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
    expect(window.location.pathname + window.location.search).toBe("/ordens/os1?aba=cobranca");
  });

  it("Ctrl + clique não abre o painel aqui (segue o link); ?conta= de outra conta não abre", async () => {
    window.history.replaceState(null, "", "/ordens/os1?conta=outra");
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    await montar(createElement(ContasReceberVinculadas, { contas: VINC, podeAbrir: true }));
    expect($("[data-painel-detalhe]")).toBeNull();
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true, button: 0 });
    const link = $("[data-abrir-conta=cr1]")!;
    link.addEventListener("click", (e) => e.preventDefault()); // o navegador do teste não navega
    await act(async () => { link.dispatchEvent(ev); });
    await esperar();
    expect($("[data-painel-detalhe]")).toBeNull();
  });
});
