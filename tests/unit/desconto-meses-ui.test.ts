// @vitest-environment happy-dom
/**
 * A janela "Desconto por alguns meses" (Outras ações do contrato): a prévia de cada cobrança antes de gravar, quando o
 * valor cheio volta, tirar o desconto e a recusa do servidor sem fechar a janela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JanelaDescontoMeses } from "@/components/contratos/desconto-meses";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/contratos/ct1", useSearchParams: () => new URLSearchParams() }));

const prev = (mes: number, valor = 1000) => ({ id: `cr${mes}`, ano: 2027, mes, vencimento: `2027-${String(mes).padStart(2, "0")}-10`, valor, cheio: 1000 });
const $ = (s: string) => document.body.querySelector<HTMLElement>(s);
const txt = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
let root: Root, fechou = 0, enviados: any[] = [], previstas: any[] = [], limite: any = null, resposta = { status: 200, corpo: { ok: true, cobrancas: 3 } as any };

async function digitar(sel: string, valor: string) {
  const el = $(sel) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const clicar = (sel: string) => act(async () => { $(sel)!.click(); });

beforeEach(async () => {
  fechou = 0; enviados = []; limite = null; previstas = [prev(1), prev(2), prev(3), prev(4)]; resposta = { status: 200, corpo: { ok: true, cobrancas: 3 } };
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    if (init?.method === "POST") { enviados.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(resposta.corpo), { status: resposta.status }); }
    return new Response(JSON.stringify({ previstas, limite }), { status: 200 });
  }));
});
const abrir = async () => {
  const div = document.body.appendChild(document.createElement("div"));
  root = createRoot(div);
  await act(async () => { root.render(createElement(JanelaDescontoMeses, { contratoId: "ct1", numero: "CT-1", onFechar: () => { fechou++; } })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

describe("desconto por alguns meses", () => {
  it("mostra cada cobrança com o antes e o depois e quando volta; grava o que a prévia mostrou", async () => {
    await abrir();
    expect(($("[data-aplicar-desconto]") as HTMLButtonElement).disabled).toBe(true);
    await digitar("[data-desconto-valor]", "10");
    const linhas = [...document.body.querySelectorAll("[data-previa-desconto] li")].map(txt);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toBe("01/2027 · vence 10/01/2027R$ 1.000,00 R$ 900,00");
    expect(txt($("[data-previa-desconto] p"))).toBe("Em 04/2027, volta sozinho ao valor cheio. O que já foi faturado não muda.");
    expect($("[data-tirar-desconto]")).toBeNull();
    await clicar("[data-aplicar-desconto]");
    expect(enviados).toEqual([{ acao: "APLICAR", ano: 2027, mes: 1, meses: 3, tipo: "PERCENTUAL", valor: 10 }]);
    expect(fechou).toBe(1);
  });
  it("desconto de 100% não passa; a recusa do servidor não fecha a janela", async () => {
    await abrir();
    await digitar("[data-desconto-valor]", "100");
    expect(txt($("[data-erro-desconto]"))).toBe("O desconto precisa ser menor que 100%.");
    expect(($("[data-aplicar-desconto]") as HTMLButtonElement).disabled).toBe(true);
    await digitar("[data-desconto-valor]", "10");
    resposta = { status: 409, corpo: { erro: "Uma dessas cobranças acabou de ser faturada. Confira de novo." } };
    await clicar("[data-aplicar-desconto]");
    expect(fechou).toBe(0);
  });
  it("contrato sem término: avisa até onde o desconto vai, antes de gravar", async () => {
    limite = { ano: 2027, mes: 4 };
    await abrir();
    await digitar("[data-desconto-valor]", "10");
    expect($("[data-erro-desconto]")).toBeNull();
    await digitar("[data-desconto-meses]", "5");
    expect(txt($("[data-erro-desconto]"))).toBe("As cobranças previstas vão até 04/2027: o desconto vai no máximo até lá.");
  });
  it("com desconto dado, oferece tirar; sem cobrança prevista, diz isso", async () => {
    previstas = [prev(1, 900), prev(2, 900), prev(3)];
    await abrir();
    expect(txt($("[data-tirar-desconto]"))).toBe("Tirar o desconto das 2 cobranças desses meses");
    await clicar("[data-tirar-desconto]");
    expect(enviados).toEqual([{ acao: "TIRAR", ano: 2027, mes: 1, meses: 3 }]);
    await act(async () => root.unmount());
    previstas = [];
    await abrir();
    expect(txt($("[data-sem-previstas]"))).toBe("Este contrato não tem cobrança prevista para dar desconto.");
  });
});
