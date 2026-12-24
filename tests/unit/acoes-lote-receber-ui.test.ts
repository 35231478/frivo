// @vitest-environment happy-dom
/**
 * "Ações em lote ▾" do Contas a Receber no desenho do Conta Azul (PR 7), num DOM de verdade:
 *  - o menu com os 7 nomes, na ordem (Renegociar continua o link da faixa, fora do menu);
 *  - cada janela mostra as elegíveis, as ignoradas e o motivo ANTES de confirmar, com as regras do servidor;
 *  - o corpo do pedido de cada ação; o erro de validação fica no campo (e some quando a pessoa corrige);
 *  - Definir como recebido já vem com a conta padrão da empresa; Download de cobrança baixa o PDF e não recarrega;
 *  - as janelas não têm colunas fixas (no celular os campos ficam um embaixo do outro).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "", path: "/financeiro/contas-receber" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root;
let caixa: HTMLDivElement;
type Resposta = { status: number; corpo: unknown; headers?: Record<string, string>; pdf?: boolean };
let respostas: Record<string, Resposta>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [() => import("@/components/financeiro/contas-receber-view"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear();
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }, { id: "cb2", nome: "Caixa da loja", ativo: true }] },
    "GET /api/preferencias/": { status: 200, corpo: { valor: null } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 404, corpo: { erro: "não mapeado" } };
    if (r.pdf) return new Response(new Blob(["%PDF-1.7"], { type: "application/pdf" }), { status: r.status, headers: { "Content-Type": "application/pdf", ...r.headers } });
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json", ...r.headers } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z")); // "hoje" = 15/11/2026
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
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
/** O aviso do canto depois do lote (sem janela para fechar): o texto e o tipo do último */
const avisoDoCanto = async () => { const { toast } = await import("@/components/ui/avisos"); const [m, tipo] = (toast as any).mock.calls.at(-1) ?? []; return [String(m).replace(/\u00a0/g, " "), tipo]; };
const posts = () => chamadas.filter((c) => c.metodo === "POST");
const marcar = async (ids: string[]) => { for (const id of ids) await clicar($(`[data-tabela-receber] [data-selecao-linha=${id}]`)); };
const abrirAcao = async (acao: string) => { await clicar($("[data-acoes-lote]")); await clicar($(`[data-acao-lote=${acao}]`)); };
const resumo = () => txt($("[data-resumo-lote] > p"));
const ignoradas = () => $$("[data-resumo-lote] [data-ignorada]").map(txt);
const erroNoCampo = () => txt($("[data-form-lote] [data-erro-campo]"));

const base = {
  id: "cr1", numero: "CR-1", descricao: "Serviço", valor: 1000, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", clienteCnpj: null, clienteLogo: null, formaPagamento: null,
  whatsapp: null, email: null, notificacaoEnviadaEm: null, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, observacao: null, centroCustoId: null, contaBancariaId: "cb1", notas: [], valorRecebido: 0, recebimentos: [], previsaoRecebimento: null,
};
const torto = [
  { categoriaId: "a", valor: 999.99, percentual: 99.999, centros: [], categoriaNome: "Serviços", categoriaCor: "#0E7490" },
  { categoriaId: "b", valor: 0.01, percentual: 0.001, centros: [], categoriaNome: "Peças", categoriaCor: "#0E7490" },
];
const contas = [
  base,                                                                                                                       // aberta
  { ...base, id: "cr2", numero: "CR-2", status: "RECEBIDO", valorRecebido: 1000, recebimentos: [{ origem: "MANUAL" }] },       // recebida à mão
  { ...base, id: "cr3", numero: "CR-3", status: "RECEBIDO", valorRecebido: 1000, boletoStatus: "PAGO", recebimentos: [{ origem: "BOLETO" }] }, // pelo boleto
  { ...base, id: "cr4", numero: "CR-4", boletoStatus: "EMITIDO", contaBancariaId: "cb2" },                                       // boleto emitido
  { ...base, id: "cr5", numero: "CR-5", valor: 800, valorRecebido: 300, recebimentos: [{ origem: "MANUAL" }], previsaoRecebimento: "2026-12-01T00:00:00.000Z" }, // parcial
  { ...base, id: "cr6", numero: "CR-6", rateio: torto, contaBancariaId: null },                                                // rateio que não fecha em valor pequeno
];
const resumoCR = { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } };
async function tela(o: Record<string, unknown> = {}) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = {
    contas, clientes: [], categorias: [], interAtivo: true, resumo: resumoCR,
    periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" },
    total: contas.length, totalFiltrado: 0, abertoFiltrado: 0, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
    ...o,
  };
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ContasReceberView, props as any) })); });
  await esperar();
}
const TODAS = ["cr1", "cr2", "cr3", "cr4", "cr5", "cr6"];

