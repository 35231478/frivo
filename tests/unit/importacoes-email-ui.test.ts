// @vitest-environment happy-dom
/**
 * IMPORTAÇÕES › e-mail de entrada — o botão "E-mail" e a janela da caixa num DOM de verdade: sem endereço ainda, salvar
 * manda a lista e mostra o endereço criado; a recusa do servidor aparece no campo; a última recusa aparece; copiar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TelaCaixaEmail } from "@/lib/importacoes/email-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/financeiro/importacoes", useSearchParams: () => new URLSearchParams() }));

const SEM: TelaCaixaEmail = { ligado: true, endereco: null, ativa: false, remetentes: [], ultimaRecusa: null, ultimaRecusaEm: null };
const COM: TelaCaixaEmail = {
  ligado: true, endereco: "notas-abcdefgh23@entrada.exemplo.test", ativa: true, remetentes: ["ana@contabil.test"],
  ultimaRecusa: "estranho@golpe.test: remetente não autorizado.", ultimaRecusaEm: "2026-12-22T12:00:00.000Z",
};

let caixa: HTMLDivElement;
let root: Root;
let resposta: { status: number; corpo: unknown };
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  avisos.toast.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function abrir(inicial: TelaCaixaEmail) {
  const { BotaoCaixaEmail } = await import("@/components/financeiro/importacoes/caixa-email");
  await act(async () => { root.render(createElement(BotaoCaixaEmail, { inicial })); });
  await act(async () => { q("[data-abrir-caixa-email]")!.click(); });
}
const clicar = (sel: string) => act(async () => { q(sel)!.click(); await new Promise((r) => setTimeout(r, 0)); });
function digitar(sel: string, valor: string) {
  const el = q(sel) as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => { setter.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}

describe("Receber por e-mail (janela da caixa)", () => {
  it("sem endereço ainda: salvar manda a lista e mostra o endereço criado", async () => {
    await abrir(SEM);
    expect(q("[data-sem-endereco]")!.textContent).toBe("O endereço é criado ao salvar.");
    expect(q("[data-trocar-endereco]")).toBeNull();
    digitar("[data-remetentes-caixa]", "ana@contabil.test\n@nuvemconta.test");
    resposta = { status: 200, corpo: { ...COM, remetentes: ["ana@contabil.test", "@nuvemconta.test"], ultimaRecusa: null } };
    await clicar("[data-salvar-caixa]");
    expect(chamadas).toEqual([{ url: "/api/contas-pagar/importacoes/email", metodo: "PUT", corpo: { ativa: true, remetentes: ["ana@contabil.test", "@nuvemconta.test"], trocarEndereco: false } }]);
    expect(q("[data-endereco-caixa]")!.textContent).toBe("notas-abcdefgh23@entrada.exemplo.test");
    expect(avisos.toast).toHaveBeenLastCalledWith("Recebimento por e-mail salvo.");
    expect(refresh).toHaveBeenCalled();
  });

  it("a recusa do servidor aparece no campo; a última recusa e o copiar", async () => {
    await abrir(COM);
    expect(q("[data-ultima-recusa]")!.textContent).toContain("estranho@golpe.test: remetente não autorizado.");
    resposta = { status: 400, corpo: { erro: "Confira os remetentes: contabil. Use o e-mail inteiro ou @dominio.com.br." } };
    digitar("[data-remetentes-caixa]", "contabil");
    await clicar("[data-salvar-caixa]");
    expect(document.body.textContent).toContain("Confira os remetentes: contabil.");
    const escrever = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    await clicar("[data-copiar-endereco]");
    expect(escrever).toHaveBeenCalledWith("notas-abcdefgh23@entrada.exemplo.test");
    expect(avisos.toast).toHaveBeenLastCalledWith("Endereço copiado.");
  });

  it("gerar outro endereço pergunta antes e manda o pedido de troca", async () => {
    await abrir(COM);
    resposta = { status: 200, corpo: { ...COM, endereco: "notas-zyxwvutsrq@entrada.exemplo.test" } };
    await clicar("[data-trocar-endereco]");
    expect(avisos.confirmar).toHaveBeenCalled();
    expect(chamadas[0].corpo).toMatchObject({ trocarEndereco: true, ativa: true, remetentes: ["ana@contabil.test"] });
    expect(q("[data-endereco-caixa]")!.textContent).toBe("notas-zyxwvutsrq@entrada.exemplo.test");
  });
});
