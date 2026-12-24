/**
 * Configurações › Feriados: o cadastro e o efeito dele nos prazos em horário comercial e na fila de visitas.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/feriados-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_feriados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("Feriados (PostgreSQL real)", () => {
  let prisma: any;
  const chamar = async (rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) => {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const entidade = "feriados";
  const criar = (corpo: object) => chamar("cadastros/[entidade]", "POST", { entidade }, corpo);
  const idDe = (j: any) => (j.item ?? j).id as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Modelo", cnpj: "1", email: "a@x.exemplo" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.exemplo" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.exemplo", senha: "x" } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("o SQL de produção casa com o schema e roda de novo sem erro", async () => {
    const colunas = async () => (await prisma.$queryRawUnsafe(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='${SCHEMA}' AND table_name='feriados' ORDER BY 1`));
    const antes = await colunas();
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}"."feriados"`);
    for (let i = 0; i < 2; i++) execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `SET search_path TO "${SCHEMA}"`, "-f", path.join(RAIZ, "prisma/sql/2027-07-13_feriados.sql")], { stdio: "pipe" });
    expect(await colunas()).toEqual(antes);
  });

  it("cria, recusa data repetida, nacional e inválida, edita, inativa e exclui", async () => {
    const a = await criar({ nome: "Aniversário da cidade", data: "2027-06-14", todoAno: true });
    expect(a.s, JSON.stringify(a.j)).toBe(201);
    expect((await criar({ nome: "Outro", data: "2028-06-14" })).j.campos.data).toContain("Aniversário da cidade");
    expect((await criar({ nome: "Natal", data: "2027-12-25" })).j.campos.data).toContain("feriado nacional");
    expect((await criar({ nome: "Sexta-feira Santa", data: "2027-03-26" })).s).toBe(409);
    expect((await criar({ nome: "Sem dia", data: "2027-02-30" })).s).toBe(400);
    const c = await criar({ nome: "Carnaval", data: "2027-02-09" });
    expect(c.s).toBe(201);
    const id = idDe(c.j);
    const ed = await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade, id }, { data: "2027-02-08" });
    expect(ed.s, JSON.stringify(ed.j)).toBe(200);
    expect((await prisma.feriado.findUnique({ where: { id } })).data.toISOString()).toContain("2027-02-08");
    expect((await chamar("cadastros/[entidade]/[id]", "DELETE", { entidade, id })).s).toBe(200);
    expect((await chamar("cadastros/[entidade]/[id]/excluir", "POST", { entidade, id }, {})).s).toBe(200);
    expect((await prisma.feriado.findMany({ where: { empresaId: "e1" } })).map((x: any) => x.nome)).toEqual(["Aniversário da cidade"]);
  });

  it("feriado para o relógio do prazo e some da fila", async () => {
    const { jornadaDaEmpresa } = await import("@/lib/atendimento/prazo-server");
    const { somarHoras, fimDoDiaUtil, expedienteDoDia, JORNADA_PADRAO } = await import("@/lib/atendimento/prazo");
    const { proximoDiaUtil } = await import("@/lib/calendario/fila-de-visitas");
    const j = await jornadaDaEmpresa(prisma, "e1");
    // Sexta 11/06/2027 às 17h + 4 h: segunda 14/06 é o aniversário da cidade → terça às 11h
    const sexta = new Date("2027-06-11T17:00:00-03:00");
    expect(somarHoras(sexta, 4, true, j).toISOString()).toBe(new Date("2027-06-15T11:00:00-03:00").toISOString());
    expect(somarHoras(sexta, 4, true, JORNADA_PADRAO).toISOString()).toBe(new Date("2027-06-14T11:00:00-03:00").toISOString());
    expect(somarHoras(sexta, 4, false, j).toISOString()).toBe(new Date("2027-06-11T21:00:00-03:00").toISOString());
    // Nacional: 07/09/2027 (terça) não conta
    expect(fimDoDiaUtil(new Date("2027-09-06T10:00:00-03:00"), 1, j).toISOString()).toBe(new Date("2027-09-08T18:00:00-03:00").toISOString());
    expect(proximoDiaUtil("2027-06-11", j)).toBe("2027-06-15");
    expect(expedienteDoDia(j, "2028-06-14")).toBeNull();
    expect(JSON.parse(JSON.stringify(j))).toEqual(JSON.parse(JSON.stringify(JORNADA_PADRAO)));
  });

  it("o feriado da empresa aparece na Agenda e na Linha do tempo, só para ela e enquanto ativo", async () => {
    const { nomesDeFeriadoDaEmpresa } = await import("@/lib/calendario/feriados-server");
    await prisma.feriado.createMany({ data: [
      { empresaId: "e1", nome: "Carnaval", data: new Date("2027-02-09") }, { empresaId: "e1", nome: "Recesso", data: new Date("2027-12-30"), ativo: false },
      { empresaId: "e2", nome: "Dia da outra cidade", data: new Date("2027-03-10") },
    ] });
    const nome = await nomesDeFeriadoDaEmpresa("e1");
    expect(["2027-06-14", "2028-06-14", "2027-02-09", "2028-02-09", "2027-03-10", "2027-12-30", "2027-03-26", "2028-04-14", "2027-06-15"].map(nome))
      .toEqual(["Aniversário da cidade", "Aniversário da cidade", "Carnaval", null, null, null, "Sexta-feira Santa", "Sexta-feira Santa", null]);

    // A tela de verdade: a Linha do tempo do dia e a célula do mês
    const linha: any = await (await import("@/app/(dashboard)/linha-do-tempo/page")).default({ searchParams: Promise.resolve({ dia: "2027-02-09" }) });
    expect(linha.props.feriado).toBe("Carnaval");
    const agenda = JSON.stringify(await (await import("@/app/(dashboard)/calendario/page")).default({ searchParams: Promise.resolve({ mes: "2", ano: "2027" }) } as any), (k, v) => (k === "_owner" ? undefined : v));
    expect(agenda).toMatch(/"dateKey":"2027-02-09"[^}]*"feriado":"Carnaval"/);
  });
});
