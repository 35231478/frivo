// @vitest-environment happy-dom
/**
 * NOTAS RECEBIDAS, PR4 — as regras puras do Gerar compra e do Reprocessar pela chave, e a tela num DOM de verdade: o
 * menu da NF-e (Gerar compra, Vincular, Abrir nota de compra), a pergunta quando há conta parecida, a ida para a nota
 * de compra, a janela do Reprocessar e o atalho "Importar automaticamente" em Notas fiscais de compra.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { lerChaves, motivoNaoGerarCompra } from "@/lib/notas-recebidas/nfe";
import type { NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/notas-recebidas", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const K4610 = "35261111222333000181550010000046101000046103";
const K4800 = "35261133444555000162550010000048001000336004";
const NFCE = "35261133444555000162650010000048001000336004"; // modelo 65 (o dígito não importa: já sai pelo modelo)

describe("Gerar compra e Reprocessar: regras puras", () => {
  it("pode gerar a compra? Só a NF-e com o XML completo, sem compra, sem conta e não cancelada", () => {
    const ok = { cancelada: false, temXml: true, temCompra: false, temConta: false };
    expect(motivoNaoGerarCompra(ok)).toBeNull();
    expect(motivoNaoGerarCompra({ ...ok, temXml: false })).toBe("O XML completo ainda não chegou da SEFAZ.");
    expect(motivoNaoGerarCompra({ ...ok, cancelada: true })).toBe("A nota foi cancelada pelo emitente.");
    expect(motivoNaoGerarCompra({ ...ok, temConta: true })).toBe("Esta nota já está ligada a uma conta a pagar.");
    expect(motivoNaoGerarCompra({ ...ok, temCompra: true, temConta: true })).toBe("Esta nota já tem nota de compra.");
  });

  it("as chaves coladas: uma por linha (ou vírgula), com espaços e pontos, sem repetir; NFC-e e dígito errado não servem", () => {
    const formatada = K4800.replace(/(\d{4})/g, "$1 ").trim();
    expect(lerChaves(`${formatada}\n\n${K4610}, ${K4800}`)).toEqual({ validas: [K4800, K4610], invalidas: [] });
    expect(lerChaves(`${K4610}\n${NFCE}\n${K4610.slice(0, 43)}9\n123`)).toEqual({ validas: [K4610], invalidas: [NFCE, `${K4610.slice(0, 43)}9`, "123"] });
    expect(lerChaves("   ")).toEqual({ validas: [], invalidas: [] });
  });
});

/* ───────── A tela ───────── */

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const chamadas: string[] = [];

const nfe = (o: Partial<NotaRecebidaLinha> = {}): NotaRecebidaLinha => ({
  id: "n1", dataEmissao: "2026-12-10T15:00:00.000Z", emitenteNome: "Refrigas Distribuidora", emitenteCnpj: "33444555000162",
  serie: "1", numero: "4800", valor: 1453, valorLiquido: null, situacao: "A_INFORMAR", situacaoLabel: "A informar",
  cancelada: false, descricao: "VENDA", tipo: "NFE", temXml: true, temPdf: true,
  manifestacao: { atual: "CIENCIA", situacao: "REGISTRADA", resposta: null, bloqueio: null },
  conta: null, compra: null, bloqueioCompra: null, parecidas: [], ...o,
});

beforeAll(async () => { await import("@/components/fiscal/recebidas-acoes"); }, 60_000);
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  respostas = {};
  avisos.toast.mockClear(); avisos.confirmar.mockClear(); nav.refresh.mockClear(); nav.push.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    chamadas.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body}` : ""}`);
    const r = respostas[chave] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

async function montar(n: NotaRecebidaLinha, p: { podeLancar?: boolean; podeManifestar?: boolean; podeGerarCompra?: boolean } = {}) {
  const { AcoesRecebida } = await import("@/components/fiscal/recebidas-acoes");
  await act(async () => {
    root.render(createElement(AcoesRecebida, { n, podeLancar: p.podeLancar ?? true, podeManifestar: p.podeManifestar ?? true, podeGerarCompra: p.podeGerarCompra ?? true }));
  });
}
async function abrirMenu() {
  await act(async () => { (caixa.querySelector("button[aria-haspopup=menu]") as HTMLButtonElement).click(); });
  return document.querySelector("[data-menu-acoes]") as HTMLElement;
}
const itens = (menu: HTMLElement) => [...menu.querySelectorAll("[role=menuitem]")].map((e) => e.textContent?.trim());
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const remontar = () => { act(() => root.unmount()); root = createRoot(caixa); };