describe("Ações em lote do receber (PR 7)", () => {
  it("o menu: os nomes do Conta Azul, na ordem, com o Renegociar em 2º (como lá; o link da faixa continua); o título e o botão levam o nome", async () => {
    await tela();
    await marcar(["cr1"]);
    await clicar($("[data-acoes-lote]"));
    expect($$("[data-menu-lote] [data-acao-lote]").map(txt)).toEqual([
      "Download de cobrança", "Renegociar", "Definir como recebido", "Definir como em aberto", "Alterar vencimento e/ou previsão", "Alterar valor", "Alterar conta", "Editar", "Cancelar", "Excluir", "Emitir boletos",
    ]);
    // Emitir NF-e saiu da faixa e fecha o menu, com o Emitir boletos (os que só o Frivo tem)
    expect(txt($("[data-menu-lote] [data-abrir-nfe-lote]"))).toBe("Emitir NF-e");
    // Como no Conta Azul, o que não serve para as marcadas fica apagado, com o motivo
    expect($("[data-acao-lote=cobranca]")!.hasAttribute("data-desabilitado")).toBe(true);
    expect($("[data-acao-lote=cobranca]")!.getAttribute("title")).toBe("Sem boleto emitido.");
    expect($("[data-acao-lote=emAberto]")!.hasAttribute("data-desabilitado")).toBe(true);
    expect($("[data-acao-lote=baixar]")!.hasAttribute("data-desabilitado")).toBe(false);
    expect($("[data-barra-selecao] [data-abrir-renegociar]")).not.toBeNull();
    await clicar($("[data-acao-lote=cancelar]"));
    expect(txt($('[role="dialog"] h3'))).toBe("Cancelar — 1 conta");
    expect(txt($("[data-confirmar-lote]"))).toBe("Cancelar (1)");
  });

  it("Editar (o penúltimo, como no Conta Azul): com 2 marcadas edita as duas, só o preenchido; com 1, abre o Editar dela por cima do detalhe", async () => {
    await tela();
    await marcar(["cr1", "cr4"]);
    await clicar($("[data-acoes-lote]"));
    await clicar($("[data-acao-lote=editar]"));
    expect(txt($('[role="dialog"] h3'))).toBe("Editar 2 contas");
    expect(window.location.search).not.toContain("painel=");
    respostas["PUT /api/contas-receber/cr1"] = { status: 200, corpo: {} };
    respostas["PUT /api/contas-receber/cr4"] = { status: 409, corpo: { erro: "Cancele o boleto antes." } };
    await digitar($("[data-observacao-lote]"), "Conferida");
    await clicar($("[data-confirmar-lote]"));
    // cada conta pela gravação do Editar dela, só com o que foi preenchido
    expect(chamadas.filter((c) => c.metodo === "PUT" && c.url.startsWith("/api/contas-receber/")).map((c) => [c.url, c.corpo])).toEqual([
      ["/api/contas-receber/cr1", { observacao: "Conferida" }], ["/api/contas-receber/cr4", { observacao: "Conferida" }],
    ]);
    expect(await avisoDoCanto()).toEqual(["1 conta editada.\n1 com aviso: Cancele o boleto antes.", "sucesso"]);
    expect($('[role="dialog"]')).toBeNull();
    await marcar(["cr1"]); // a seleção foi limpa: marca só a CR-1
    await clicar($("[data-acoes-lote]"));
    const so1 = $<HTMLButtonElement>("[data-acao-lote=editar]")!;
    expect(so1.disabled).toBe(false);
    await clicar(so1);
    expect($("[data-menu-lote]")).toBeNull();
    expect(window.location.search).toContain("conta=cr1&painel=editar");
    window.history.replaceState({}, "", "/");
  });

  it("Download de cobrança: só as com boleto emitido (as outras contadas no resumo); baixa o PDF com os ids marcados; fechar não recarrega a lista", async () => {
    const resultado = { feitas: [{ id: "cr4", numero: "CR-4", detalhe: "Boleto no PDF" }], ignoradas: [{ id: "cr1", numero: "CR-1", motivo: "Sem boleto emitido." }, { id: "cr3", numero: "CR-3", motivo: "Sem boleto emitido." }], total: 0 };
    respostas["POST /api/contas-receber/lote/cobranca"] = { status: 200, corpo: null, pdf: true, headers: { "X-Lote-Resultado": encodeURIComponent(JSON.stringify(resultado)) } };
    const criar = vi.fn(() => "blob:cobrancas"); const soltar = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: criar, revokeObjectURL: soltar }));
    await tela();
    await marcar(["cr1", "cr3", "cr4"]);
    await abrirAcao("cobranca");
    expect(resumo()).toBe("1 será incluída no PDF, 2 ignoradas (2 sem boleto emitido)");
    expect(ignoradas()).toEqual(["CR-1 Sem boleto emitido.", "CR-3 Sem boleto emitido."]);
    expect(txt($("[data-confirmar-lote]"))).toBe("Download de cobrança (1)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts()).toEqual([{ url: "/api/contas-receber/lote/cobranca", metodo: "POST", corpo: { ids: ["cr1", "cr3", "cr4"] } }]);
    expect(criar).toHaveBeenCalledTimes(1);
    expect(await avisoDoCanto()).toEqual(["1 conta incluída no PDF.\n2 ignoradas: 2 sem boleto emitido.", "sucesso"]);
    expect($('[role="dialog"]')).toBeNull();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("Emitir boletos: entram as em aberto sem boleto (a com boleto e a recebida ficam, com o motivo); o pedido leva os ids; o resultado diz o que saiu e o que o banco recusou; fechar recarrega", async () => {
    respostas["POST /api/contas-receber/lote/boletos"] = { status: 200, corpo: {
      feitas: [{ id: "cr1", numero: "CR-1", detalhe: "vence 20/11/2026 · e-mail enviado" }],
      ignoradas: [{ id: "cr3", numero: "CR-3", motivo: "Conta recebida/cancelada não emite boleto." }, { id: "cr4", numero: "CR-4", motivo: "Já existe um boleto emitido para esta conta." }, { id: "cr5", numero: "CR-5", motivo: "Complete o cadastro do cliente: CEP." }],
      total: 0,
    } };
    await tela();
    await marcar(["cr1", "cr3", "cr4", "cr5"]);
    await abrirAcao("boletos");
    expect(txt($('[role="dialog"] h3'))).toBe("Emitir boletos — 4 contas");
    expect(resumo()).toBe("2 serão cobradas por boleto, 2 ignoradas (1 recebida/cancelada não emite boleto · 1 já existe um boleto emitido para esta conta)");
    expect(ignoradas()).toEqual(["CR-3 Conta recebida/cancelada não emite boleto.", "CR-4 Já existe um boleto emitido para esta conta."]);
    expect(txt($("[data-confirmar-lote]"))).toBe("Emitir boletos (2)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts()).toEqual([{ url: "/api/contas-receber/lote/boletos", metodo: "POST", corpo: { ids: ["cr1", "cr3", "cr4", "cr5"] } }]);
    expect(txt($("[data-resultado-lote] [data-feitas]"))).toBe("1 cobrada por boleto");
    expect(txt($("[data-resultado-lote] [data-feitas-lista]"))).toBe("CR-1 · vence 20/11/2026 · e-mail enviado");
    expect($$("[data-resultado-lote] [data-ignorada]").map(txt)).toContain("CR-5 Complete o cadastro do cliente: CEP.");
    await clicar($("[data-fechar-lote]"));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Emitir boletos: diz quantas são de cliente que paga por Pix, antes e depois; o pedido ao banco continua igual", async () => {
    respostas["POST /api/contas-receber/lote/boletos"] = { status: 200, corpo: {
      feitas: [{ id: "cr1", numero: "CR-1", detalhe: "vence 20/11/2026" }, { id: "cr5", numero: "CR-5", detalhe: "vence 20/11/2026" }], ignoradas: [{ id: "cr4", numero: "CR-4", motivo: "Já existe um boleto emitido para esta conta." }], total: 0 } };
    // A CR-4 também é por Pix, mas já tem boleto e fica de fora: não entra na conta
    await tela({ contas: contas.map((c) => (["cr4", "cr5"].includes(c.id) ? { ...c, formaPagamento: "PIX" } : c.id === "cr1" ? { ...c, formaPagamento: "BOLETO" } : c)) });
    await marcar(["cr1", "cr4", "cr5"]);
    await abrirAcao("boletos");
    expect(txt($("[data-resumo-lote] [data-por-pix] > p"))).toBe("1 das 2 é de cliente que paga por Pix. O boleto sai mesmo assim. Para deixar de fora, desmarcar na lista.");
    expect(txt($("[data-por-pix] details p"))).toBe("CR-5");
    expect(txt($("[data-confirmar-lote]"))).toBe("Emitir boletos (2)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts()).toEqual([{ url: "/api/contas-receber/lote/boletos", metodo: "POST", corpo: { ids: ["cr1", "cr4", "cr5"] } }]);
    expect(txt($("[data-resultado-lote] [data-por-pix]"))).toBe("1 das 2 é de cliente que paga por Pix.");
  });

  it("sem cliente que paga por Pix, ou em outra ação, o aviso não aparece", async () => {
    await tela({ contas: contas.map((c) => ({ ...c, formaPagamento: c.id === "cr1" ? "PIX" : null })) });
    await marcar(["cr5", "cr6"]);
    await abrirAcao("boletos");
    expect($("[data-por-pix]")).toBeNull();
    await clicar($('[role="dialog"] button[aria-label="Fechar"]'));
    await marcar(["cr1"]);
    await abrirAcao("baixar");
    expect($("[data-por-pix]")).toBeNull();
  });

  it("fechar o resultado pelo X ou pelo Esc também recarrega a lista (prova 22/12: só o botão Fechar recarregava)", async () => {
    respostas["POST /api/contas-receber/lote/boletos"] = { status: 200, corpo: { feitas: [{ id: "cr1", numero: "CR-1", detalhe: "vence 20/11/2026" }], ignoradas: [], total: 0 } };
    await tela();
    await marcar(["cr1"]);
    await abrirAcao("boletos");
    await clicar($("[data-confirmar-lote]"));
    expect($("[data-resultado-lote]")).not.toBeNull();
    await clicar($('[role="dialog"] button[aria-label="Fechar"]'));
    expect($("[data-resultado-lote]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // Esc: o mesmo
    nav.refresh.mockClear();
    await marcar(["cr1"]);
    await abrirAcao("boletos");
    await clicar($("[data-confirmar-lote]"));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await esperar();
    expect($("[data-resultado-lote]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // Fechar antes de confirmar não recarrega
    nav.refresh.mockClear();
    await marcar(["cr1"]);
    await abrirAcao("boletos");
    await clicar($('[role="dialog"] button[aria-label="Fechar"]'));
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("Emitir boletos: banco desligado, a causa aparece na janela e nada muda", async () => {
    respostas["POST /api/contas-receber/lote/boletos"] = { status: 400, corpo: { erro: "Integração com o Banco Inter não está configurada/ativa." } };
    await tela();
    await marcar(["cr1"]);
    await abrirAcao("boletos");
    await clicar($("[data-confirmar-lote]"));
    expect(txt($("[data-erro-lote]"))).toBe("Integração com o Banco Inter não está configurada/ativa.");
    expect($("[data-resultado-lote]")).toBeNull();
  });

  it("Definir como recebido: a conta padrão da empresa vem marcada (a sem conta entra nela); o pedido leva a conta", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 0, feitas: [], ignoradas: [] } };
    await tela({ contaPadraoId: "cb1" });
    await marcar(["cr1", "cr2", "cr6"]);
    await abrirAcao("baixar");
    expect(txt($('[role="dialog"] h3'))).toBe("Definir como recebido — 3 contas");
    expect(txt($('[data-form-lote] [name="contaBancariaId"]')?.closest("[data-campo-nome], div") ?? null)).toContain("Inter PJ");
    expect(resumo()).toBe("2 serão baixadas (R$ 2.000,00), 1 ignorada (1 já foi recebida)"); // a CR-6 (sem conta) entra na padrão
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "baixar", ids: ["cr1", "cr2", "cr6"], data: "2026-11-15", formaPagamento: null, contaBancariaId: "cb1" });
  });

  it("Definir como recebido com boletos valendo: cancela um a um antes; o já pago no banco e o não cancelado ficam de fora, com o motivo", async () => {
    const comBoleto = contas.map((c) => (["cr1", "cr4", "cr6"].includes(c.id) ? { ...c, boletoStatus: "EMITIDO" } : c));
    respostas["DELETE /api/contas-receber/cr1/boleto"] = { status: 200, corpo: { ok: true } };
    respostas["DELETE /api/contas-receber/cr4/boleto"] = { status: 409, corpo: { erro: "O banco informa que este boleto já foi pago. A conta foi baixada." } };
    respostas["DELETE /api/contas-receber/cr6/boleto"] = { status: 502, corpo: { erro: "O banco não respondeu." } };
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 1700, feitas: [{ id: "cr1", numero: "CR-1", detalhe: "" }, { id: "cr5", numero: "CR-5", detalhe: "" }], ignoradas: [] } };
    await tela({ contas: comBoleto, contaPadraoId: "cb1" });
    await marcar(["cr1", "cr4", "cr5", "cr6"]);
    await abrirAcao("baixar");
    expect(txt($("[data-boleto-ao-receber]"))).toContain("3 contas têm boleto emitido no banco.");
    await clicar($("[data-confirmar-lote]"));
    expect(chamadas.filter((c) => c.metodo === "DELETE").map((c) => c.url.split("/")[3])).toEqual(["cr1", "cr4", "cr6"]);
    expect(posts()).toHaveLength(1);
    expect(posts()[0].corpo.ids).toEqual(["cr1", "cr5"]);
    const [texto] = await avisoDoCanto();
    expect(texto).toContain("2 contas baixadas");
    expect(texto).toContain("2 ignoradas");
    expect(texto).toMatch(/já paga pelo boleto no banco/i);
    expect(texto).toMatch(/não foi cancelado no banco/i);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("Definir como recebido com a caixinha desmarcada: lança sem mexer nos boletos", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 1000, feitas: [{ id: "cr4", numero: "CR-4", detalhe: "" }], ignoradas: [] } };
    await tela({ contaPadraoId: "cb1" });
    await marcar(["cr4"]);
    await abrirAcao("baixar");
    await clicar($("[data-cancelar-boleto-antes]"));
    await clicar($("[data-confirmar-lote]"));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    expect(posts()[0].corpo.ids).toEqual(["cr4"]);
  });

  it("Definir como em aberto: recebidas à mão entram; o pago pelo boleto e a sem recebimento ficam, com o motivo; só confirmar (como no Conta Azul); o aviso no canto", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 1300, feitas: [{ id: "cr2", numero: "CR-2", detalhe: "Estorno de R$ 1.000,00: volta a faltar" }, { id: "cr5", numero: "CR-5", detalhe: "Estorno de R$ 300,00: volta a faltar" }], ignoradas: [] } };
    await tela();
    await marcar(["cr1", "cr2", "cr3", "cr5"]);
    await abrirAcao("emAberto");
    expect(resumo()).toBe("2 serão reabertas, 2 ignoradas (1 já está em aberto: não tem recebimento · 1 pago pelo boleto no banco: o estorno é com o banco, não aqui)");
    expect(ignoradas()).toEqual(["CR-1 Já está em aberto: não tem recebimento.", "CR-3 Pago pelo boleto no banco: o estorno é com o banco, não aqui."]);
    expect($("[data-motivo-lote]")).toBeNull();
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "emAberto", ids: ["cr1", "cr2", "cr3", "cr5"] });
    expect(await avisoDoCanto()).toEqual(["2 contas reabertas · R$ 1.300,00.", "sucesso"]);
  });

  it("Alterar vencimento ou previsão: uma janela só; a previsão muda quem entra (o boleto entra; recebida não; ±dias sem previsão fica) e vai no pedido", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 0, feitas: [], ignoradas: [] } };
    await tela();
    await marcar(["cr1", "cr2", "cr4", "cr5"]);
    await abrirAcao("vencimento");
    expect(txt($('[role="dialog"] h3'))).toBe("Alterar vencimento e/ou previsão — 4 contas");
    // Como no Conta Azul: as duas datas lado a lado
    expect($$("[data-form-lote] input[aria-label]").map((i) => i.getAttribute("aria-label"))).toEqual(["Novo vencimento", "Nova previsão de recebimento"]);
    expect(resumo()).toBe("3 serão alteradas, 1 ignorada (1 recebida)");
    // No receber o aviso fala de recebidas (o "Pagas" é do Contas a pagar)
    expect(txt($('[role="dialog"]'))).toContain("Recebidas e canceladas ficam como estão.");
    expect(txt($('[role="dialog"]'))).not.toContain("Pagas e canceladas");
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Informe o novo vencimento ou a nova previsão de recebimento.");
    // Só o vencimento: a com boleto emitido fica de fora
    await digitar($('[data-form-lote] input[aria-label="Novo vencimento"]'), "10/12/2026");
    expect(resumo()).toBe("2 serão alteradas, 2 ignoradas (1 recebida · 1 boleto emitido: mude o vencimento na janela do boleto)");
    // Somar dias: um campo por vez, a partir da data de cada conta
    await clicar($("[data-modo-venc=dias]"));
    await clicar($("[data-campo-venc=previsao]"));
    expect(resumo()).toBe("1 será alterada, 3 ignoradas (2 sem previsão: escolha uma data única · 1 recebida)");
    await digitar($("[data-dias-lote]"), "15");
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "vencimento", ids: ["cr1", "cr2", "cr4", "cr5"], vencimento: { modo: "dias", dias: 15, campo: "previsao" } });
  });

  it("Alterar valor: só as que o Editar deixaria (parcial, boleto e recebida ficam); o rateio que não fecha no valor novo fica; valor no campo; o pedido", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 0, feitas: [], ignoradas: [] } };
    await tela();
    await marcar(TODAS);
    await abrirAcao("valor");
    expect(resumo()).toBe("2 serão alteradas, 4 ignoradas (2 recebidas · 1 boleto emitido: cancele o boleto para mudar · 1 já tem recebimento: o valor não muda)");
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Informe o novo valor, maior que zero.");
    await digitar($("[data-valor-lote]"), "0,50");
    expect(ignoradas()).toContain("CR-6 Tem rateio que não fecha no valor novo: altere em Editar.");
    expect($("[data-form-lote] [data-erro-campo]")).toBeNull();
    await digitar($("[data-valor-lote]"), "1000");
    expect(ignoradas()).toContain("CR-1 Já tem este valor.");
    await digitar($("[data-valor-lote]"), "1.250,40");
    expect(resumo()).toMatch(/^2 serão alteradas, 4 ignoradas/);
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "valor", ids: TODAS, valor: 1250.4 });
  });

  it("Alterar conta: a conta escolhida no cadastro (obrigatória, erro no campo); a de boleto emitido e a que já está nela ficam de fora; o pedido", async () => {
    respostas["POST /api/contas-receber/lote"] = { status: 200, corpo: { ok: true, total: 0, feitas: [{ id: "cr6", numero: "CR-6", detalhe: "Conta bancária: — → Inter PJ" }], ignoradas: [{ id: "cr1", numero: "CR-1", motivo: "Já está nesta conta." }, { id: "cr4", numero: "CR-4", motivo: "Boleto emitido: a conta é a do boleto." }] } };
    await tela();
    await marcar(["cr1", "cr4", "cr6"]);
    await abrirAcao("conta");
    expect(txt($("[data-form-lote]"))).toContain("Conta de recebimento");
    expect(resumo()).toBe("2 serão alteradas, 1 ignorada (1 boleto emitido: a conta é a do boleto)");
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Escolha a conta de recebimento.");
    await escolherNaBusca($('[data-form-lote] [name="contaBancariaId"]'), "cb1"); await esperar();
    expect(resumo()).toBe("1 será alterada, 2 ignoradas (1 já está nesta conta · 1 boleto emitido: a conta é a do boleto)");
    expect($("[data-form-lote] [data-erro-campo]")).toBeNull();
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "conta", ids: ["cr1", "cr4", "cr6"], contaBancariaId: "cb1" });
    expect((await avisoDoCanto())[0]).toMatch(/^1 conta alterada\.\n2 ignoradas: /);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("celular: as janelas não têm colunas fixas (toda grade começa com uma coluna)", async () => {
    await tela();
    await marcar(["cr1", "cr2", "cr4"]); // uma de cada, para nenhuma ação ficar apagada
    for (const acao of ["cobranca", "boletos", "baixar", "emAberto", "vencimento", "valor", "conta", "cancelar", "excluir"]) {
      await abrirAcao(acao);
      const grades = $$('[data-form-lote] [class*="grid-cols-"]');
      for (const g of grades) expect(g.className, acao).toMatch(/(^|\s)grid-cols-1(\s|$)/);
      await clicar($$('[role="dialog"] button').find((b) => txt(b) === "Voltar") ?? null);
      expect($('[role="dialog"]')).toBeNull();
    }
  });
});
