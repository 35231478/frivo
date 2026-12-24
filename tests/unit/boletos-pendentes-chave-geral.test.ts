/**
 * A rotina dos pedidos de boleto do Inter (de 15 em 15 minutos) sem a chave geral do ambiente: responde na hora e não toca
 * no banco de dados, para o Neon poder dormir. O prisma daqui anota qualquer uso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const usos = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy({}, { get: (_, modelo) => new Proxy(() => {}, {
    get: (_f, op) => async () => { usos.push(`${String(modelo)}.${String(op)}`); return []; },
    apply: async () => { usos.push(String(modelo)); return []; },
  }) }),
}));

const chamar = async (segredo = "segredo-do-cron") => {
  const { GET } = await import("@/app/api/cron/boletos-pendentes/route");
  const r = await GET(new NextRequest("http://x/api/cron/boletos-pendentes", { headers: { authorization: `Bearer ${segredo}` } }));
  return { status: r.status, json: await r.json() };
};

describe("rotina dos boletos sem resposta: a chave geral do ambiente", () => {
  beforeEach(() => { usos.length = 0; vi.stubEnv("CRON_SECRET", "segredo-do-cron"); });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["", "0", "true"])("BOLETO_INTER_CONFIRMAR=%j: responde na hora, sem nenhuma consulta", async (valor) => {
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", valor);
    expect(await chamar()).toEqual({ status: 200, json: { ok: true, desligada: true } });
    expect(usos).toEqual([]);
  });

  it("BOLETO_INTER_CONFIRMAR=1: procura as empresas com a chave ligada", async () => {
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
    expect(await chamar()).toEqual({ status: 200, json: { ok: true, empresas: {} } });
    expect(usos).toEqual(["integracaoInter.findMany"]);
  });

  it("sem o segredo do cron continua recusando", async () => {
    expect((await chamar("outro")).status).toBe(401);
    expect(usos).toEqual([]);
  });
});
