// @vitest-environment happy-dom
/**
 * Contas a Receber — parcelas + baixa parcial, num DOM de verdade:
 *  - ⋮ "Parcelar" (apagado com ⓘ do motivo na parcela, com boleto, com recebimento) e o editor de
 *    parcelas (N× iguais com os centavos na 1ª, soma × total, linha editável, POST do plano);
 *  - "Informar recebimento" com valor: o que falta vem preenchido; menos = recebimento PARCIAL (aviso,
 *    botão e toast dizem quanto fica em aberto); mais que o saldo / parcial com boleto: recusa na tela;
 *  - lista: coluna "Em aberto (R$)", selo "Parcial", chip "Recebido em parte", total em aberto do filtro;
 *    celular: "Recebido · falta"; gaveta: valor recebido × em aberto, parcelas (a atual marcada, as irmãs
 *    abrem na mesma gaveta) e recebimentos;
 *  - Nova receita (Parcelamento À vista/1x…48x, vencimento sugerido, intervalo); "Faturar" à vista ou em N×; vínculo "Parcela n/N".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/financeiro/conta-receber-acoes"),
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/financeiro/lancamento/form-lancamento"),
    () => import("@/components/faturamento/botao-faturar"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); avisos.toast.mockClear(); avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [] },
    "POST /api/contas-receber/": { status: 201, corpo: { ok: true } },
    "GET /api/escolha-cadastro?papel=cliente": { status: 200, corpo: [{ valor: "c1", nome: "Hospital Santa Luzia", tipo: "Cliente", falta: false }] },
    "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Luzia" }] },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); // o painel do detalhe põe ?conta= no endereço
  vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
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
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const enviados = (metodo: string) => chamadas.filter((c) => c.metodo === metodo);

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Instalação", valor: 1000, dataVencimento: "2026-12-10T00:00:00.000Z",
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: null, email: null,
  interAtivo: true, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: null, observacao: null, centroCustoId: null, contaBancariaId: "cb1", notas: [], valorRecebido: 0,
};
async function menu(conta: Record<string, unknown> = {}) {
  const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
  await montar(createElement(ContaReceberAcoes, { conta: { ...base, ...conta } as any, onDetalhes: vi.fn() }));
  await clicar($("[data-acao=menu]"));
}
const itemMenu = (id: string) => $(`[data-menu-acoes] [data-item="${id}"]`);

/** Parcelar saiu do menu da linha: fica no detalhe da conta, com as mesmas regras e a mesma janela */
async function acoesDoDetalhe(conta: Record<string, unknown> = {}) {
  const { useAcoesContaReceber } = await import("@/components/financeiro/conta-receber-acoes");
  function Acoes() {
    const { abrir, regras, modais } = useAcoesContaReceber({ conta: { ...base, ...conta } as any });
    return createElement("div", null, createElement("button", { "data-abrir-parcelar": "", title: regras.naoParcelar ?? "", onClick: () => abrir("parcelar") }), modais);
  }
  await montar(createElement(Acoes));
}

