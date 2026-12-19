/**
 * FR 4 (decisão do Edione, 18/12) num PostgreSQL real: a frequência do modelo de checklist de veículo vale.
 *  - o SQL do QUINZENAL (prisma/sql/2027-06-17_checklist_frequencia_quinzenal.sql) 3×: aditivo, idempotente e na
 *    mesma ordem do Prisma;
 *  - "Sem checklist" (Frota) e "Checklists pendentes" (sino): o checklist vale até o fim do período do modelo dele;
 *  - o app do colaborador: o checklist semanal feito na segunda libera a semana (feitoNoPeriodo); o histórico não
 *    cobra os outros dias dela.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/fr4-frequencia-checklist-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

// Quinta-feira, 17/06/2027, meio-dia de Brasília. A semana começou na segunda (14/06).
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2027-06-17T15:00:00Z"));
});
vi.setConfig({ testTimeout: 60_000 });

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fr4_${process.pid}`;
const SQL_SCHEMA = `teste_fr4_sql_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-17_checklist_frequencia_quinzenal.sql");

function psql(args: string[], schema: string) {
  return execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const rotulos = (schema: string) => psql(["-c", `SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
  JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${schema}' AND t.typname = 'FrequenciaChecklist'`], schema);

/** Meio-dia de Brasília do dia */
const meioDia = (dia: string) => new Date(`${dia}T15:00:00Z`);

