/**
 * O logo do cliente nas listas (lib/clientes/logo-da-lista-server), PostgreSQL real: a linha leva o endereço da imagem, não
 * a imagem; quem não passa no endereço, e o formato que ele não serve, continuam com a imagem na página.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/logo-da-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_logo_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgo=", HEIC = "data:image/heic;base64,AAAA";

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Logo do cliente nas listas (PostgreSQL real)", () => {
  let prisma: any;
  let logos: (ids: (string | null)[], quem?: object | null) => Promise<Record<string, string>>;
  const VE_CLIENTES = { role: "OPERADOR", permissoes: { clientes: { visualizar: true }, ordens: { visualizar: true } } };
  const SO_OS = { role: "OPERADOR", permissoes: { ordens: { visualizar: true } } };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { logosDaLista } = await import("@/lib/clientes/logo-da-lista-server");
    logos = async (ids, quem) => Object.fromEntries(await logosDaLista("e1", ids, quem as never));
    for (const [e, cnpj] of [["e1", "12345678000190"], ["e2", "98765432000110"]]) await prisma.empresa.create({ data: { id: e, nome: e, cnpj, email: `${e}@x.com` } });
    await prisma.cliente.createMany({ data: [
      { id: "png", empresaId: "e1", nome: "Com PNG", cpfCnpj: "1", logo: PNG }, { id: "heic", empresaId: "e1", nome: "Com HEIC", cpfCnpj: "2", logo: HEIC },
      { id: "sem", empresaId: "e1", nome: "Sem logo", cpfCnpj: "3" }, { id: "outra", empresaId: "e2", nome: "Outra empresa", cpfCnpj: "4", logo: PNG },
    ] });
  }, 90_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("quem vê clientes recebe o endereço, com a data da mudança; o formato que o endereço não serve vai na página", async () => {
    const r = await logos(["png", "png", "heic", "sem", null, "outra"], VE_CLIENTES);
    expect(r).toEqual({ png: expect.stringMatching(/^\/api\/clientes\/png\/logo\?v=\d+$/), heic: HEIC });
    expect(await logos(["png"], { role: "ADMIN", permissoes: null })).toEqual({ png: expect.stringMatching(/^\/api\//) });
  });

  it("quem não passa no endereço continua vendo o logo, como antes", async () => {
    expect(await logos(["png", "heic", "sem", "outra"], SO_OS)).toEqual({ png: PNG, heic: HEIC });
    expect(await logos(["png"])).toEqual({ png: PNG });
    expect(await logos([null])).toEqual({});
  });
});
