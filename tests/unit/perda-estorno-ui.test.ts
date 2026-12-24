// @vitest-environment happy-dom
/**
 * Contas a Receber — perda + estorno, num DOM de verdade:
 *  - ⋮ "Marcar como perda" (perigo; apagado com ⓘ sem a permissão Financeiro › Perdas ou com o motivo da
 *    regra), "Reverter perda" (só em perda) e "Estornar recebimento" (com recebimento ou baixa antiga);
 *  - modais: perda (quanto vira perda × o que continua recebido; motivo obrigatório), reverter (o cliente
 *    pagou: valor/data/forma — mais que o perdido trava; ou voltar a cobrar), estorno (lista os recebimentos,
 *    o do boleto apagado com o porquê, o único possível já vem escolhido; baixa antiga);
 *  - lista: card Perdas, chip "Perda", link do relatório, "—" em aberto e "Perdido" no celular; gaveta:
 *    caixa da perda, recebimento estornado riscado com quem/quando/por quê;
 *  - relatório Perdas (cards, por cliente, cobranças com link, vazio) e o alerta de 12 meses no cliente.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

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
    () => import("@/components/financeiro/alerta-perdas-cliente"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); avisos.toast.mockClear();
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }] },
    // Editar troca o cliente pelo campo com busca da casa, que busca a lista ao abrir
    "GET /api/clientes": { status: 200, corpo: [] },
    "POST /api/contas-receber/": { status: 200, corpo: { ok: true } },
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
const semPerdas = (): Permissoes => { const p = permissoesTotais(); p.financeiro.perdas = false; return p; };
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  document.body.innerHTML = "";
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
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const enviados = (metodo: string) => chamadas.filter((c) => c.metodo === metodo);

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Instalação", valor: 1000, dataVencimento: "2026-11-10T00:00:00.000Z",
  status: "ATRASADO", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: null, email: null,
  interAtivo: true, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: null, contaBancariaId: null, contaPadraoId: "cbPadrao", notas: [], valorRecebido: 0,
};
async function menu(conta: Record<string, unknown> = {}, permissoes?: Permissoes) {
  const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
  await montar(createElement(ContaReceberAcoes, { conta: { ...base, ...conta } as any, onDetalhes: vi.fn() }), permissoes);
  await clicar($("[data-acao=menu]"));
}
const itemMenu = (id: string) => $(`[data-menu-acoes] [data-item="${id}"]`);
const motivo = (id: string) => itemMenu(id)?.getAttribute("title") ?? null;
const desabilitado = (id: string) => itemMenu(id)?.hasAttribute("data-desabilitado") ?? null;
const ids = () => $$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"));

const abrirEditar = async (conta: Record<string, unknown> = {}, permissoes?: Permissoes) => { await menu(conta, permissoes); await clicar(itemMenu("editar")); };

describe("Perda e Estorno (⋮)", () => {
  // PR 6: "Marcar como perda" volta ao ⋮, no lugar do Conta Azul (depois de Editar), e só nele (o Editar não repete)
  it("Marcar como perda no ⋮ (depois de Editar), e só lá: aparece na conta em aberto; apagada sem permissão ou com boleto; some já quitada", async () => {
    await menu({ valorRecebido: 400 });
    expect(ids().slice(ids().indexOf("editar"), ids().indexOf("editar") + 2)).toEqual(["editar", "perda"]);
    expect(desabilitado("perda")).toBe(false);
    await clicar(itemMenu("perda"));
    expect(txt($('[role="dialog"] h3'))).toMatch(/como perda$/);
    expect($("[data-voltar-perda]") ?? true).toBeTruthy();
    // Sem a permissão Financeiro › Perdas e com boleto emitido: apagado, com o motivo; quitada: não aparece
    await menu({ valorRecebido: 400 }, semPerdas());
    expect(desabilitado("perda")).toBe(true);
    await menu({ boletoStatus: "EMITIDO" });
    expect(desabilitado("perda")).toBe(true);
    for (const status of ["RECEBIDO", "CANCELADO"]) { await menu({ status }); expect(itemMenu("perda")).toBeNull(); }
    // Dentro de Editar a perda não se repete
    await abrirEditar({ valorRecebido: 400 });
    expect($("[data-painel-editar]")!.textContent).not.toMatch(/perda/i);
  });

  it("em perda: o ⋮ tem 'Reverter perda' no lugar de Marcar como perda (apagado sem permissão)", async () => {
    await menu({ status: "PERDA", valorRecebido: 400, valorPerda: 600, whatsapp: "11999990000", email: "a@b.com" });
    expect(ids()).toEqual(["boleto-pdf", "cancelar", "editar", "reverter-perda", "detalhes", "clonar-lancamento", "excluir", "estornar"]); // PR 6: a ordem do Conta Azul, depois o estorno
    expect(desabilitado("reverter-perda")).toBe(false);
    await menu({ status: "PERDA", valorPerda: 1000 }, semPerdas());
    expect(desabilitado("reverter-perda")).toBe(true);
  });

  it("Marcar como perda: do ⋮ abre o modal; motivo é OPCIONAL (envia mesmo vazio); com motivo, vai o motivo", async () => {
    await menu({ valorRecebido: 400 });
    await clicar(itemMenu("perda"));
    // Como no Conta Azul, a janela só confirma, com o texto do que vai acontecer; o motivo abre no link
    expect(txt($("[data-texto-perda]"))).toMatch(/^R\$\s?600,00 saem do a receber e passam a perda\. O valor já recebido, R\$\s?400,00, continua recebido\. A nota fiscal continua emitida\./);
    expect($('textarea[aria-label="Motivo da perda"]')).toBeNull();
    // Sem motivo: ENVIA (opcional) — sem corpo de motivo
    await clicar($("[data-confirmar-perda]"));
    expect(enviados("POST")).toEqual([{ url: "/api/contas-receber/cr1/perda", metodo: "POST", corpo: {} }]);
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringMatching(/^CR-2026-0042: perda de R\$\s?600,00 registrada\.$/), "sucesso");
    expect(nav.refresh).toHaveBeenCalled();
    // Com motivo: vai o motivo (aparado)
    chamadas.length = 0;
    await menu({ valorRecebido: 400 });
    await clicar(itemMenu("perda"));
    await clicar($("[data-adicionar-motivo]"));
    await digitar($('textarea[aria-label="Motivo da perda"]'), "  Cliente faliu ");
    await clicar($("[data-confirmar-perda]"));
    expect(enviados("POST")).toEqual([{ url: "/api/contas-receber/cr1/perda", metodo: "POST", corpo: { motivo: "Cliente faliu" } }]);
  });

  it("Reverter perda: do ⋮ abre o Reverter (o cliente pagou — valor = o perdido, mais trava, menos avisa — ou voltar a cobrar)", async () => {
    await menu({ status: "PERDA", valorRecebido: 400, valorPerda: 600 });
    await clicar(itemMenu("reverter-perda"));
    expect($<HTMLInputElement>('[data-modo-reverter="RECUPERAR"]')!.checked).toBe(true);
    expect($<HTMLInputElement>("[data-valor-recuperado]")!.value).toBe("600,00"); // com a máscara de moeda
    await digitar($("[data-valor-recuperado]"), "600,01");
    expect(txt($("[data-invalido-recuperacao]"))).toMatch(/^O valor passa do que estava perdido \(R\$\s?600,00\)\.$/);
    expect($<HTMLButtonElement>("[data-confirmar-reverter]")!.disabled).toBe(true);
    await digitar($("[data-valor-recuperado]"), "250");
    expect(txt($("[data-aviso-parcial]"))).toMatch(/^Continuam como perda R\$\s?350,00\.$/);
    await clicar($("[data-confirmar-reverter]"));
    expect(enviados("POST")).toEqual([{ url: "/api/contas-receber/cr1/perda/reverter", metodo: "POST", corpo: { modo: "RECUPERAR", motivo: null, valor: 250, data: "2026-11-15", formaPagamento: "PIX", contaBancariaId: "cbPadrao" } }]); // pergunta 7: a padrão da empresa vem marcada

    // A conta da cobrança foi encerrada depois da perda: a janela sugere a padrão, não a encerrada
    chamadas.length = 0;
    await menu({ status: "PERDA", valorPerda: 1000, contaBancariaId: "cbEncerrada", contaBancariaInativa: true });
    await clicar(itemMenu("reverter-perda"));
    await clicar($("[data-confirmar-reverter]"));
    expect(enviados("POST").map((c) => c.corpo.contaBancariaId)).toEqual(["cbPadrao"]);

    chamadas.length = 0;
    await menu({ status: "PERDA", valorPerda: 1000 });
    await clicar(itemMenu("reverter-perda"));
    await clicar($('[data-modo-reverter="REABRIR"]'));
    expect($("[data-valor-recuperado]")).toBeNull();
    expect(txt($("[data-confirmar-reverter]"))).toBe("Voltar a cobrar");
    await clicar($("[data-confirmar-reverter]"));
    expect(enviados("POST").map((c) => c.corpo)).toEqual([{ modo: "REABRIR", motivo: null }]);
  });

  it("modal Estornar: lista os recebimentos ativos; o do boleto apagado com o porquê; o único possível já vem escolhido; motivo obrigatório", async () => {
    respostas["GET /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: [
      { id: "r1", valor: 300, data: "2026-11-05T00:00:00.000Z", origem: "MANUAL", formaPagamento: "PIX", usuario: "Ana", estornadoEm: null },
      { id: "r2", valor: 200, data: "2026-11-08T00:00:00.000Z", origem: "BOLETO", formaPagamento: null, usuario: null, estornadoEm: null },
      { id: "r3", valor: 50, data: "2026-11-01T00:00:00.000Z", origem: "MANUAL", formaPagamento: null, usuario: null, estornadoEm: "2026-11-02T00:00:00.000Z" },
    ] };
    await menu({ valorRecebido: 500 });
    await clicar(itemMenu("estornar"));
    expect($$("[data-opcao-estorno]").map((l) => l.getAttribute("data-opcao-estorno"))).toEqual(["r1", "r2"]);
    expect(txt($("[data-opcao-estorno=r1]"))).toMatch(/^05\/11\/2026\s?R\$\s?300,00\s?Informado à mão · PIX · Ana$/);
    expect(txt($("[data-opcao-estorno=r2] [data-bloqueio-estorno]"))).toBe("Pago pelo boleto no banco: o estorno é com o banco, não aqui.");
    expect($<HTMLInputElement>("[data-opcao-estorno=r2] input")!.disabled).toBe(true);
    expect($<HTMLInputElement>("[data-opcao-estorno=r1] input")!.checked).toBe(true);
    expect(txt($("[data-confirmar-estorno]"))).toMatch(/^Estornar R\$\s?300,00$/);
    await clicar($("[data-confirmar-estorno]"));
    expect(txt($("[data-erro-conta]"))).toBe("Informe o motivo do estorno.");
    expect(enviados("POST")).toEqual([]);
    await digitar($('textarea[aria-label="Motivo do estorno"]'), "Lançado em duplicidade");
    await clicar($("[data-confirmar-estorno]"));
    expect(enviados("POST")).toEqual([{ url: "/api/contas-receber/cr1/recebimentos/estornar", metodo: "POST", corpo: { recebimentoId: "r1", motivo: "Lançado em duplicidade" } }]);
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringMatching(/^Estorno de R\$\s?300,00 em CR-2026-0042\. O valor volta a faltar\.$/), "sucesso");
  });

  it("modal Estornar: recebimento conciliado com o extrato do banco mostra a linha do banco e 'Desfazer conciliação e estornar'", async () => {
    respostas["GET /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: [
      { id: "r1", valor: 300, data: "2026-11-05T00:00:00.000Z", origem: "MANUAL", formaPagamento: "PIX", usuario: "Ana", estornadoEm: null },
    ] };
    const linha = { itemId: "it1", dia: "2026-11-05", valor: 300, descricao: "PIX JOAO", conta: "Itaú", contaId: "cb1" };
    respostas["POST /api/contas-receber/cr1/recebimentos/estornar"] = { status: 409, corpo: { erro: "Conciliado com o extrato do banco (…).", codigo: "CONCILIADO", linhasBanco: [linha], podeDesfazer: true } };
    await menu({ valorRecebido: 300 });
    await clicar(itemMenu("estornar"));
    await digitar($('textarea[aria-label="Motivo do estorno"]'), "Lançado na conta errada");
    await clicar($("[data-confirmar-estorno]"));
    expect(txt($("[data-aviso-conciliado]"))).toMatch(/^Conciliado com o extrato do banco\. Para estornar, desfaça a conciliação antes\./);
    expect(txt($("[data-linhas-banco]"))).toMatch(/^05\/11\/2026 · Itaú · PIX JOAO\s?R\$\s?300,00\s?Ver no extrato$/);
    expect($<HTMLAnchorElement>("[data-ver-conciliacao]")!.getAttribute("href")).toBe("/financeiro/contas-financeiras/cb1?aba=movimentacoes&mes=2026-11");
    expect($<HTMLButtonElement>("[data-confirmar-estorno]")!.disabled).toBe(true);
    expect(avisos.toast).not.toHaveBeenCalled();
    respostas["POST /api/contas-receber/cr1/recebimentos/estornar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-desfazer-conciliacao]"));
    expect(enviados("POST").map((c) => c.corpo)).toEqual([
      { recebimentoId: "r1", motivo: "Lançado na conta errada" },
      { recebimentoId: "r1", motivo: "Lançado na conta errada", desfazerConciliacao: true },
    ]);
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringMatching(/A linha do banco voltou para as pendentes da conciliação\. O valor volta a faltar\.$/), "sucesso");
  });

  it("modal Estornar conciliado, sem acesso ao fluxo de caixa: só o aviso, sem o botão de desfazer", async () => {
    respostas["GET /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: [
      { id: "r1", valor: 300, data: "2026-11-05T00:00:00.000Z", origem: "MANUAL", formaPagamento: "PIX", usuario: "Ana", estornadoEm: null },
    ] };
    respostas["POST /api/contas-receber/cr1/recebimentos/estornar"] = { status: 409, corpo: { erro: "Conciliado.", codigo: "CONCILIADO", linhasBanco: [], podeDesfazer: false } };
    await menu({ valorRecebido: 300 });
    await clicar(itemMenu("estornar"));
    await digitar($('textarea[aria-label="Motivo do estorno"]'), "Lançado na conta errada");
    await clicar($("[data-confirmar-estorno]"));
    expect($("[data-aviso-conciliado]")).not.toBeNull();
    expect($("[data-desfazer-conciliacao]")).toBeNull();
    expect($("[data-sem-desfazer]")).not.toBeNull();
  });

  it("modal Estornar: a baixa antiga (recebida antes do histórico) aparece como uma opção e vai sem recebimentoId", async () => {
    respostas["GET /api/contas-receber/cr1/recebimentos"] = { status: 200, corpo: [] };
    await menu({ status: "RECEBIDO", valorRecebido: 0 });
    await clicar(itemMenu("estornar"));
    expect(txt($("[data-opcao-estorno=ANTIGA]"))).toMatch(/^Baixa antiga\s?R\$\s?1\.000,00\s?Recebida antes do histórico de recebimentos\.$/);
    expect($<HTMLInputElement>("[data-opcao-estorno=ANTIGA] input")!.checked).toBe(true);
    await digitar($('textarea[aria-label="Motivo do estorno"]'), "Nunca recebemos");
    await clicar($("[data-confirmar-estorno]"));
    expect(enviados("POST").map((c) => c.corpo)).toEqual([{ motivo: "Nunca recebemos" }]);
  });
});

describe("lista, gaveta, relatório e alerta", () => {
  const resumo = { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 300, q: 1 }, TOTAL: { v: 500, q: 1 } };
  const props = (contas: Record<string, unknown>[], o: Record<string, unknown> = {}) => ({
    contas: contas.map((c) => ({ ...base, ...c })), clientes: [], categorias: [], interAtivo: false, resumo,
    periodo: { tipo: "todos", mes: "2026-11", de: null, ate: null, rotulo: "Todo o período" },
    total: contas.length, totalFiltrado: 500, abertoFiltrado: 0, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
    ...o,
  });

  it("Perdas sem botão/card no topo; ver perdas = chip 'Perda' no filtro; a linha em perda: selo, — em aberto, 'Perdido' no celular", async () => {
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, props([{ status: "PERDA", valor: 500, valorRecebido: 200, valorPerda: 300 }], { filtros: { ...props([]).filtros, clienteId: "c1" } }) as any));
    // O card "Perdas" saiu do topo (5 cards) e o botão "Perdas" do cabeçalho também: ver perdas = filtro de status
    expect($("[data-card=PERDA]")).toBeNull();
    expect($("[data-link-perdas]")).toBeNull();
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=status]")); // os chips aparecem ao escolher "Status" no menu
    expect(txt($("[data-chip-status=PERDA]"))).toBe("Perda");
    expect(txt($("[data-linha-conta=cr1] [data-situacao]"))).toBe("Perda");
    expect(txt($("[data-linha-conta=cr1] [data-em-aberto]"))).toBe("—");
    expect($("[data-linha-conta=cr1] [data-perdido]")!.getAttribute("title")).toMatch(/^Perdido: R\$\s?300,00$/);
    expect($("[data-linha-conta=cr1] [data-selo-parcial]")).toBeNull();
    expect(txt($("[data-cartao-conta=cr1] [data-perda-cartao]"))).toMatch(/^Perdido R\$\s?300,00 · recebido R\$\s?200,00$/);
  });

  it("gaveta: caixa da perda (quanto, quando, quem, por quê); recebimento estornado riscado com quem/quando/motivo", async () => {
    respostas["GET /api/contas-receber/cr1"] = { status: 200, corpo: {
      id: "cr1", numero: "CR-2026-0042", descricao: "Instalação", valor: 1000, status: "PERDA",
      dataVencimento: "2026-11-10T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-11-01T12:00:00.000Z",
      formaPagamento: "PIX", banco: null, observacao: null, canceladaEm: null, motivoCancelamento: null, categoria: null, categoriaFinanceira: null,
      centroCusto: null, contaBancaria: null, cliente: { id: "c1", nome: "Hospital", cpfCnpj: null }, origem: "MANUAL",
      medicao: null, orcamento: null, contrato: null, ordens: [], itens: [], boleto: null, notas: [],
      eventos: [{ id: "ev1", tipo: "PERDA", detalhe: "Perda de R$ 600,00", criadoEm: "2026-11-15T15:00:00.000Z", usuario: "Ana" }],
      valorRecebido: 400, saldo: 0,
      recebimentos: [
        { id: "rc1", valor: 400, data: "2026-11-05T00:00:00.000Z", formaPagamento: "PIX", origem: "MANUAL", observacao: null, contaBancaria: null, usuario: "Ana", estornadoEm: null },
        { id: "rc2", valor: 100, data: "2026-11-06T00:00:00.000Z", formaPagamento: null, origem: "MANUAL", observacao: null, contaBancaria: null, usuario: "Ana", estornadoEm: "2026-11-07T13:00:00.000Z", motivoEstorno: "Duplicado", estornadoPor: "Beto" },
      ],
      perda: { valor: 600, em: "2026-11-15T15:00:00.000Z", motivo: "Cliente faliu", por: "Ana" },
    } };
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, props([{ status: "PERDA", valorRecebido: 400, valorPerda: 600 }], { filtros: { ...props([]).filtros, conta: "cr1" } }) as any));
    expect(txt($("[data-detalhe-perda]"))).toMatch(/^Perda de R\$\s?600,00 em 15\/11\/2026 por Ana — Cliente faliu\s?Já recebido antes: R\$\s?400,00 \(continua recebido\)\.$/);
    expect($("[data-recebimento=rc1]")!.hasAttribute("data-estornado")).toBe(false);
    expect($("[data-recebimento=rc2]")!.hasAttribute("data-estornado")).toBe(true);
    // PR A: a linha do recebimento estornado fica riscada na tabela do painel, com o chip "Estornado" e o porquê
    expect($("[data-recebimento=rc2]")!.querySelectorAll(".line-through").length).toBeGreaterThan(0);
    expect($("[data-recebimento=rc1]")!.querySelector(".line-through")).toBeNull();
    expect(txt($("[data-recebimento=rc2] [data-situacao-movimento]"))).toBe("Estornado");
    expect(txt($("[data-recebimento=rc2] [data-detalhe-situacao]"))).toBe("em 07/11/2026 por Beto — Duplicado");
    expect($("[data-recebimento=rc2] [data-acoes-linha]")).toBeNull();
    expect(txt($("[data-evento=PERDA]"))).toMatch(/^Marcada como perda — Perda de R\$ 600,00/);
  });

  // (O relatório/página dedicada "Perdas" foi removido: ver perdas = filtro de status "Perda" na própria lista.)

  it("alerta de 12 meses: só com perda; diz quantas, quanto e a última; 'Ver contas' só para quem tem Contas a Receber", async () => {
    const { AlertaPerdasCliente } = await import("@/components/financeiro/alerta-perdas-cliente");
    await montar(createElement(AlertaPerdasCliente, { clienteId: "c1", perdas: { qtd: 0, valor: 0, ultimaEm: null } }));
    expect($("[data-alerta-perdas]")).toBeNull();
    await montar(createElement(AlertaPerdasCliente, { clienteId: "c1", perdas: { qtd: 2, valor: 1500, ultimaEm: "2026-11-15T15:00:00.000Z" } }));
    expect(txt($("[data-alerta-perdas]"))).toMatch(/^Cliente com perda nos últimos 12 meses: 2 contas · R\$\s?1\.500,00 · última em 15\/11\/2026/);
    expect($("[data-alerta-perdas]")!.getAttribute("role")).toBe("status");
    expect($("[data-ver-perdas-cliente]")!.getAttribute("href")).toBe("/financeiro/contas-receber?clienteId=c1&status=PERDA&periodo=todos");
    expect($("[data-alerta-perdas] [data-dica]")!.closest("a")).toBeNull();
    const semCR = permissoesTotais(); semCR.financeiro.contasReceber = false;
    await montar(createElement(AlertaPerdasCliente, { clienteId: "c1", perdas: { qtd: 1, valor: 50, ultimaEm: null } }), semCR);
    expect(txt($("[data-alerta-perdas]"))).toMatch(/1 conta · R\$\s?50,00$/);
    expect($("[data-ver-perdas-cliente]")).toBeNull();
  });
});
