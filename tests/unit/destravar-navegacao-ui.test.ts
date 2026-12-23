// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DESTRAVAR_MS, useDestravarNavegacao } from "@/components/listagem/use-destravar-navegacao";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let desenhos = 0;
function Lista({ pendente }: { pendente: boolean }) {
  useDestravarNavegacao(pendente);
  desenhos++;
  return null;
}
const mostrar = (pendente: boolean) => act(async () => { raiz.render(createElement(Lista, { pendente })); });
const passar = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

describe("troca de filtro que o Next recebe e não desenha", () => {
  beforeEach(() => { vi.useFakeTimers(); raiz = createRoot(document.createElement("div")); });
  afterEach(async () => { await act(async () => raiz.unmount()); vi.useRealTimers(); });

  it("esperando a resposta, a lista se atualiza de tempo em tempo; pronta, para", async () => {
    await mostrar(true);
    desenhos = 0;
    await passar(DESTRAVAR_MS);
    expect(desenhos).toBe(1);
    await passar(DESTRAVAR_MS);
    expect(desenhos).toBe(2);
    await mostrar(false);
    desenhos = 0;
    await passar(DESTRAVAR_MS * 5);
    expect(desenhos).toBe(0);
  });

  it("parada, não gasta nada", async () => {
    await mostrar(false);
    desenhos = 0;
    await passar(DESTRAVAR_MS * 5);
    expect(desenhos).toBe(0);
  });
});