describe("o menu da NF-e: Gerar compra e Vincular", () => {
  it("A informar: Gerar compra (Estoque) e Vincular (Financeiro) antes das manifestações; cada um com a sua permissão", async () => {
    await montar(nfe());
    expect(itens(await abrirMenu())).toEqual([
      "Gerar compra", "Vincular a uma conta", "Confirmar operação", "Desconhecer operação", "Operação não realizada", "Baixar XML", "Baixar PDF",
    ]);
    remontar();
    await montar(nfe(), { podeLancar: false, podeManifestar: false });
    expect(itens(await abrirMenu())).toEqual(["Gerar compra", "Baixar XML", "Baixar PDF"]);
    remontar();
    await montar(nfe(), { podeGerarCompra: false, podeManifestar: false });
    expect(itens(await abrirMenu())).toEqual(["Vincular a uma conta", "Baixar XML", "Baixar PDF"]);
  });

  it("o resumo (sem XML) e a cancelada: Gerar compra desabilitado com o motivo; a cancelada também não se vincula", async () => {
    await montar(nfe({ temXml: false, temPdf: false, bloqueioCompra: "O XML completo ainda não chegou da SEFAZ." }));
    let menu = await abrirMenu();
    expect(menu.querySelector("[data-gerar-compra]")?.getAttribute("title")).toBe("O XML completo ainda não chegou da SEFAZ.");
    expect(menu.querySelector("[data-vincular-conta]")?.getAttribute("aria-disabled")).toBeNull();
    remontar();
    await montar(nfe({ cancelada: true, bloqueioCompra: "A nota foi cancelada pelo emitente." }));
    menu = await abrirMenu();
    expect(menu.querySelector("[data-gerar-compra]")?.getAttribute("aria-disabled")).toBe("true");
    expect(menu.querySelector("[data-vincular-conta]")?.getAttribute("title")).toBe("A nota foi cancelada pelo emitente.");
  });

  it("com a nota de compra: Abrir nota de compra (o link), sem Gerar nem Vincular", async () => {
    await montar(nfe({ situacao: "IMPORTADA", situacaoLabel: "Importada automaticamente", compra: { id: "nc1", situacao: "Importada" }, bloqueioCompra: "Esta nota já tem nota de compra." }));
    const menu = await abrirMenu();
    expect(itens(menu)).toEqual(["Abrir nota de compra", "Confirmar operação", "Desconhecer operação", "Operação não realizada", "Baixar XML", "Baixar PDF"]);
    expect(menu.querySelector("[data-abrir-compra]")?.getAttribute("href")).toBe("/estoque/notas/nc1");
  });

  it("quem lança no financeiro escolhe a Categoria e o Gerar financeiro na janela, com o aviso da conta parecida", async () => {
    respostas["GET /api/fiscal/recebidas/n1/compra"] = { status: 200, corpo: { categoriaId: null } };
    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 201, corpo: { notaCompraId: "nc7", nova: true, pronta: false } };
    await montar(nfe({ parecidas: [{ id: "cp1", numero: "CP-77", descricao: "Gás", fornecedor: "Refrigas", valor: 1453, vencimento: "2026-12-12", status: "PENDENTE" } as any] }));
    const menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    const janela = document.querySelector("[data-janela-gerar-compra]") as HTMLElement;
    expect(janela.querySelector("[data-aviso-parecida]")!.textContent).toContain("CP-77");
    expect(chamadas.some((c) => c.startsWith("POST"))).toBe(false);
    await act(async () => { (janela.querySelector("[data-confirmar-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    expect(chamadas).toContain('POST /api/fiscal/recebidas/n1/compra {"categoriaId":null,"gerarFinanceiro":true}');
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/nc7");
  });

  it("sem lançar no financeiro, Gerar compra: chama o servidor, avisa e abre a nota de compra; já importada à mão, avisa que ligou", async () => {
    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 201, corpo: { notaCompraId: "nc7", nova: true, fornecedor: "Refrigas" } };
    await montar(nfe(), { podeLancar: false });
    let menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas).toEqual(["POST /api/fiscal/recebidas/n1/compra"]);
    expect(avisos.toast).toHaveBeenCalledWith("Nota de compra criada. Confira os itens e lance.");
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/nc7");

    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 201, corpo: { notaCompraId: "nc3", nova: false, fornecedor: null } };
    menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    expect(avisos.toast).toHaveBeenLastCalledWith("Esta NF-e já estava em Notas fiscais de compra. As duas foram ligadas.");
    expect(nav.push).toHaveBeenLastCalledWith("/estoque/notas/nc3");
  });

  it("Gerar compra de quem não lança, com conta parecida: pergunta antes; cancelar não chama; erro do servidor vira aviso", async () => {
    const parecida = { id: "cp1", numero: "CP-77", descricao: "Gás", fornecedor: "Refrigas", valor: 1453, vencimento: "2026-12-12", status: "PENDENTE" };
    await montar(nfe({ parecidas: [parecida as any] }), { podeLancar: false });
    avisos.confirmar.mockResolvedValueOnce(false);
    let menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    expect((avisos.confirmar.mock.calls[0][0] as { mensagem: string }).mensagem).toBe("A conta CP-77 tem o mesmo fornecedor e o mesmo valor. Gerar a compra mesmo assim?");
    expect(chamadas).toEqual([]);

    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 409, corpo: { erro: "Esta nota já tem nota de compra." } };
    menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    expect(avisos.toast).toHaveBeenLastCalledWith("Esta nota já tem nota de compra.", "erro");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("Gerar compra de quem lança no financeiro: a janela avisa a conta parecida e manda a categoria e o Gerar financeiro", async () => {
    const parecida = { id: "cp1", numero: "CP-77", descricao: "Gás", fornecedor: "Refrigas", valor: 1453, vencimento: "2026-12-12", status: "PENDENTE" };
    respostas["GET /api/fiscal/recebidas/n1/compra"] = { status: 200, corpo: { categoriaId: "cat1" } };
    respostas["GET /api/cadastros/categorias-financeiras"] = { status: 200, corpo: [] };
    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 409, corpo: { erro: "Esta nota já tem nota de compra." } };
    await montar(nfe({ parecidas: [parecida as any] }));
    const menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-compra]") as HTMLElement).click(); });
    await esperar();
    const janela = document.querySelector("[data-janela-gerar-compra]") as HTMLElement;
    expect(janela.querySelector("[data-aviso-parecida]")?.textContent).toContain("A conta CP-77 tem o mesmo fornecedor e o mesmo valor.");
    expect(chamadas.filter((c) => c.startsWith("POST"))).toEqual([]);

    const gerar = () => act(async () => { (janela.querySelector("[data-confirmar-gerar-compra]") as HTMLElement).click(); });
    await gerar(); await esperar();
    expect(janela.querySelector("[role=alert]")?.textContent).toBe("Esta nota já tem nota de compra.");
    expect(nav.push).not.toHaveBeenCalled();

    respostas["POST /api/fiscal/recebidas/n1/compra"] = { status: 201, corpo: { notaCompraId: "nc7", nova: true, pronta: false } };
    await gerar(); await esperar();
    expect(chamadas.filter((c) => c.startsWith("POST")).at(-1)).toBe('POST /api/fiscal/recebidas/n1/compra {"categoriaId":"cat1","gerarFinanceiro":true}');
    expect(avisos.toast).toHaveBeenLastCalledWith("Nota de compra criada. Confira os itens e lance.");
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/nc7");
  });
});

