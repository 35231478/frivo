// @vitest-environment happy-dom
/**
 * Repetir lançamento na tela (PR 4; docs/contas-receber/proposta.md, 1.4), num DOM de verdade:
 *  - Nova receita: "Repetir lançamento?" acima de Condição de pagamento; ligar tira o Parcelamento, troca o rótulo do
 *    valor para "Valor de cada ocorrência" e mostra "Configurações de repetição" e "Recorrências previstas (N)";
 *  - Salvar manda a repetição (sem parcelas), avisa "12 receitas criadas." e guarda a configuração nas usadas por último;
 *  - "Personalizar…": repetir a cada N (dia, semana, mês, ano) e término após N ocorrências, com a conferência de 2 a 120;
 *  - despesa: a chave aparece também (o contas a pagar ligou no P4);
 *  - Editar e Cancelar a ocorrência com próximas em aberto perguntam o alcance e mandam `alcance`; sem próximas, não.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const CATEGORIAS = [{ id: "serv", nome: "Serviços avulsos", cor: "#0E7490", ativo: true, tipo: "RECEITA" }];
const respostas: Record<string, { status: number; corpo: unknown }> = {
  "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
  "GET /api/cadastros/centros-custo": { status: 200, corpo: [{ id: "manut", nome: "Manutenção", ativo: true }] },
  "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: CATEGORIAS },
  "GET /api/escolha-cadastro?papel=cliente": { status: 200, corpo: [{ valor: "c1", nome: "Hospital Santa Luzia", tipo: "Cliente", falta: false }] },
  "GET /api/clientes": { status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Luzia" }] },
  "POST /api/contas-receber": { status: 201, corpo: { recorrenciaId: "r1", ocorrencias: 12, contas: [] } },
  "PUT /api/contas-receber/": { status: 200, corpo: { ok: true, proximas: 9 } },
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/financeiro/lancamento/form-lancamento"),
    () => import("@/components/financeiro/conta-receber-acoes"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  window.localStorage.clear();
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
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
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
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const escolherEm = async (escopo: string, id: string) => { await clicar($(`${escopo} [data-busca-select]`)); await clicar($(`[data-opcao="${id}"]`)); };
const posts = () => chamadas.filter((c) => c.metodo === "POST");
const puts = () => chamadas.filter((c) => c.metodo === "PUT");
const rotuloDoValor = () => txt($('[data-campo-nome="valor"] label'));

async function novoLancamento(tipo: "receita" | "despesa" = "receita") {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, { tipo, contaPadraoId: "cb1" }));
}
async function preencherReceita() {
  await act(async () => { $<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')!.focus(); });
  await esperar();
  await clicar($$("[role=option]").find((o) => txt(o).includes("Hospital Santa Luzia")) ?? null);
  await digitar($('[data-campo-nome="descricao"] input'), "Locação do chiller");
  await digitar($("[data-input-dinheiro]"), "1200");
  await escolherEm('[data-campo-nome="categoriaId"]', "serv");
}
const ligar = () => clicar($('[data-chave-repetir] [role="switch"]'));

describe("Nova receita: Repetir lançamento?", () => {
  it("fica no alto do cartão, logo acima do título Condição de pagamento (a11); ligar troca o Parcelamento pelas Configurações de repetição", async () => {
    await novoLancamento();
    const chave = $("[data-chave-repetir]")!;
    expect(txt(chave)).toContain("Repetir lançamento?");
    const linha = chave.closest("[data-linha-repetir]")!;
    expect(linha.parentElement?.getAttribute("data-bloco")).toBe("condicao");
    expect(txt(linha.nextElementSibling!)).toBe("Condição de pagamento");
    expect($("[data-parcelamento]")).not.toBeNull();
    expect(rotuloDoValor()).toMatch(/^Valor ?\*?$/);
    await ligar();
    expect($('[data-chave-repetir] [role="switch"]')!.getAttribute("aria-checked")).toBe("true");
    expect($("[data-parcelamento]")).toBeNull();
    expect($<HTMLSelectElement>("[data-config-repeticao]")!.value).toBe("MES:1:12");
    // as configurações ficam ao lado da chave, como no Conta Azul
    expect(linha.querySelector("[data-config-repeticao]")).not.toBeNull();
    expect(rotuloDoValor()).toMatch(/^Valor de cada ocorrência/);
    expect(txt($('[data-campo-nome="dataVencimento"] label'))).toMatch(/^1º vencimento/);
    // A prévia: recolhida, 12 linhas com "n/12", e a descrição com o mês da competência
    await preencherReceita();
    const previa = $<HTMLDetailsElement>("[data-previa-repeticao]")!;
    expect(previa.open).toBe(false);
    expect(txt(previa.querySelector("summary"))).toContain("Recorrências previstas (12)");
    expect($$("[data-previa-linha]")).toHaveLength(12);
    expect(txt($('[data-previa-linha="1"]'))).toMatch(/1\/12.*10\/12\/2026.*Locação do chiller, dez\/2026.*1\.200,00/);
    expect(txt($('[data-previa-linha="2"]'))).toMatch(/2\/12.*10\/01\/2027.*Locação do chiller, jan\/2027/);
    // Desligar volta o Parcelamento
    await ligar();
    expect($("[data-parcelamento]")).not.toBeNull();
    expect($("[data-previa-repeticao]")).toBeNull();
  });

  it("Salvar manda a repetição (sem parcelas), avisa quantas e guarda a configuração nas usadas por último", async () => {
    await novoLancamento();
    await preencherReceita();
    await ligar();
    await clicar($("[data-salvar]"));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].corpo.repeticao).toEqual({ unidade: "MES", passo: 1, ocorrencias: 12, diaVencimento: 10, primeiroVencimento: "2026-12-10" });
    expect(posts()[0].corpo).not.toHaveProperty("parcelas");
    expect(posts()[0].corpo).toMatchObject({ valor: 1200, dataVencimento: "2026-12-10", dataCompetencia: "2026-12-10" });
    expect(avisos.toast).toHaveBeenCalledWith("12 receitas criadas.");
    expect(JSON.parse(window.localStorage.getItem("frivo:repeticao:receita")!)).toEqual([{ unidade: "MES", passo: 1, ocorrencias: 12 }]);
  });

  it("Cobrar sempre no: anda junto com o 1º vencimento; dia 31 em mês curto cai no último dia", async () => {
    await novoLancamento();
    await preencherReceita();
    await ligar();
    const dia = () => $<HTMLSelectElement>("[data-dia-cobranca]")!;
    expect(dia().value).toBe("10");
    await escolher(dia(), "31");
    expect(dia().value).toBe("31");
    expect(txt($('[data-previa-linha="1"]'))).toMatch(/1\/12.*31\/12\/2026/);
    // Fevereiro não tem 31: a ocorrência cai no último dia e março volta ao 31
    expect(txt($('[data-previa-linha="3"]'))).toMatch(/3\/12.*28\/02\/2027/);
    expect(txt($('[data-previa-linha="4"]'))).toMatch(/4\/12.*31\/03\/2027/);
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo.repeticao).toMatchObject({ diaVencimento: 31, primeiroVencimento: "2026-12-31" });
    expect(posts()[0].corpo).toMatchObject({ dataVencimento: "2026-12-31" });
  });

  it("Personalizar…: a cada 2 semanas, 6 ocorrências; fora de 2 a 120 não confirma", async () => {
    await novoLancamento();
    await preencherReceita();
    await ligar();
    await escolher($("[data-config-repeticao]"), "CUSTOM");
    expect($("[data-personalizar-repeticao]")).not.toBeNull();
    await digitar($("[data-passo-repeticao]"), "2");
    await escolher($("[data-unidade-repeticao]"), "SEMANA");
    await digitar($("[data-ocorrencias-repeticao]"), "121");
    await clicar($("[data-confirmar-personalizar]"));
    expect(txt($("[data-erro-personalizar]"))).toBe("Término: de 2 a 120 ocorrências.");
    expect(["Frequência da recorrência", "Repetir a cada", "Frequência", "Término da recorrência"].every((t) => txt($("[data-personalizar-repeticao]")).includes(t))).toBe(true);
    await digitar($("[data-ocorrencias-repeticao]"), "6");
    await clicar($("[data-confirmar-personalizar]"));
    expect($("[data-personalizar-repeticao]")).toBeNull();
    const sel = $<HTMLSelectElement>("[data-config-repeticao]")!;
    expect(sel.value).toBe("SEMANA:2:6");
    expect(txt(sel.selectedOptions[0])).toMatch(/2 semanas, 6 vezes/);
    expect(txt($("[data-previa-repeticao] summary"))).toContain("Recorrências previstas (6)");
    expect(txt($('[data-previa-linha="2"]'))).toContain("24/12/2026");
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo.repeticao).toMatchObject({ unidade: "SEMANA", passo: 2, ocorrencias: 6 });
    expect(avisos.toast).toHaveBeenCalledWith("6 receitas criadas.");
  });

  it("as usadas por último abrem o seletor, antes dos atalhos", async () => {
    window.localStorage.setItem("frivo:repeticao:receita", JSON.stringify([{ unidade: "MES", passo: 2, ocorrencias: 6 }]));
    await novoLancamento();
    await ligar();
    const grupos = $$("[data-config-repeticao] optgroup");
    expect(grupos.map((g) => g.getAttribute("label"))).toEqual(["Usadas por último", "Mais usadas"]);
    expect(txt(grupos[0])).toBe("A cada 2 meses, 6 vezes");
    expect(txt($("[data-config-repeticao] [data-personalizar]"))).toBe("Personalizar…");
  });

  it("despesa: a chave aparece também (o contas a pagar ligou no P4)", async () => {
    await novoLancamento("despesa");
    expect($("[data-chave-repetir]")).not.toBeNull();
    expect($("[data-parcelamento]")).not.toBeNull();
  });
});

describe("Editar e Cancelar a ocorrência: o alcance", () => {
  const conta = {
    id: "cr3", numero: "CR-2027-0003", descricao: "Locação do chiller", valor: 1200, dataVencimento: "2027-03-10T00:00:00.000Z",
    status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: null, email: null,
    interAtivo: false, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
    categoriaId: "serv", categoria: "Serviços avulsos", formaPagamento: null, observacao: null, centroCustoId: null, contaBancariaId: null, notas: [],
    valorRecebido: 0, rateio: null, recorrenciaId: "r1", recorrenciaNumero: 3, recorrenciaTotal: 12, recorrenciaProximas: 9,
  };
  async function abrir(item: "editar" | "cancelar", c: Record<string, unknown> = conta) {
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    await montar(createElement(ContaReceberAcoes, { conta: c as any, categorias: CATEGORIAS, onDetalhes: vi.fn() }));
    await clicar($("[data-acao=menu]"));
    await clicar($(`[data-menu-acoes] [data-item="${item}"]`));
  }

  it("Editar: pergunta \"Só esta\" (o padrão) ou \"Esta e as próximas em aberto\" e manda o alcance", async () => {
    await abrir("editar");
    const alcance = $("[data-alcance-repeticao]")!;
    expect(txt(alcance)).toContain("Só esta");
    expect(txt(alcance)).toContain("Esta e as próximas em aberto");
    expect(txt(alcance)).toContain("9 em aberto depois desta");
    expect($<HTMLInputElement>('[data-alcance="esta"]')!.checked).toBe(true);
    await clicar($('[data-alcance="proximas"]'));
    await digitar($("[data-editar-conta] input[aria-label=\"Valor\"]"), "1300");
    await clicar($("[data-salvar-conta]"));
    expect(puts()).toHaveLength(1);
    expect(puts()[0].corpo).toMatchObject({ alcance: "proximas", valor: 1300 });
    expect(avisos.toast).toHaveBeenCalledWith("CR-2027-0003 atualizada. Também nas 9 próximas em aberto.", "sucesso");
  });

  it("Cancelar: a mesma pergunta; o motivo vai junto", async () => {
    await abrir("cancelar");
    expect($("[data-cancelar-conta] [data-alcance-repeticao]")).not.toBeNull();
    await digitar($('[data-cancelar-conta] textarea[aria-label="Motivo"]'), "Contrato encerrado");
    await clicar($('[data-alcance="proximas"]'));
    await clicar($("[data-confirmar-cancelar]"));
    expect(puts()[0].corpo).toEqual({ status: "CANCELADO", motivoCancelamento: "Contrato encerrado", alcance: "proximas" });
  });

  it("sem próximas em aberto (ou conta avulsa): não pergunta e não manda alcance", async () => {
    await abrir("editar", { ...conta, recorrenciaProximas: 0 });
    expect($("[data-alcance-repeticao]")).toBeNull();
    await clicar($("[data-salvar-conta]"));
    expect(puts()[0].corpo).not.toHaveProperty("alcance");
  });
});
