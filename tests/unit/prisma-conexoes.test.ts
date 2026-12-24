/**
 * O limite de conexões do banco na Vercel (lib/prisma-conexoes), aplicado pelo cliente de verdade (lib/prisma):
 * só com o endereço do -pooler e sem limite já definido; no resto, o endereço fica como está. E ele nunca aparece em
 * log nem em erro. Endereços e senhas fictícios; nada sai da máquina (".invalid" não existe em DNS).
 *   npx vitest run tests/unit/prisma-conexoes
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SENHA = "senha-ficticia";
const POOLER = `postgresql://pessoa:${SENHA}@ep-exemplo-1-pooler.sa-east-1.exemplo.invalid/frivo?sslmode=require`;
const opcoes = vi.hoisted(() => [] as any[]);
vi.mock("@prisma/client", async (orig) => {
  const real = await orig<typeof import("@prisma/client")>();
  return { ...real, PrismaClient: class extends real.PrismaClient { constructor(o: any) { super(o); opcoes.push(o); } } };
});

/** Abre o cliente como o servidor abre e devolve o endereço que ele recebeu (undefined = o da variável, sem mexer) */
async function abrir(endereco: string | undefined, vercel: Record<string, string> = { VERCEL: "1" }) {
  for (const k of ["VERCEL", "VERCEL_ENV", "VERCEL_REGION"]) vi.stubEnv(k, vercel[k]);
  vi.stubEnv("DATABASE_URL", endereco);
  vi.resetModules(); (globalThis as any).prisma = undefined; opcoes.length = 0;
  const { prisma } = await import("@/lib/prisma");
  expect(opcoes).toHaveLength(1);
  return { prisma, usado: opcoes[0].datasourceUrl as string | undefined };
}

describe("limite de conexões do banco na Vercel", () => {
  let saida: string[];
  let anterior: unknown;
  beforeEach(() => {
    saida = []; anterior = (globalThis as any).prisma;
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a) => { saida.push(a.map(String).join(" ")); });
    for (const s of ["stdout", "stderr"] as const) vi.spyOn(process[s], "write").mockImplementation((t: any) => { saida.push(String(t)); return true; });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); (globalThis as any).prisma = anterior; });

  it("na Vercel, com o -pooler e sem limite: acrescenta os dois, e o resto do endereço não muda", async () => {
    expect((await abrir(POOLER)).usado).toBe(`${POOLER}&connection_limit=10&pool_timeout=20`);
    expect((await abrir(POOLER, { VERCEL_REGION: "gru1" })).usado).toBe(`${POOLER}&connection_limit=10&pool_timeout=20`);
    // sem nenhum parâmetro, e com a senha escrita com caracteres especiais
    const curto = "postgresql://pessoa:s%40nha%2F%25+x@ep-exemplo-1-pooler.exemplo.invalid/frivo";
    expect((await abrir(curto)).usado).toBe(`${curto}?connection_limit=10&pool_timeout=20`);
    // a espera que já estiver definida vale
    expect((await abrir(`${POOLER}&pool_timeout=5`)).usado).toBe(`${POOLER}&pool_timeout=5&connection_limit=10`);
  });

  it.each([
    ["fora da Vercel", POOLER, {}],
    ["com limite já definido", `${POOLER}&connection_limit=3`, { VERCEL: "1" }],
    ["sem -pooler", POOLER.replace("-pooler", ""), { VERCEL: "1" }],
    ["-pooler só na senha, no banco ou no meio do nome", "postgresql://pessoa:x-pooler@ep-pooler-1.exemplo.invalid/db-pooler?a=-pooler.x", { VERCEL: "1" }],
    ["endereço que não dá para ler", `postgresql://pessoa:${SENHA}@ep-1-pooler.exemplo.invalid:porta/frivo`, { VERCEL: "1" }],
    ["sem endereço", undefined, { VERCEL: "1" }],
  ])("%s: fica como está", async (_caso, endereco, vercel) => {
    expect((await abrir(endereco, vercel as Record<string, string>)).usado).toBeUndefined();
    expect(saida.join("\n")).not.toContain(SENHA);
  });

  it("o endereço nunca vai para log nem para erro: banco fora do ar e endereço ilegível", async () => {
    for (const endereco of [POOLER, `postgresql://pessoa:${SENHA}@ep-1-pooler.exemplo.invalid:porta/frivo`]) {
      const { prisma } = await abrir(endereco);
      const erro: any = await prisma.$queryRaw`SELECT 1`.then(() => null, (e: unknown) => e);
      expect(erro).toBeTruthy();
      const { inspect } = await import("node:util");
      const tudo = [...saida, String(erro), erro.stack, JSON.stringify(erro), inspect(erro, { depth: 6, showHidden: true })].join("\n");
      expect(tudo).not.toContain(SENHA);
      expect(tudo).not.toContain("postgresql://");
      expect(tudo).not.toContain("connection_limit");
    }
  }, 30_000);
});
