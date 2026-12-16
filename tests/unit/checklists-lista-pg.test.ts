/**
 * Varredura do Operacional 1 (16/12), FR 3: a lista de checklists preenchidos (GET /api/checklists) num PostgreSQL real.
 *  - a busca (placa, modelo, colaborador, modelo de checklist; cada palavra em qualquer campo) e "Só com alertas"
 *    valem para TODOS os checklists, não só para a primeira página;
 *  - a lista vem em páginas (?limite=) e o total vai em X-Total-Count (a tela oferece "Mostrar mais");
 *  - multiempresa: o checklist de outra empresa não aparece nem conta.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/checklists-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_checklists_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "g1" : "g2", name: "Gestora", email: "g@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function listar(busca = "") {
  const { GET } = await import("@/app/api/checklists/route");
  const res = await GET(new NextRequest(`http://localhost/api/checklists${busca}`));
  return { status: res.status, json: await res.json(), total: res.headers.get("X-Total-Count") };
}

describe.skipIf(!URL_PG)("Lista de checklists preenchidos (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "g1", empresaId: "e1", nome: "Gestora", email: "g@x.com", senha: "x" }, { id: "g2", empresaId: "e2", nome: "Gestora 2", email: "g2@x.com", senha: "x" }] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada" }, { id: "v2", empresaId: "e1", placa: "XYZ9K87", modelo: "Fiorino" },
      { id: "vx", empresaId: "e2", placa: "ABC0X00", modelo: "Strada" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Carlos Lima", cpf: "1", telefone: "1" }, { id: "t2", empresaId: "e1", nome: "Dani Souza", cpf: "2", telefone: "2" },
    ] });
    await prisma.checklistTemplate.createMany({ data: [{ id: "tpl", empresaId: "e1", nome: "Diário" }, { id: "tpx", empresaId: "e2", nome: "Diário" }] });
    const dia = (n: number) => new Date(Date.UTC(2026, 11, n, 12));
    await prisma.checklistPreenchido.createMany({ data: [
      { id: "c1", empresaId: "e1", veiculoId: "v1", templateId: "tpl", colaboradorId: "t1", status: "CONCLUIDO", criadoEm: dia(1) },
      { id: "c2", empresaId: "e1", veiculoId: "v1", templateId: "tpl", colaboradorId: "t1", status: "COM_ALERTAS", criadoEm: dia(2) },
      { id: "c3", empresaId: "e1", veiculoId: "v2", templateId: "tpl", colaboradorId: "t2", status: "CONCLUIDO", criadoEm: dia(3) },
      { id: "c4", empresaId: "e1", veiculoId: "v2", templateId: "tpl", colaboradorId: "t1", status: "COM_ALERTAS", criadoEm: dia(4) },
      { id: "c5", empresaId: "e1", veiculoId: "v1", templateId: "tpl", colaboradorId: null, status: "CONCLUIDO", criadoEm: dia(5) },
      { id: "c6", empresaId: "e1", veiculoId: "v1", templateId: "tpl", colaboradorId: "t1", status: "COM_ALERTAS", criadoEm: dia(6), inativadoEm: dia(7) },
      { id: "cx", empresaId: "e2", veiculoId: "vx", templateId: "tpx", status: "COM_ALERTAS", criadoEm: dia(6) },
    ] });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  const ids = (r: { json: { id: string }[] }) => r.json.map((c) => c.id);

  it("em páginas: ?limite= corta, os mais novos primeiro, e o total vem em X-Total-Count", async () => {
    como();
    const tudo = await listar();
    expect(tudo.status).toBe(200);
    expect(ids(tudo)).toEqual(["c5", "c4", "c3", "c2", "c1"]);
    expect(tudo.total).toBe("5");
    const pagina = await listar("?limite=2");
    expect(ids(pagina)).toEqual(["c5", "c4"]);
    expect(pagina.total).toBe("5");
    // limite inválido volta ao padrão; zero ou negativo vira 1
    expect(ids(await listar("?limite=abc"))).toHaveLength(5);
    expect(ids(await listar("?limite=-3"))).toEqual(["c5"]);
  });

  it("'Só com alertas' e a busca valem para todos (inclusive o total), cada palavra em qualquer campo", async () => {
    como();
    const alertas = await listar("?alertas=1&limite=1");
    expect(ids(alertas)).toEqual(["c4"]);
    expect(alertas.total).toBe("2");
    expect(ids(await listar("?busca=abc1d"))).toEqual(["c5", "c2", "c1"]);
    expect(ids(await listar("?busca=fiorino%20carlos"))).toEqual(["c4"]);
    expect(ids(await listar("?busca=dani"))).toEqual(["c3"]);
    expect(ids(await listar("?busca=di%C3%A1rio&alertas=1"))).toEqual(["c4", "c2"]);
    expect((await listar("?busca=nada-disso")).total).toBe("0");
  });

  it("os inativos e o filtro por veículo continuam; outra empresa não aparece nem conta", async () => {
    como();
    expect(ids(await listar("?inativos=1"))).toEqual(["c6"]);
    expect(ids(await listar("?veiculoId=v2"))).toEqual(["c4", "c3"]);
    como("e2");
    const outra = await listar("?busca=strada");
    expect(ids(outra)).toEqual(["cx"]);
    expect(outra.total).toBe("1");
  });
});
