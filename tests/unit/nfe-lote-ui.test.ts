// @vitest-environment happy-dom
/**
 * NF-e de produto em lote (PR3b) — o diálogo, num DOM de verdade, com o servidor simulado no fetch:
 *  - conferência: cada receita diz se está pronta, o que falta (com o atalho) ou se já tem nota; o resumo diz quantas
 *    saem e a partir de que número; o botão leva a contagem;
 *  - emitir manda SÓ as prontas; o resultado mostra cada nota com a situação; a com falha mostra o motivo e
 *    "Enviar de novo" (o mesmo número);
 *  - o que falta no emitente aparece uma vez, em cima, e o botão fica apagado;
 *  - a conexão que cai no envio confere de novo (mostra o que já saiu).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));

const pronta = (id: string, destinatario: string, valorTotal: number) => ({
  origem: { tipo: "RECEITA", id }, rotulo: `Receita ${id.toUpperCase()}`, link: `/financeiro/contas-receber?conta=${id}`, destinatario,
  naturezaNome: "Venda a não contribuinte", valorTotal, itens: 2, pendencias: [], avisos: [], notaExistente: null, pronta: true,
});
const CONFERENCIA = {
  origens: [
    pronta("cr1", "Escola Técnica Exemplo (fictícia)", 1800),
    { ...pronta("cr2", "Secretaria Exemplo (fictícia)", 40), pronta: false, valorTotal: 40,
      pendencias: [{ area: "item", texto: "Suporte sem NCM (fictício): produto sem NCM.", link: "/configuracoes?aba=cadastros&secao=produtos&q=Suporte", rotuloLink: "Abrir o produto" }] },
    { ...pronta("cr3", "Centro Cultural Exemplo (fictício)", 900), pronta: false, notaExistente: { id: "nfx", status: "CONCLUIDO", serie: 1, numero: 7 } },
    pronta("cr4", "Instituto Exemplo (fictício)", 3600),
  ],
  pendenciasEmitente: [], serie: { serie: 1, proximoNumero: 12 }, prontas: 2,
};
const nota = (id: string, numero: number, status: string, motivo: string | null = null) =>
  ({ id, status, serie: 1, numero, chave: null, protocolo: null, motivo, autorizadaEm: null, valorTotal: "100.00", destNome: "x", tentativa: 0 });

let root: Root;
let caixa: HTMLDivElement;
let rotas: Record<string, { status: number; corpo: unknown } | "rede">;
let pedidos: { metodo: string; url: string; corpo: any }[];

beforeEach(() => {
  pedidos = [];
  rotas = { "POST /api/fiscal/nfe/lote/conferir": { status: 200, corpo: CONFERENCIA } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url, corpo: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = rotas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "rota não simulada" } };
    if (r === "rede") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const ORIGENS = ["cr1", "cr2", "cr3", "cr4"].map((id) => ({ tipo: "RECEITA" as const, id }));
async function montar(onConcluido = vi.fn()) {
  const { EmitirNfeLote } = await import("@/components/fiscal/emitir-nfe-lote");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(EmitirNfeLote, { origens: ORIGENS, aberto: true, onFechar: () => {}, onConcluido })); });
  await esperar(30);
  return onConcluido;
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(30); };

describe("Emitir NF-e em lote", () => {
  it("confere: prontas, o que falta com atalho e a que já tem nota; o botão leva a contagem e o número inicial", async () => {
    await montar();
    expect($("[data-homologacao]")).not.toBeNull();
    expect(pedidos[0]).toMatchObject({ metodo: "POST", url: "/api/fiscal/nfe/lote/conferir", corpo: { origens: ORIGENS } });
    expect(txt($("[data-resumo-conferencia]"))).toBe("2 de 4 prontas para emitir · Série 001, a partir do nº 000.000.012");
    expect($("[data-conferida=cr1]")!.hasAttribute("data-pronta")).toBe(true);
    const falta = $("[data-conferida=cr2] [data-pendencias-origem] a") as HTMLAnchorElement;
    expect(falta.getAttribute("href")).toBe("/configuracoes?aba=cadastros&secao=produtos&q=Suporte");
    expect(txt(falta)).toBe("Abrir o produto");
    expect(txt($("[data-conferida=cr3]"))).toContain("Já tem NF-e: Série 001, nº 000.000.007. Fica de fora.");
    expect(txt($("[data-acao=emitir-lote]"))).toBe("Emitir 2 NF-e");
  });

  it("emite só as prontas; cada nota mostra a situação; a com falha mostra o motivo e reenvia com o mesmo número", async () => {
    rotas["POST /api/fiscal/nfe/lote"] = { status: 200, corpo: { resultados: [
      { origem: { tipo: "RECEITA", id: "cr1" }, nota: nota("nf1", 12, "PROCESSANDO"), erro: null, pendencias: [] },
      { origem: { tipo: "RECEITA", id: "cr4" }, nota: nota("nf2", 13, "REJEITADO", "CEP do destinatário inválido."), erro: null, pendencias: [] },
    ] } };
    rotas["POST /api/fiscal/nfe/nf2/reenviar"] = { status: 200, corpo: { nota: { ...nota("nf2", 13, "PROCESSANDO"), tentativa: 1 } } };
    const onConcluido = await montar();
    await clicar($("[data-acao=emitir-lote]"));
    const envio = pedidos.find((p) => p.url === "/api/fiscal/nfe/lote");
    expect(envio?.corpo.origens.map((o: any) => o.id)).toEqual(["cr1", "cr4"]);
    expect(onConcluido).toHaveBeenCalled();
    expect(txt($("[data-resumo-lote]"))).toBe("2 de 2 enviadas. Cada nota mostra a situação abaixo.");
    expect($("[data-resultado-lote=cr1]")!.getAttribute("data-situacao")).toBe("PROCESSANDO");
    expect(txt($("[data-resultado-lote=cr1]"))).toContain("Série 001, nº 000.000.012");
    expect(txt($("[data-resultado-lote=cr4] [data-motivo-nfe]"))).toBe("CEP do destinatário inválido.");
    await clicar($("[data-resultado-lote=cr4] [data-acao=reenviar-nfe]"));
    expect(pedidos.some((p) => p.url === "/api/fiscal/nfe/nf2/reenviar" && p.metodo === "POST")).toBe(true);
    expect($("[data-resultado-lote=cr4]")!.getAttribute("data-situacao")).toBe("PROCESSANDO");
    expect(txt($("[data-resultado-lote=cr4]"))).toContain("nº 000.000.013");
  });

  it("falta no emitente: aparece uma vez, em cima, e o botão fica apagado", async () => {
    rotas["POST /api/fiscal/nfe/lote/conferir"] = { status: 200, corpo: {
      ...CONFERENCIA, prontas: 0, origens: CONFERENCIA.origens.map((o) => ({ ...o, pronta: false })),
      pendenciasEmitente: [{ area: "emitente", texto: "A empresa está sem inscrição estadual: a NF-e de produto exige.", link: "/configuracoes", rotuloLink: "Abrir Dados da empresa" }],
    } };
    await montar();
    expect(document.body.querySelectorAll("[data-pendencias-nfe]")).toHaveLength(1);
    expect(txt($("[data-pendencias-nfe]"))).toContain("sem inscrição estadual");
    expect($("[data-acao=emitir-lote]")!.hasAttribute("disabled")).toBe(true);
  });

  it("a conexão cai no envio: avisa e confere de novo", async () => {
    rotas["POST /api/fiscal/nfe/lote"] = "rede";
    await montar();
    await clicar($("[data-acao=emitir-lote]"));
    expect(txt($("[data-erro-lote]"))).toBe("A conexão caiu durante o envio. Confira abaixo o que já saiu.");
    expect(pedidos.filter((p) => p.url === "/api/fiscal/nfe/lote/conferir")).toHaveLength(2);
  });
});
