// @vitest-environment happy-dom
/**
 * Frivo IA quando algo dá errado, na tela da conversa: a mensagem curta no lugar da resposta, o campo volta a
 * funcionar (o sistema segue sem a IA), e o aviso fixo abaixo da resposta quando um registro traz texto com cara de
 * instrução. A regra no servidor está em frivo-ia-falhas e frivo-ia-ataques-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { AVISO_TEXTO_SUSPEITO, ESPERA_MAXIMA_MS, MSG_FALHA } from "@/lib/ia/falhas-mensagens";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => {
  window.sessionStorage.clear();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.useRealTimers(); });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const montar = async () => {
  await act(async () => {
    root.render(createElement(ConversaFrivoIA, {
      pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: ["listar_os"] },
      sugestoes: [{ texto: "Quais OS estão abertas?", detalhe: "2 OS" }],
    }));
  });
  await esperar();
};
const perguntar = async () => {
  await act(async () => { document.querySelector<HTMLButtonElement>("[data-pergunta-pronta]")!.click(); });
  await esperar();
};
const campo = () => caixa.querySelector<HTMLTextAreaElement | HTMLInputElement>("textarea, input[type=text], input:not([type])")!;

describe("a conversa quando a Frivo IA falha", () => {
  it("fora do ar: a mensagem do servidor, curta, e o campo segue livre", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ erro: MSG_FALHA.fora_do_ar, falha: "fora_do_ar" }) }));
    await montar();
    await perguntar();
    expect(caixa.textContent).toContain(MSG_FALHA.fora_do_ar);
    expect(campo().disabled).toBe(false);
  });

  it("504 da hospedagem sem JSON: a mensagem sai do status", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: false, status: 504, json: async () => { throw new SyntaxError("html"); } }));
    await montar();
    await perguntar();
    expect(caixa.textContent).toContain(MSG_FALHA.lento);
  });

  it("limite (429): a mensagem com a ação", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    await montar();
    await perguntar();
    expect(caixa.textContent).toContain(MSG_FALHA.limite);
  });

  it("sem resposta em 70 s: a tela desiste, mostra a mensagem e libera o campo", async () => {
    (globalThis as any).fetch = vi.fn((_u: string, o: RequestInit) => new Promise((_ok, falha) => {
      o.signal!.addEventListener("abort", () => falha(new DOMException("abortado", "AbortError")));
    }));
    await montar();
    // o relógio falso só depois de montar (montar espera um setTimeout de verdade)
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-pergunta-pronta]")!.click(); });
    expect(caixa.textContent).toContain("Consultando o sistema");
    await act(async () => { vi.advanceTimersByTime(ESPERA_MAXIMA_MS); });
    await act(async () => { await Promise.resolve(); });
    expect(caixa.textContent).toContain(MSG_FALHA.lento);
    expect(caixa.textContent).not.toContain("Consultando o sistema");
  });

  it("sem rede: mensagem curta sem 'você' nem '!'", async () => {
    (globalThis as any).fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    await montar();
    await perguntar();
    const erro = caixa.textContent!;
    expect(erro).toContain("Sem conexão com o servidor. Tente de novo.");
    expect(erro).not.toMatch(/você|!/i);
  });

  it("registro com instrução escondida: a resposta e, abaixo, o aviso fixo do servidor (no máximo 2 linhas)", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ resposta: "A OS-108 está aberta.", listas: [], propostas: [], avisos: [AVISO_TEXTO_SUSPEITO, "b", "c", 3] }),
    }));
    await montar();
    await perguntar();
    const avisos = [...caixa.querySelectorAll("[data-aviso-ia]")].map((p) => p.textContent);
    expect(avisos).toEqual([AVISO_TEXTO_SUSPEITO, "b"]);
    expect(caixa.textContent).toContain("A OS-108 está aberta.");
  });

  it("resposta sem aviso não mostra a linha", async () => {
    (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ resposta: "Duas OS abertas.", listas: [] }) }));
    await montar();
    await perguntar();
    expect(caixa.querySelector("[data-aviso-ia]")).toBeNull();
  });
});
