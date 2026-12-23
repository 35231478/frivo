// @vitest-environment happy-dom
/**
 * NF-e de produto (PR4) — cancelar e carta de correção na aba Cobrança do orçamento, num DOM de verdade, com o
 * servidor simulado no fetch:
 *  - a nota emitida mostra "Carta de correção" e "Cancelar NF-e"; a em transmissão, não;
 *  - cancelar: o prazo aparece; o botão só acende com 15 caracteres; cancelada, a nota vai para a lista das
 *    canceladas e o "Emitir NF-e" volta; a recusa mostra o motivo e não fecha;
 *  - fora do prazo: o diálogo diz por quê e a saída (devolução), sem botão aceso;
 *  - carta: começa com o texto da última registrada (a nova substitui a anterior); igual não envia; enviada, mostra
 *    "aguardando a SEFAZ"; recusada, o motivo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const nota = (extra: Record<string, unknown> = {}) => ({
  id: "nf1", status: "CONCLUIDO", serie: 1, numero: 12, chave: "35261212345678000190550010000000121000000121", protocolo: "135260000000012",
  motivo: null, autorizadaEm: horasAtras(2), valorTotal: "1800.00", destNome: "Escola Técnica Exemplo (fictícia)", tentativa: 0,
  cancelamentoStatus: null, cancelamentoJustificativa: null, cancelamentoMotivo: null, canceladaEm: null, correcoes: [], ...extra,
});
const LISTA = "GET /api/fiscal/nfe?origem=ORCAMENTO&id=o1";

let root: Root;
let caixa: HTMLDivElement;
let rotas: Record<string, { status: number; corpo: unknown }>;
let pedidos: { metodo: string; url: string; corpo: any }[];
beforeEach(() => {
  pedidos = [];
  rotas = { [LISTA]: { status: 200, corpo: { notas: [nota()] } } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url, corpo: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = rotas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "rota não simulada" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function montar() {
  const { NfeDaOrigem } = await import("@/components/fiscal/emitir-nfe");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(NfeDaOrigem, { origem: { tipo: "ORCAMENTO", id: "o1" } })); });
  await esperar(30);
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(30); };
async function digitar(el: HTMLTextAreaElement | null, valor: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const botao = (acao: string) => $(`[data-acao="${acao}"]`) as HTMLButtonElement | null;

describe("cancelar a NF-e", () => {
  it("emitida mostra as duas ações; em transmissão, não", async () => {
    await montar();
    expect(botao("abrir-cancelar-nfe")).toBeTruthy();
    expect(botao("abrir-cce")).toBeTruthy();
    act(() => root.unmount());
    rotas[LISTA] = { status: 200, corpo: { notas: [nota({ status: "PROCESSANDO", autorizadaEm: null })] } };
    await montar();
    expect(botao("abrir-cancelar-nfe")).toBeNull();
    expect(botao("abrir-cce")).toBeNull();
  });

  it("prazo à vista, 15 caracteres para acender; cancelada vai para a lista e o Emitir NF-e volta", async () => {
    await montar();
    await clicar(botao("abrir-cancelar-nfe"));
    expect(txt($("[data-prazo-cancelamento]"))).toMatch(/Prazo para cancelar: até \d{2}\/\d{2}\/\d{4}/);
    expect(botao("cancelar-nfe")!.disabled).toBe(true);
    await digitar($("[data-campo=justificativa]") as HTMLTextAreaElement, "Cliente errado");
    expect(txt($("[data-contador]"))).toBe("14 de 15 a 255 caracteres");
    expect(botao("cancelar-nfe")!.disabled).toBe(true);
    await digitar($("[data-campo=justificativa]") as HTMLTextAreaElement, "Nota emitida com o cliente errado");
    expect(botao("cancelar-nfe")!.disabled).toBe(false);
    const cancelada = nota({ status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoJustificativa: "Nota emitida com o cliente errado", canceladaEm: horasAtras(0) });
    rotas["POST /api/fiscal/nfe/nf1/cancelar"] = { status: 200, corpo: { nota: cancelada } };
    rotas[LISTA] = { status: 200, corpo: { notas: [cancelada] } };
    await clicar(botao("cancelar-nfe"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === "/api/fiscal/nfe/nf1/cancelar")?.corpo).toEqual({ justificativa: "Nota emitida com o cliente errado" });
    expect($("[data-cancelar-nfe]")).toBeNull();
    expect(txt($("[data-nfe-canceladas]"))).toMatch(/Cancelada em .*: Nota emitida com o cliente errado/);
    expect(botao("abrir-emitir-nfe")).toBeTruthy();
    expect($("[data-nfe-vazio]")).toBeNull();
  });

  it("recusa: o motivo aparece no diálogo e na nota, que segue emitida", async () => {
    await montar();
    await clicar(botao("abrir-cancelar-nfe"));
    await digitar($("[data-campo=justificativa]") as HTMLTextAreaElement, "Nota emitida com o cliente errado");
    const recusada = nota({ cancelamentoStatus: "REJEITADO", cancelamentoMotivo: "Rejeição: NF-e já tem evento de circulação de mercadoria" });
    rotas["POST /api/fiscal/nfe/nf1/cancelar"] = { status: 200, corpo: { nota: recusada } };
    rotas[LISTA] = { status: 200, corpo: { notas: [recusada] } };
    await clicar(botao("cancelar-nfe"));
    expect(txt($("[data-erro-evento]"))).toMatch(/circulação de mercadoria/);
    expect(txt($("[data-cancelamento-recusado]"))).toMatch(/Cancelamento recusado: Rejeição/);
  });

  it("fora do prazo: diz por quê e a saída, sem botão aceso", async () => {
    rotas[LISTA] = { status: 200, corpo: { notas: [nota({ autorizadaEm: horasAtras(30) })] } };
    await montar();
    await clicar(botao("abrir-cancelar-nfe"));
    expect(txt($("[data-cancelar-bloqueado]"))).toMatch(/24 h da autorização.*NF-e de devolução/);
    expect(botao("cancelar-nfe")!.disabled).toBe(true);
  });

  it("cancelamento pedido: 'aguardando a SEFAZ', sem as ações, com Atualizar situação", async () => {
    rotas[LISTA] = { status: 200, corpo: { notas: [nota({ cancelamentoStatus: "PENDENTE" })] } };
    await montar();
    expect(txt($("[data-cancelamento-pendente]"))).toMatch(/Aguardando a SEFAZ/);
    expect(botao("abrir-cancelar-nfe")).toBeNull();
    expect(botao("consultar-nfe")).toBeTruthy();
  });
});

describe("carta de correção", () => {
  const CORR = "O endereço de entrega é Rua das Acácias, 200, sala 3";
  it("começa com o texto da última registrada; igual não envia; enviada mostra aguardando", async () => {
    rotas[LISTA] = { status: 200, corpo: { notas: [nota({ correcoes: [{ id: "c1", sequencia: 1, correcao: CORR, status: "CONCLUIDO", motivo: null, criadoEm: horasAtras(1) }] })] } };
    await montar();
    expect(txt($("[data-cce-ultima]"))).toBe("Carta de correção 1: registrada");
    await clicar(botao("abrir-cce"));
    expect(($("[data-campo=correcao]") as HTMLTextAreaElement).value).toBe(CORR);
    expect(txt($("[data-prazo-cce]"))).toMatch(/1 de 20 cartas usadas/);
    expect(botao("enviar-cce")!.disabled).toBe(true);
    const CORR2 = `${CORR}; volumes: 2 caixas`;
    await digitar($("[data-campo=correcao]") as HTMLTextAreaElement, CORR2);
    const enviada = nota({ correcoes: [{ id: "c2", sequencia: 2, correcao: CORR2, status: "PENDENTE", motivo: null, criadoEm: horasAtras(0) }, { id: "c1", sequencia: 1, correcao: CORR, status: "CONCLUIDO", motivo: null, criadoEm: horasAtras(1) }] });
    rotas["POST /api/fiscal/nfe/nf1/correcao"] = { status: 200, corpo: { nota: enviada } };
    rotas[LISTA] = { status: 200, corpo: { notas: [enviada] } };
    await clicar(botao("enviar-cce"));
    expect(pedidos.find((p) => p.url === "/api/fiscal/nfe/nf1/correcao")?.corpo).toEqual({ correcao: CORR2 });
    expect($("[data-cce-nfe]")).toBeNull();
    expect(txt($("[data-cce-ultima]"))).toBe("Carta de correção 2: aguardando a SEFAZ");
    // carta pendente: abrir de novo diz para aguardar
    await clicar(botao("abrir-cce"));
    expect(txt($("[data-cce-bloqueada]"))).toMatch(/anterior ainda está com a SEFAZ/);
  });

  it("recusada: o motivo fica na nota; erro do servidor aparece no diálogo", async () => {
    rotas[LISTA] = { status: 200, corpo: { notas: [nota({ correcoes: [{ id: "c1", sequencia: 1, correcao: CORR, status: "REJEITADO", motivo: "Rejeição: CC-e com campo não permitido", criadoEm: horasAtras(1) }] })] } };
    await montar();
    expect(txt($("[data-cce-ultima]"))).toMatch(/recusada.*campo não permitido/);
    await clicar(botao("abrir-cce"));
    expect(($("[data-campo=correcao]") as HTMLTextAreaElement).value).toBe("");
    await digitar($("[data-campo=correcao]") as HTMLTextAreaElement, CORR);
    rotas["POST /api/fiscal/nfe/nf1/correcao"] = { status: 409, corpo: { erro: "O prazo da carta de correção (30 dias da autorização) acabou." } };
    await clicar(botao("enviar-cce"));
    expect(txt($("[data-erro-evento]"))).toMatch(/30 dias/);
    expect($("[data-cce-nfe]")).toBeTruthy();
  });
});
