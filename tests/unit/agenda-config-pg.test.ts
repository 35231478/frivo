/**
 * Configurações › Horário comercial (Agenda) e Feriados agem na Agenda, nos dois sentidos, com o Prisma real:
 *  - feriado da empresa aparece no dia (na data ou todo ano); inativo ou de outra empresa, não; o nacional segue;
 *  - hora padrão gravada pela tela vale para quem agenda; o pedido sem ela não a muda; hora inválida não grava;
 *  - almoço de até 3 horas passa; maior é recusado.
 *   PG_TESTE_URL="postgresql://postgres@localhost/frivo_qa_r1" npx vitest run tests/unit/agenda-config-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { filaDaAgendaSchema } from "@/lib/calendario/fila-de-visitas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_agenda_config_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "uA", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } })) }));

describe("almoço padrão", () => {
  const passa = (almocoInicio: string, almocoFim: string) => filaDaAgendaSchema.safeParse({ folgaMin: 30, almocoInicio, almocoFim });
  it("até 3 horas passa; o expediente inteiro não", () => {
    expect(passa("11:00", "14:00").success).toBe(true);
    expect(passa("11:00", "14:01").error?.issues[0]).toMatchObject({ path: ["almocoFim"], message: "O almoço vai até 3 horas." });
    expect(passa("08:00", "18:00").success).toBe(false);
  });
});

describe.skipIf(!URL_PG)("feriado e hora padrão na Agenda (PostgreSQL real)", () => {
  let prisma: any;
  const fila = async (corpo: object) => {
    const { PUT } = await import("@/app/api/configuracoes/agenda/fila/route");
    const r = await PUT(new NextRequest("http://localhost/x", { method: "PUT", body: JSON.stringify(corpo) }));
    return { status: r.status, json: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Empresa fictícia ${id}`, cnpj: `45.723.174/000${i + 1}-10`, email: `${id}@ficticio.test` })) });
    const f = (empresaId: string, nome: string, data: string, x: object = {}) => ({ empresaId, nome, data: new Date(`${data}T00:00:00Z`), ...x });
    await prisma.feriado.createMany({ data: [
      f("e1", "Aniversário da cidade", "2025-03-19", { todoAno: true }), f("e1", "Recesso", "2027-02-15"),
      f("e1", "Desligado", "2027-02-16", { ativo: false }), f("e2", "Da outra empresa", "2027-02-17"),
    ] });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("o feriado cadastrado marca o dia; desligado, some", async () => {
    const { nomesDeFeriadoDaEmpresa } = await import("@/lib/calendario/feriados-server");
    const de = await nomesDeFeriadoDaEmpresa("e1");
    expect(["2027-03-19", "2027-02-15", "2028-02-15", "2027-02-16", "2027-02-17"].map(de)).toEqual(["Aniversário da cidade", "Recesso", null, null, null]);
    expect(de("2027-12-25")).toMatch(/Natal/);
    await prisma.feriado.updateMany({ where: { empresaId: "e1", nome: "Recesso" }, data: { ativo: false } });
    expect((await nomesDeFeriadoDaEmpresa("e1"))("2027-02-15")).toBeNull();
  });

  it("hora padrão: muda para quem agenda, não se perde sem ela no pedido, e hora inválida não grava", async () => {
    const { horaPadraoDaEmpresa } = await import("@/lib/calendario/hora-padrao-server");
    const base = { folgaMin: 30, almocoInicio: "12:00", almocoFim: "13:00" };
    expect(await horaPadraoDaEmpresa("e1", prisma)).toBe("08:00");
    expect(await fila({ ...base, horaPadrao: "07:30" })).toMatchObject({ status: 200, json: { horaPadrao: "07:30" } });
    expect(await horaPadraoDaEmpresa("e1", prisma)).toBe("07:30");
    expect((await fila(base)).status).toBe(200);
    expect(await horaPadraoDaEmpresa("e1", prisma)).toBe("07:30");
    expect((await fila({ ...base, horaPadrao: "25:00" })).status).toBe(400);
    expect((await fila({ ...base, almocoInicio: "08:00", almocoFim: "18:00", horaPadrao: "10:00" })).status).toBe(400);
    expect(await horaPadraoDaEmpresa("e1", prisma)).toBe("07:30");
    await fila({ ...base, horaPadrao: "08:00" });
    expect(await horaPadraoDaEmpresa("e1", prisma)).toBe("08:00");
  });
});
