// @vitest-environment happy-dom
/**
 * Projetos / obras (O-4, PR B): a resposta do cliente no link da medição, num DOM de verdade (o servidor é um substituto;
 * as regras e o banco estão em projetos-medicoes-pg):
 *  - aprovar pede o nome; a assinatura só quando a obra pede, cada erro no seu campo;
 *  - o corpo que vai ao servidor; recusar pede o motivo.
 * O quadro de assinatura é trocado por um falso (o happy-dom não desenha canvas). Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ refresh: vi.fn() }));
const quadro = vi.hoisted(() => ({ vazio: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    isEmpty() { return quadro.vazio; }
    clear() { quadro.vazio = true; }
    render() { return React.createElement("canvas", { "data-quadro-falso": "1" }); }
  }
  return { default: QuadroFalso };
});
vi.mock("@/lib/assinatura-quadro", () => ({ useAssinaturaPreservada: () => {}, exportarAssinatura: () => "data:image/png;base64,QVNTSU5BVFVSQQ==" }));

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; corpo: any }[];
beforeEach(() => {
  quadro.vazio = true; navegacao.refresh.mockClear(); pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
async function montar(pedeAssinatura: boolean) {
  const { AprovacaoMedicaoObra } = await import("@/components/projetos/aprovacao-medicao-obra");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(AprovacaoMedicaoObra, { token: "tok-ficticio", pedeAssinatura, titulo: "Medição 2" })); });
  await esperar();
}

describe("a resposta do cliente no link da medição", () => {
  it("a obra pede assinatura: o nome e a assinatura no campo; aprovado, o corpo e a tela relida", async () => {
    await montar(true);
    await clicar($("[data-enviar-resposta]"));
    expect(texto($("[data-aprovacao-obra]"))).toContain("Informe o nome de quem aprova.");
    expect(texto($("[data-aprovacao-obra]"))).toContain("Assine no quadro.");
    expect(pedidos).toHaveLength(0);
    await digitar($("[data-link-nome]"), "Marta Lins (fictícia)");
    await digitar($("[data-campo-documento]"), "Síndica");
    quadro.vazio = false;
    await clicar($("[data-enviar-resposta]"));
    expect(pedidos).toEqual([{ url: "/api/publico/obras/medicoes/tok-ficticio/aprovar", corpo: { nome: "Marta Lins (fictícia)", documento: "Síndica", assinaturaUrl: "data:image/png;base64,QVNTSU5BVFVSQQ==" } }]);
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("a obra não pede assinatura: sem quadro, só o nome; recusar pede o motivo", async () => {
    await montar(false);
    expect($("[data-quadro-assinatura]")).toBeNull();
    await digitar($("[data-link-nome]"), "Marta Lins (fictícia)");
    await clicar($("[data-enviar-resposta]"));
    expect(pedidos[0]).toEqual({ url: "/api/publico/obras/medicoes/tok-ficticio/aprovar", corpo: { nome: "Marta Lins (fictícia)", documento: null, assinaturaUrl: null } });
    await clicar($("[data-resposta='recusar']"));
    await clicar($("[data-enviar-resposta]"));
    expect(texto($("[data-aprovacao-obra]"))).toContain("Informe o motivo da recusa.");
    expect(pedidos).toHaveLength(1);
    await digitar($("[data-campo-motivo-recusa]"), "O duto do 3º andar não foi concluído");
    await clicar($("[data-enviar-resposta]"));
    expect(pedidos[1]).toEqual({ url: "/api/publico/obras/medicoes/tok-ficticio/recusar", corpo: { nome: "Marta Lins (fictícia)", motivo: "O duto do 3º andar não foi concluído" } });
  });
});
