// @vitest-environment happy-dom
/** Meu dia e Agenda abertos na tela: o aviso do escritório que chega (push) atualiza a lista na hora, sem sair e voltar. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MENSAGEM_PUSH_ABA } from "@/lib/push/sw";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

describe("a lista do app se atualiza quando o aviso chega", () => {
  let raiz: Root | null = null;
  afterEach(() => { act(() => raiz?.unmount()); raiz = null; vi.unstubAllGlobals(); });

  it("aviso recebido com o app na frente: relê; outra mensagem ou app fechado: não", async () => {
    const sw = new EventTarget();
    Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
    const { useAtualizarAoVoltar } = await import("@/components/tecnico/meu-dia");
    const carregar = vi.fn();
    const Tela = () => { useAtualizarAoVoltar(carregar); return null; };
    raiz = createRoot(document.createElement("div"));
    act(() => raiz!.render(createElement(Tela)));
    const chega = (data: unknown) => sw.dispatchEvent(new MessageEvent("message", { data }));
    chega({ tipo: "outra" });
    expect(carregar).not.toHaveBeenCalled();
    chega({ tipo: MENSAGEM_PUSH_ABA });
    expect(carregar).toHaveBeenCalledTimes(1);
    act(() => raiz!.unmount()); raiz = null;
    chega({ tipo: MENSAGEM_PUSH_ABA });
    expect(carregar).toHaveBeenCalledTimes(1);
  });
});