describe("Reprocessar pela chave", () => {
  async function abrir() {
    const { ReprocessarChaves } = await import("@/components/fiscal/recebidas-acoes");
    const fechou = vi.fn();
    await act(async () => { root.render(createElement(ReprocessarChaves, { onFechar: fechou })); });
    const janela = document.querySelector("[data-reprocessar]") as HTMLElement;
    const campo = janela.querySelector("[data-chaves]") as HTMLTextAreaElement;
    const digitar = async (v: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, v);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const enviar = () => act(async () => { (janela.querySelector("[data-enviar-reprocessar]") as HTMLButtonElement).click(); });
    return { janela, digitar, enviar, fechou };
  }

  it("conta as chaves válidas, aponta a errada sem chamar o servidor e envia o texto como foi colado", async () => {
    respostas["POST /api/fiscal/recebidas/reprocessar"] = { status: 200, corpo: { enviadas: 2, jaNaLista: 0, protocolo: "p1" } };
    const { janela, digitar, enviar, fechou } = await abrir();
    await digitar(`${K4800}\n12345`);
    expect(janela.querySelector("[data-contagem-chaves]")?.textContent).toBe("1 chave válida, até 18 por vez.");
    await enviar();
    expect(janela.querySelector("[role=alert]")?.textContent).toBe("Confira esta chave: 12345");
    expect(chamadas).toEqual([]);

    await digitar(`${K4800}\n${K4610}`);
    await enviar();
    await esperar();
    expect(chamadas).toEqual([`POST /api/fiscal/recebidas/reprocessar ${JSON.stringify({ chaves: `${K4800}\n${K4610}` })}`]);
    expect(avisos.toast).toHaveBeenCalledWith("2 chaves enviadas à SEFAZ. A nota entra na próxima atualização da lista.");
    expect(fechou).toHaveBeenCalled();
  });

  it("vazio pede a chave; a recusa do servidor aparece na janela", async () => {
    respostas["POST /api/fiscal/recebidas/reprocessar"] = { status: 409, corpo: { erro: "Ligue a busca automática antes de reprocessar." } };
    const { janela, digitar, enviar, fechou } = await abrir();
    await enviar();
    expect(janela.querySelector("[role=alert]")?.textContent).toBe("Cole pelo menos uma chave de acesso de 44 números.");
    await digitar(K4610);
    await enviar();
    await esperar();
    expect(janela.querySelector("[role=alert]")?.textContent).toBe("Ligue a busca automática antes de reprocessar.");
    expect(fechou).not.toHaveBeenCalled();
  });
});
