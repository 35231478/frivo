/**
 * Banco sem resposta: a chamada ao Inter desiste no limite e o Testar conexão volta com a causa (antes ficava
 * preso para sempre, e a tela de integração nunca mostrava "Com erro").
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";

const rede = vi.hoisted(() => ({ limite: 0, destruida: null as Error | null }));
vi.mock("@/lib/prisma", () => ({
  prisma: { integracaoInter: { findUnique: vi.fn(async () => ({ ativo: true, ambiente: "PRODUCAO", clientId: "id", clientSecret: "s", certificado: "c", chavePrivada: "k", contaCorrente: "1" })) } },
}));
vi.mock("@/lib/crypto", () => ({ descriptografar: (v: string | null) => v }));
vi.mock("https", () => {
  const request = vi.fn(() => {
    // O banco aceita a conexão e nunca responde
    const req: any = new EventEmitter();
    req.write = vi.fn(); req.end = vi.fn();
    req.destroy = (e: Error) => { rede.destruida = e; queueMicrotask(() => req.emit("error", e)); };
    req.setTimeout = (ms: number, aoEsgotar: () => void) => { rede.limite = ms; queueMicrotask(aoEsgotar); return req; };
    return req;
  });
  return { default: { request }, request };
});

describe("Inter sem resposta", () => {
  it("desiste no limite e o Testar conexão diz que o banco não respondeu", async () => {
    const { testarConexaoInter, LIMITE_RESPOSTA_MS } = await import("@/lib/inter-api");
    expect(await testarConexaoInter("e1")).toEqual({ ok: false, erro: "O banco não respondeu em 20 s." });
    expect([rede.limite, LIMITE_RESPOSTA_MS]).toEqual([20_000, 20_000]);
    expect(rede.destruida?.message).toBe("O banco não respondeu em 20 s.");
  });
});