describe.skipIf(!URL_PG)("FR 4: a frequência do modelo de checklist vale (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    const modelos = { DIARIO: "tD", SEMANAL: "tS", QUINZENAL: "tQ", MENSAL: "tM" } as const;
    for (const [frequencia, id] of Object.entries(modelos)) {
      await prisma.checklistTemplate.create({ data: { id, empresaId: "e1", nome: frequencia, frequencia, itens: { create: [{ id: `i-${id}`, categoria: "Pneus", descricao: "Calibragem" }] } } });
    }
    // v1..v8: o último checklist de cada um (modelo, dia). v9 sem nenhum; vI inativo; vM em manutenção (continua em uso)
    const casos: [string, keyof typeof modelos | null, string | null][] = [
      ["v1", "SEMANAL", "2027-06-14"], // segunda desta semana: em dia
      ["v2", "SEMANAL", "2027-06-12"], // sábado passado: a semana (domingo a sábado) já fechou
      ["v3", "DIARIO", "2027-06-16"], // ontem: diário vence no dia
      ["v4", "DIARIO", "2027-06-17"], // hoje
      ["v5", "QUINZENAL", "2027-06-16"], // 2ª quinzena: em dia
      ["v6", "QUINZENAL", "2027-06-15"], // 1ª quinzena: vencido
      ["v7", "MENSAL", "2027-06-01"], // este mês
      ["v8", "MENSAL", "2027-05-31"], // mês passado
      ["v9", null, null],
    ];
    for (const [id, freq, dia] of casos) {
      await prisma.veiculo.create({ data: { id, empresaId: "e1", placa: `AAA0A0${id.slice(1)}`, modelo: "Strada" } });
      if (freq) await prisma.checklistPreenchido.create({ data: { id: `c-${id}`, empresaId: "e1", veiculoId: id, templateId: modelos[freq], status: "CONCLUIDO", criadoEm: meioDia(dia!) } });
    }
    await prisma.veiculo.create({ data: { id: "vI", empresaId: "e1", placa: "INA0T00", modelo: "Uno", status: "INATIVO" } });
    // o semanal desta semana, mas EXCLUÍDO: não conta
    await prisma.veiculo.create({ data: { id: "vX", empresaId: "e1", placa: "EXC0L00", modelo: "Uno" } });
    await prisma.checklistPreenchido.create({ data: { id: "c-vX", empresaId: "e1", veiculoId: "vX", templateId: "tS", status: "CONCLUIDO", criadoEm: meioDia("2027-06-15"), inativadoEm: new Date() } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) for (const s of [SCHEMA, SQL_SCHEMA]) psql(["-c", `DROP SCHEMA IF EXISTS "${s}" CASCADE`], "public");
  });

  it("SQL 3×: aditivo, idempotente, e o enum fica igual ao do Prisma", () => {
    psql(["-c", `DROP SCHEMA IF EXISTS "${SQL_SCHEMA}" CASCADE; CREATE SCHEMA "${SQL_SCHEMA}"; CREATE TYPE "${SQL_SCHEMA}"."FrequenciaChecklist" AS ENUM ('DIARIO', 'SEMANAL', 'MENSAL');`], "public");
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO], SQL_SCHEMA);
    expect(rotulos(SQL_SCHEMA)).toBe("DIARIO,SEMANAL,QUINZENAL,MENSAL");
    expect(rotulos(SQL_SCHEMA)).toBe(rotulos(SCHEMA));
  });

  it("\"Sem checklist\" e \"Checklists pendentes\": o checklist vale até o fim do período do modelo dele", async () => {
    const { whereAviso } = await import("@/lib/veiculo-listagem");
    const { contarAlertasVeiculos } = await import("@/lib/veiculo-server");
    const sem = await prisma.veiculo.findMany({ where: { empresaId: "e1", ...whereAviso("sem_checklist")! }, select: { id: true }, orderBy: { id: "asc" } });
    expect(sem.map((v: { id: string }) => v.id)).toEqual(["v2", "v3", "v6", "v8", "v9", "vX"]);
    expect((await contarAlertasVeiculos("e1")).checklistPendente).toBe(6);
  });

  it("app do colaborador: o semanal feito na segunda libera a semana; o histórico não cobra os outros dias", async () => {
    const { resumoPorteiro, historicoDiario } = await import("@/lib/checklist-diario/servidor");
    const { porteiroAberto } = await import("@/lib/checklist-diario/regras");
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", veiculoId: "v1" } });
    await prisma.configuracao.create({ data: {
      empresaId: "e1", checklistDiarioAtivo: true, checklistDiarioDias: [1, 2, 3, 4, 5], checklistDiarioTemplateId: "tS", checklistDiarioTodos: true,
    } });
    // sem registro na semana: cobra
    let r = await resumoPorteiro("e1", "t1");
    expect(r).toMatchObject({ frequencia: "SEMANAL", feitoNoPeriodo: null, diaServidor: "2027-06-17" });
    expect(porteiroAberto(r, "2027-06-17")).toBe(true);

    // feito na segunda (pelo app): libera até domingo
    await prisma.checklistDiario.create({ data: {
      empresaId: "e1", tecnicoId: "t1", dia: new Date("2027-06-14T00:00:00Z"), veiculoId: "v1", situacao: "FEITO", checklistId: "c-v1",
      feitoEm: meioDia("2027-06-14"), clientId: "cli-seg",
    } });
    r = await resumoPorteiro("e1", "t1");
    expect(r).toMatchObject({ feitoNoPeriodo: "2027-06-14", registro: null });
    expect(porteiroAberto(r, "2027-06-17")).toBe(false);
    expect(porteiroAberto(r, "2027-06-21")).toBe(true); // a semana seguinte

    // o histórico da semana: só o feito (ter, qua e qui estão cobertos)
    const { linhas } = await historicoDiario("e1", "2027-06-14", "2027-06-17");
    expect(linhas.map((l: { dia: string; situacao: string }) => [l.dia, l.situacao])).toEqual([["2027-06-14", "FEITO"]]);

    // checklist excluído pelo escritório: não libera
    await prisma.checklistPreenchido.update({ where: { id: "c-v1" }, data: { inativadoEm: new Date() } });
    expect((await resumoPorteiro("e1", "t1"))?.feitoNoPeriodo).toBeNull();
  });
});