describe("Parcelar (no detalhe da conta)", () => {
  it("fora do menu da linha; não parcela: parcela, boleto emitido, recebimento parcial", async () => {
    await menu();
    expect(itemMenu("parcelar")).toBeNull();
    const motivoParcelar = () => $("[data-abrir-parcelar]")!.getAttribute("title");
    await acoesDoDetalhe({ lancamentoId: "l1", parcelaNumero: 2, parcelaTotal: 3 });
    expect(motivoParcelar()).toBe("Esta já é uma parcela.");
    await acoesDoDetalhe({ boletoStatus: "EMITIDO" });
    expect(motivoParcelar()).toBe("Cancele o boleto antes de parcelar (cada parcela terá o seu).");
    await acoesDoDetalhe({ valorRecebido: 100 });
    expect(motivoParcelar()).toBe("Já tem recebimento: não dá mais para parcelar.");
  });

  it("editor: 3× iguais (centavos na 1ª) a partir do vencimento; muda para 2×; linha editada que não fecha a soma trava; o plano vai ao servidor", async () => {
    await acoesDoDetalhe();
    await clicar($("[data-abrir-parcelar]"));
    const linhas = () => $$("[data-parcela-plano]").map((tr) => [txt(tr.querySelector("td")), tr.querySelector<HTMLInputElement>("[data-input-dinheiro]")!.value]);
    // O valor de cada linha no campo de dinheiro (R$ e vírgula), como na Nova receita
    expect(linhas()).toEqual([["1/3", "333,34"], ["2/3", "333,33"], ["3/3", "333,33"]]);
    expect(txt($("[data-soma-parcelas]"))).toMatch(/^R\$\s?1\.000,00 de R\$\s?1\.000,00$/);
    await escolher($("[data-qtd-parcelas]"), "2");
    expect(linhas()).toEqual([["1/2", "500,00"], ["2/2", "500,00"]]);
    await digitar($('input[aria-label="Valor da parcela 2"]'), "499");
    expect(txt($("[data-motivo-plano]"))).toMatch(/^A soma das parcelas \(R\$\s?999,00\) tem que ser igual ao valor da conta/);
    expect($<HTMLButtonElement>("[data-confirmar-parcelar]")!.disabled).toBe(true);
    await digitar($('input[aria-label="Valor da parcela 2"]'), "500");
    expect($("[data-motivo-plano]")).toBeNull();
    await clicar($("[data-confirmar-parcelar]"));
    const [post] = enviados("POST");
    expect(post.url).toBe("/api/contas-receber/cr1/parcelar");
    expect(post.corpo).toEqual({ parcelas: [{ vencimento: "2026-12-10", valor: 500 }, { vencimento: "2027-01-10", valor: 500 }] });
    expect(avisos.toast).toHaveBeenCalledWith("CR-2026-0042 dividida em 2 parcelas.", "sucesso");
  });
});

