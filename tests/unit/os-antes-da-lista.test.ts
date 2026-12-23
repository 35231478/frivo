/** A OS aberta por link sai antes da lista que fica por baixo dela (23/12, docs/varredura/velocidade.md) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fora do servidor do React, `cache` não guarda nada: aqui ele guarda por "pedido" (um valor até o próximo teste)
const pedido = vi.hoisted(() => ({ valor: undefined as unknown }));
vi.mock("react", async (real) => ({ ...(await real<typeof import("react")>()), cache: (f: () => unknown) => () => (pedido.valor ??= f()) }));
import { ESPERA_MAXIMA_MS, esperarOs, osPronta } from "@/lib/os/os-antes-da-lista";

beforeEach(() => { pedido.valor = undefined; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const espiar = () => { const e = { comecou: false }; void esperarOs().then(() => { e.comecou = true; }); return e; };

describe("a lista por baixo da OS", () => {
  it("começa quando a OS termina", async () => {
    const lista = espiar();
    await vi.advanceTimersByTimeAsync(300); expect(lista.comecou).toBe(false);
    osPronta(); await vi.advanceTimersByTimeAsync(0); expect(lista.comecou).toBe(true);
  });
  it("a OS que terminou antes não segura a lista", async () => {
    osPronta(); const lista = espiar(); await vi.advanceTimersByTimeAsync(0); expect(lista.comecou).toBe(true);
  });
  it("sem o aviso, a lista vem mesmo assim", async () => {
    const lista = espiar(); await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS + 10); expect(lista.comecou).toBe(true);
  });
});