describe("Informar recebimento: total ou parcial", () => {
  it("conta já recebida em parte: valor da parcela travado; o que falta vem preenchido; menos = PARCIAL com aviso e toast", async () => {
    await menu({ valorRecebido: 400 });
    await clicar(itemMenu("receber"));
    expect($<HTMLInputElement>("[data-valor-parcela]")!.value).toBe("1.000,00");
    expect($<HTMLInputElement>("[data-valor-informar]")!.value).toBe("600,00");
    await digitar($("[data-valor-informar]"), "250");
    expect(txt($("[data-aviso-parcial]"))).toMatch(/^Recebimento parcial: continuam em aberto R\$\s?350,00\.$/);
    expect($("[data-confirmar-informar]")!.getAttribute("aria-label")).toBe("Confirmar recebimento"); // no celular, "Confirmar"
    await clicar($("[data-confirmar-informar]"));
    const [post] = enviados("POST");
    expect(post.url).toBe("/api/contas-receber/cr1/recebimentos");
    expect(post.corpo).toMatchObject({ valor: 250 });
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringMatching(/^Recebimento parcial de R\$\s?250,00 em CR-2026-0042\. Falta R\$\s?350,00\.$/), "sucesso");
  });

  describe("com boleto valendo no banco", () => {
    const abrirCom = async () => { await menu({ boletoStatus: "EMITIDO" }); await clicar(itemMenu("receber")); };
    const ordem = () => chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url}`);

    it("avisa, e cancela o boleto antes de lançar o recebimento", async () => {
      respostas["DELETE /api/contas-receber/cr1/boleto"] = { status: 200, corpo: { ok: true, boletoStatus: "CANCELADO" } };
      await abrirCom();
      expect(txt($("[data-boleto-ao-receber]"))).toContain("Esta conta tem boleto emitido no banco. Sem cancelar, o cliente ainda consegue pagar o boleto.");
      expect($<HTMLInputElement>("[data-cancelar-boleto-antes]")!.checked).toBe(true);
      await clicar($("[data-confirmar-informar]"));
      expect(ordem()).toEqual(["DELETE /api/contas-receber/cr1/boleto", "POST /api/contas-receber/cr1/recebimentos"]);
    });

    it("o banco diz que já foi pago: nada é lançado de novo", async () => {
      respostas["DELETE /api/contas-receber/cr1/boleto"] = { status: 409, corpo: { erro: "O banco informa que este boleto já foi pago. A conta foi baixada." } };
      await abrirCom();
      await clicar($("[data-confirmar-informar]"));
      expect(ordem()).toEqual(["DELETE /api/contas-receber/cr1/boleto"]);
      expect(avisos.toast).toHaveBeenCalledWith("O banco informa que este boleto já foi pago. A conta foi baixada.", "info", undefined, 9000);
    });

    it("o banco não cancelou: nada é lançado e o motivo fica na tela; desmarcada, lança sem mexer no boleto", async () => {
      respostas["DELETE /api/contas-receber/cr1/boleto"] = { status: 502, corpo: { erro: "O banco não respondeu." } };
      await abrirCom();
      await clicar($("[data-confirmar-informar]"));
      expect(ordem()).toEqual(["DELETE /api/contas-receber/cr1/boleto"]);
      expect(txt($("[data-erro-informar]"))).toBe("O boleto não foi cancelado e nada foi lançado. O banco não respondeu.");
      chamadas.length = 0;
      await clicar($("[data-cancelar-boleto-antes]"));
      await clicar($("[data-confirmar-informar]"));
      expect(ordem()).toEqual(["POST /api/contas-receber/cr1/recebimentos"]);
    });

    it("sem boleto valendo, ou recebimento parcial (travado pelo boleto): sem a caixinha", async () => {
      await menu({ boletoStatus: "CANCELADO" });
      await clicar(itemMenu("receber"));
      expect($("[data-boleto-ao-receber]")).toBeNull();
      await abrirCom();
      await digitar($("[data-valor-informar]"), "100");
      expect($("[data-boleto-ao-receber]")).toBeNull();
      expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    });
  });

  it("pergunta 7: conta bancária obrigatória; a conta sem conta vem com a padrão da empresa; sem nenhuma, nada vai ao servidor", async () => {
    await menu({ contaBancariaId: null, contaPadraoId: "cbPadrao" });
    await clicar(itemMenu("receber"));
    expect(txt($("[data-painel-informar]"))).toContain("Conta");
    await clicar($("[data-confirmar-informar]"));
    expect(enviados("POST")[0].corpo).toMatchObject({ contaBancariaId: "cbPadrao" });

    chamadas.length = 0;
    await menu({ contaBancariaId: null, contaPadraoId: null });
    await clicar(itemMenu("receber"));
    await clicar($("[data-confirmar-informar]"));
    expect(enviados("POST")).toEqual([]);
    expect(txt($("[data-erro-informar]"))).toBe("Informe a conta de recebimento.");
  });

  it("mais que o saldo, ou parte com boleto emitido: o motivo aparece e nada vai ao servidor", async () => {
    await menu({ valorRecebido: 400 });
    await clicar(itemMenu("receber"));
    await digitar($("[data-valor-informar]"), "600,01");
    expect(txt($("[data-motivo-informar]"))).toMatch(/^O valor passa do que falta receber \(R\$\s?600,00\)\. Lance a sobra em Juros ou em uma nova receita\.$/);
    expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    await menu({ boletoStatus: "EMITIDO" });
    await clicar(itemMenu("receber"));
    await digitar($("[data-valor-informar]"), "100");
    expect(txt($("[data-motivo-informar]"))).toBe("Boleto emitido: cancele o boleto para receber só uma parte.");
    await digitar($("[data-valor-informar]"), "1000"); // a baixa total por fora continua livre
    expect($("[data-motivo-informar]")).toBeNull();
    expect(enviados("POST")).toEqual([]);
  });
});

describe("lista, celular e gaveta", () => {
  const props = (contas: Record<string, unknown>[]) => ({
    contas: contas.map((c) => ({ ...base, ...c })), clientes: [], categorias: [], interAtivo: true,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 600, q: 1 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 1000, q: 1 } },
    periodo: { tipo: "todos", mes: "2026-11", de: null, ate: null, rotulo: "Todo o período" },
    total: contas.length, totalFiltrado: 1500, abertoFiltrado: 1100, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
  });

  it("coluna 'Em aberto (R$)': saldo na parcial (com selo Parcial), igual ao valor sem baixa, — na cancelada; total em aberto; cartão do celular", async () => {
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    const p = props([
      { valorRecebido: 400 },
      { id: "cr2", numero: "CR-2026-0042/2", valor: 500, lancamentoId: "l1", parcelaNumero: 2, parcelaTotal: 3 },
      { id: "cr3", numero: "CR-2026-0050", valor: 80, status: "CANCELADO" },
    ]);
    // a linha "Total do filtro … em aberto" só aparece com filtro além do período (sem filtro, repetia o rodapé)
    await montar(createElement(ContasReceberView, { ...p, filtros: { ...p.filtros, clienteId: "c1" } } as any));
    const aberto = (id: string) => txt($(`[data-linha-conta=${id}] [data-em-aberto]`));
    expect([aberto("cr1"), aberto("cr2"), aberto("cr3")]).toEqual(["600,00", "500,00", "—"]);
    expect($("[data-linha-conta=cr1] [data-selo-parcial]")).not.toBeNull();
    expect($("[data-linha-conta=cr2] [data-selo-parcial]")).toBeNull();
    expect(txt($("[data-aberto-filtrado]"))).toMatch(/1\.100,00/);
    expect(txt($("[data-cartao-conta=cr1] [data-parcial-cartao]"))).toMatch(/^Recebido R\$\s?400,00 · falta R\$\s?600,00$/);
  });

  it("filtro 'Recebido em parte' no painel de status", async () => {
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props([{}]), filtros: { ...props([]).filtros, clienteId: "c1" } } as any));
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=status]")); // os chips aparecem ao escolher "Status" no menu
    expect(txt($("[data-chip-status=PARCIAL]"))).toBe("Recebido em parte");
    expect($("[data-chip-status=PARCIAL]")!.getAttribute("aria-pressed")).toBe("false");
    await montar(createElement(ContasReceberView, { ...props([{}]), filtros: { ...props([]).filtros, status: "PARCIAL,PAGO" } } as any));
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=status]"));
    expect($$("[data-chip-status][aria-pressed=true]").map((c) => c.getAttribute("data-chip-status"))).toEqual(["PARCIAL", "PAGO"]);
  });

  it("gaveta: recebido × em aberto, parcelas (a atual marcada; a irmã abre na mesma gaveta) e recebimentos", async () => {
    const detalhe = (id: string, n: number) => ({
      id, numero: `CR-2026-0042/${n}`, descricao: `Instalação — parcela ${n}/3`, valor: 333.33, status: "A_RECEBER",
      dataVencimento: "2026-12-10T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-11-01T12:00:00.000Z",
      formaPagamento: "PIX", banco: null, observacao: null, canceladaEm: null, motivoCancelamento: null, categoria: null, categoriaFinanceira: null,
      centroCusto: null, contaBancaria: null, cliente: { id: "c1", nome: "Hospital", cpfCnpj: null }, origem: "MANUAL",
      medicao: null, orcamento: null, contrato: null, ordens: [], itens: [], boleto: null, notas: [], eventos: [],
      valorRecebido: n === 2 ? 100 : 0, saldo: n === 2 ? 233.33 : 333.33,
      recebimentos: n === 2 ? [{ id: "rc1", valor: 100, data: "2026-11-10T00:00:00.000Z", formaPagamento: "PIX", origem: "MANUAL", observacao: null, contaBancaria: "Inter PJ", usuario: "Ana" }] : [],
      parcelaNumero: n, parcelaTotal: 3, lancamentoId: "l1", lancamento: { id: "l1", numero: "CR-2026-0042", valor: 1000 },
      parcelas: [1, 2, 3].map((k) => ({ id: `p${k}`, numero: `CR-2026-0042/${k}`, valor: k === 1 ? 333.34 : 333.33, status: "A_RECEBER", dataVencimento: `2026-1${k}-10T00:00:00.000Z`.replace("2026-13", "2027-01"), parcelaNumero: k, parcelaTotal: 3, boletoStatus: null, valorRecebido: 0, saldo: 0 })),
    });
    respostas["GET /api/contas-receber/p2"] = { status: 200, corpo: detalhe("p2", 2) };
    respostas["GET /api/contas-receber/p3"] = { status: 200, corpo: detalhe("p3", 3) };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, { ...props([{ id: "p2" }]), filtros: { ...props([]).filtros, conta: "p2" } } as any));
    // PR A: o quadro "Valor em aberto (R$)" × "Valor recebido (R$)" embaixo da tabela do recebimento
    expect(txt($("[data-total-recebido]"))).toBe("Valor recebido (R$)100,00");
    expect(txt($("[data-total-aberto]"))).toBe("Valor em aberto (R$)233,33");
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da parcela 2/3");
    expect(txt($("[data-detalhe-parcelas]")?.closest("section")?.querySelector("h3") ?? null)).toMatch(/^Parcelas de CR-2026-0042 · total R\$\s?1\.000,00$/);
    expect($("[data-parcela-detalhe='2']")!.getAttribute("aria-current")).toBe("true");
    expect($("[data-parcela-detalhe='2'] button")).toBeNull();
    const rc1 = $("[data-recebimento=rc1]")!;
    expect([...rc1.querySelectorAll("[role=cell]")].slice(0, 4).map((c) => txt(c.lastElementChild))).toEqual(["10/12/2026", "PIX", "Inter PJ", "100,00"]);
    expect(txt(rc1.querySelector("[data-detalhe-situacao]"))).toBe("em 10/11/2026 · Informado à mão · Ana");
    await clicar($("[data-parcela-detalhe='3'] button"));
    expect(chamadas.some((c) => c.url === "/api/contas-receber/p3")).toBe(true);
    expect($("[data-detalhes-conta=p3]")).not.toBeNull();
  });
});

describe("Nova receita e Faturar", () => {
  it("Nova receita: Parcelamento À vista, 1x … 48x; o vencimento sugerido acompanha a competência; 3x mostra o 1º vencimento, o intervalo e as parcelas", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    await montar(createElement(FormLancamento, { tipo: "receita" }));
    const parcelamento = $<HTMLSelectElement>("[data-parcelamento]")!;
    expect([...parcelamento.options].map((o) => o.textContent).slice(0, 3)).toEqual(["À vista", "1x", "2x"]);
    expect(parcelamento.options).toHaveLength(49);
    // Competência hoje (15/11/2026); à vista vence no mesmo dia
    expect($<HTMLInputElement>('input[aria-label="Data de competência"]')!.value).toBe("15/11/2026");
    expect($<HTMLInputElement>('input[aria-label="Vencimento"]')!.value).toBe("15/11/2026");
    expect($("[data-intervalo]")).toBeNull();
    expect($("[data-parcelas-recolhidas]")).toBeNull();
    // Parcelado: competência + 30 dias, intervalo e "Parcelas (3)"
    await escolher(parcelamento, "3");
    expect($<HTMLInputElement>('input[aria-label="Primeiro vencimento"]')!.value).toBe("15/12/2026");
    expect($("[data-intervalo]")).not.toBeNull();
    expect(txt($("[data-parcelas-recolhidas] summary"))).toBe("Parcelas (3)");
    expect(txt($("[data-parcelar-sem-valor]"))).toBe("Informe o valor e o 1º vencimento para ver as parcelas.");
    await digitar($("[data-input-dinheiro]"), "900,01");
    expect($$("[data-parcela-plano]").map((l) => txt(l.querySelector("td")))).toEqual(["1/3", "2/3", "3/3"]);
    expect($$('input[aria-label^="Vencimento da parcela"]').map((i) => (i as HTMLInputElement).value)).toEqual(["15/12/2026", "15/01/2027", "15/02/2027"]);
    // A cada N dias
    await escolher($('select[aria-label="Intervalo entre parcelas"]'), "DIAS");
    await digitar($("[data-intervalo-dias]"), "10");
    expect($$('input[aria-label^="Vencimento da parcela"]').map((i) => (i as HTMLInputElement).value)).toEqual(["15/12/2026", "25/12/2026", "04/01/2027"]);
    // A competência muda: o 1º vencimento acompanha (ninguém mexeu nele)
    await digitar($('input[aria-label="Data de competência"]'), "01/12/2026");
    expect($<HTMLInputElement>('input[aria-label="Primeiro vencimento"]')!.value).toBe("31/12/2026");
  });

  it("Nova receita: Salvar sem o obrigatório marca os campos e não envia; NSU só com a caixa marcada", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    await montar(createElement(FormLancamento, { tipo: "receita", contaPadraoId: "cb1" }));
    expect($('[data-campo-nome="nsu"]')).toBeNull();
    await clicar($("[data-informar-nsu] input"));
    expect($('[data-campo-nome="nsu"] input')).not.toBeNull();
    await clicar($("[data-salvar]"));
    expect(enviados("POST")).toHaveLength(0);
    const comErro = $$("[data-campo-com-erro]").map((c) => c.getAttribute("data-campo-nome"));
    expect(comErro).toEqual(expect.arrayContaining(["clienteId", "descricao", "valor", "categoriaId", "nsu"]));
    expect(comErro).not.toContain("dataCompetencia");
    expect(txt($('[data-campo-nome="valor"] [data-erro-campo]'))).toBe("Informe um valor maior que zero.");
    // Rodapé: Voltar e Salvar ▾ (clonar, nova em branco)
    await clicar($("[data-salvar-mais]"));
    expect($$("[data-menu-acoes] [role=menuitem]").map(txt)).toEqual(["Salvar e clonar", "Salvar e nova em branco"]);
  });

  it("Clonar o lançamento parcelado: abre com o total e com os mesmos vencimentos e valores", async () => {
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    const parcelas = [{ vencimento: "2026-12-10", valor: 400 }, { vencimento: "2027-01-20", valor: 350 }, { vencimento: "2027-02-10", valor: 250 }];
    await montar(createElement(FormLancamento, { tipo: "receita", contaPadraoId: "cb1", copia: {
      contraparteId: "c1", competencia: "2026-11-10", descricao: "Troca do chiller", valor: 1000, categoriaId: null, centroCustoId: null, codigoReferencia: null,
      vencimento: "2026-12-10", forma: null, contaBancariaId: "cb1", observacao: null, parcelas,
    } }));
    const campos = $$("[data-parcelas-recolhidas] input").map((x) => (x as HTMLInputElement).value);
    for (const v of ["400,00", "350,00", "250,00"]) expect(campos).toContain(v);
  });

  it("Nova receita: salvar em 2x manda competência, código e parcelas; \"Salvar e nova em branco\" fica na tela e limpa", async () => {
    respostas["GET /api/cadastros/categorias-financeiras"] = { status: 200, corpo: [{ id: "cat1", nome: "Serviços avulsos", cor: "#0E7490", ativo: true }] };
    const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
    const preencher = async () => {
      await montar(createElement(FormLancamento, { tipo: "receita", contaPadraoId: "cb1" }));
      await act(async () => { $<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')!.focus(); });
      await esperar();
      await clicar($$("[role=option]").find((o) => txt(o).includes("Hospital Santa Luzia")) ?? null);
      await digitar($('[data-campo-nome="descricao"] input'), "Manutenção corretiva");
      await digitar($("[data-input-dinheiro]"), "1500");
      await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
      await clicar($('[data-opcao="cat1"]'));
      await digitar($('[data-campo-nome="codigoReferencia"] input'), "PC-4471");
    };
    await preencher();
    await escolher($("[data-parcelamento]"), "2");
    await clicar($("[data-salvar]"));
    const corpo = enviados("POST")[0].corpo;
    expect(corpo).toMatchObject({
      clienteId: "c1", dataCompetencia: "2026-11-15", descricao: "Manutenção corretiva", valor: 1500, categoriaId: "cat1",
      codigoReferencia: "PC-4471", dataVencimento: "2026-12-15", contaBancariaId: "cb1", nsu: null,
      parcelas: [{ vencimento: "2026-12-15", valor: 750 }, { vencimento: "2027-01-15", valor: 750 }],
    });
    expect(avisos.toast).toHaveBeenCalledWith("2 parcelas criadas.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber");

    // Salvo, a tela sai: a outra receita é numa abertura nova
    nav.push.mockClear(); avisos.toast.mockClear();
    await preencher();
    await clicar($("[data-salvar-mais]"));
    await clicar($('[data-menu-acoes] [data-item="salvar-nova"]'));
    const segunda = enviados("POST")[1].corpo;
    expect(segunda.parcelas).toBeUndefined();
    expect(segunda.dataVencimento).toBe("2026-11-15");
    expect(avisos.toast).toHaveBeenCalledWith("Receita criada.");
    expect(nav.push).not.toHaveBeenCalled();
    expect($<HTMLInputElement>('[data-campo-nome="descricao"] input')!.value).toBe("");
    expect($<HTMLInputElement>("[data-input-dinheiro]")!.value).toBe("");
    expect($<HTMLSelectElement>("[data-parcelamento]")!.value).toBe("AVISTA");
  });

  it("Faturar: à vista não manda corpo; em 3× a confirmação diz e o corpo leva a quantidade; aviso do servidor vira toast informativo", async () => {
    const { BotaoFaturar } = await import("@/components/faturamento/botao-faturar");
    respostas["POST /api/orcamentos/"] = { status: 201, corpo: { id: "m9", numero: "MED-2026-0012", rotulo: "Fatura 2026-0012", jaExistia: false, parcelas: 3 } };
    await montar(createElement(BotaoFaturar, { url: "/api/orcamentos/orc1/faturar", origem: "orçamento", fatura: null, valor: 3000, itens: 1, podeFaturar: true, podeVer: true }));
    expect(txt($("[data-faturar-parcelas] option"))).toBe("À vista");
    await escolher($("[data-faturar-parcelas]"), "3");
    await clicar($("[data-faturar]"));
    expect((avisos.confirmar.mock.calls[0][0] as any).mensagem).toMatch(/, em 3 parcelas mensais \(a 1ª no vencimento da fatura\)\.$/);
    expect(enviados("POST")[0].corpo).toEqual({ parcelamento: { quantidade: 3 } });
    expect(avisos.toast).toHaveBeenCalledWith("Fatura 2026-0012 criada em 3 parcelas.", "sucesso");

    avisos.toast.mockClear(); chamadas.length = 0;
    respostas["POST /api/orcamentos/"] = { status: 201, corpo: { id: "m9", numero: "MED-2026-0012", rotulo: "Fatura 2026-0012", jaExistia: false } };
    await montar(createElement(BotaoFaturar, { url: "/api/orcamentos/orc1/faturar", origem: "orçamento", fatura: null, valor: 3000, itens: 1, podeFaturar: true, podeVer: true }));
    await clicar($("[data-faturar]"));
    expect(enviados("POST")[0].corpo).toBeNull();
    expect(avisos.toast).toHaveBeenCalledWith("Fatura 2026-0012 criada.", "sucesso");
    avisos.toast.mockClear(); chamadas.length = 0;
    await montar(createElement(BotaoFaturar, { url: "/api/orcamentos/orc1/faturar", origem: "orçamento", fatura: null, valor: 3000, itens: 1, podeFaturar: true, podeVer: true }));
    respostas["POST /api/orcamentos/"] = { status: 201, corpo: { id: "m9", numero: "MED-2026-0012", rotulo: "Fatura 2026-0012", jaExistia: false, avisoParcelas: "Fatura criada sem parcelar: X" } };
    await escolher($("[data-faturar-parcelas]"), "2");
    await clicar($("[data-faturar]"));
    expect(avisos.toast).toHaveBeenCalledWith("Fatura criada sem parcelar: X", "info");
  });

  it("vínculo do outro lado: 'Parcela 2/3: CR-…/2' com o que entrou e o que falta", async () => {
    const { ContasReceberVinculadas } = await import("@/components/financeiro/contas-receber-vinculadas");
    await montar(createElement(ContasReceberVinculadas, { podeAbrir: true, contas: [
      { id: "p2", numero: "CR-2026-0042/2", valor: 500, status: "A_RECEBER", dataVencimento: "2026-12-10T00:00:00.000Z", valorRecebido: 200, parcelaNumero: 2, parcelaTotal: 3 },
    ] }));
    expect(txt($("[data-conta-vinculada=p2] p"))).toMatch(/^Parcela 2\/3: CR-2026-0042\/2 \(R\$\s?500,00 · A vencer · recebido R\$\s?200,00, falta R\$\s?300,00\)$/);
  });
});
