/**
 * MARCADORES DO CLIENTE pelas rotas reais, com o Prisma real num PostgreSQL real: gravar, histórico, travas (permissão e
 * empresa), cadastro novo, filtro nas três listas e o preenchimento com as etiquetas em texto que já existem.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/clientes-marcadores-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { condicoesChips } from "@/lib/orcamentos/filtros-chips";
import { whereClientes, whereOrdens } from "@/lib/listas/filtros";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cli_marc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (sem: [string, string][] = [], empresaId = "e1", id = "u1") => {
  const p = permissoesTotais() as any;
  for (const [m, a] of sem) p[m] = { ...p[m], [a]: false };
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes: p as Permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Marcadores do cliente (PostgreSQL real)", () => {
  let prisma: any;
  const doCliente = async (id: string) => (await prisma.clienteMarcadorVinculo.findMany({ where: { clienteId: id }, include: { marcador: true } })).map((v: any) => v.marcador.nome).sort();
  const gravar = (id: string, ids: string[]) => chamar("clientes/[id]/marcadores", "PUT", { ids }, { id });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@ficticio.test", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Beto", email: "b@ficticio.test", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Teste (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Loja Teste (fictícia)", cpfCnpj: "45997418000153", etiquetas: ["VIP", "Contrato anual"] },
      { id: "c3", empresaId: "e1", nome: "Escola Teste (fictícia)", etiquetas: ["vip "] },
      { id: "cx", empresaId: "e2", nome: "De outra empresa (fictício)", etiquetas: ["VIP"] },
    ] });
    await prisma.osMarcador.createMany({ data: [
      { id: "m1", empresaId: "e1", nome: "Vip", cor: "#0E7490" }, { id: "m2", empresaId: "e1", nome: "Condomínio", cor: "#6D28D9" },
      { id: "m3", empresaId: "e1", nome: "Antigo", cor: "#0E7490", ativo: false }, { id: "mx", empresaId: "e2", nome: "De fora", cor: "#0E7490" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("marca e desmarca, com o antes e o depois no Histórico do cadastro", async () => {
    logar();
    expect((await gravar("c1", ["m1", "m2"])).json.marcadores.map((m: any) => m.nome)).toEqual(["Vip", "Condomínio"]);
    expect((await gravar("c1", ["m2"])).status).toBe(200);
    expect(await doCliente("c1")).toEqual(["Condomínio"]);
    const h = await prisma.clienteAlteracao.findMany({ where: { clienteId: "c1" }, orderBy: { criadoEm: "asc" } });
    expect(h.map((x: any) => x.alteracoes[0])).toMatchObject([{ rotulo: "Marcadores", de: null, para: "Vip, Condomínio" }, { de: "Vip, Condomínio", para: "Condomínio" }]);
  });

  it("travas: sem Clientes › Editar, cliente ou marcador de outra empresa e marcador desativado", async () => {
    logar([["clientes", "editar"]]);
    expect((await gravar("c1", ["m1"])).status).toBe(403);
    logar();
    expect((await gravar("cx", ["m1"])).status).toBe(404);
    expect((await gravar("c1", ["mx"])).status).toBe(400);
    expect((await gravar("c1", ["m3"])).status).toBe(400);
    expect(await doCliente("c1")).toEqual(["Condomínio"]);
  });

  it("quem cuida só de clientes lê a lista de marcadores; sem OS, Clientes nem fornecedores, não", async () => {
    logar([["ordens", "visualizar"], ["ordens", "editar"]]);
    expect((await chamar("os-marcadores", "GET")).json.map((m: any) => m.id)).toEqual(["m2", "m1"]);
    logar([["ordens", "visualizar"], ["clientes", "visualizar"], ["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]]);
    expect((await chamar("os-marcadores", "GET")).status).toBe(403);
  });

  it("o cadastro novo já nasce com os marcadores; o de outra empresa é recusado sem criar nada", async () => {
    logar();
    const novo = { nome: "Novo Teste (fictício)", tipoPessoa: "JURIDICA", segmento: "COMERCIO" };
    const antes = await prisma.cliente.count();
    expect((await chamar("clientes", "POST", { ...novo, marcadorIds: ["mx"] })).json.erro).toBe("Marcador inválido. Escolha outro.");
    expect(await prisma.cliente.count()).toBe(antes);
    const r = await chamar("clientes", "POST", { ...novo, marcadorIds: ["m1"] });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await doCliente(r.json.id)).toEqual(["Vip"]);
  });

  it("os filtros das três listas acham pelo marcador do cliente", async () => {
    const usuario = { responsavelId: "u1", criadoPorId: "u1" };
    await prisma.ordemServico.createMany({ data: [
      { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", descricao: "x", status: "ABERTA", ...usuario }, { id: "o2", empresaId: "e1", numero: "OS-2", clienteId: "c2", descricao: "x", status: "ABERTA", ...usuario },
    ] });
    expect((await prisma.ordemServico.findMany({ where: whereOrdens("e1", { marcadorClienteId: "m2", periodo: "todos" }) })).map((o: any) => o.id)).toEqual(["o1"]);
    expect((await prisma.cliente.findMany({ where: whereClientes("e1", { marcadorId: "m2" }).where })).map((c: any) => c.id)).toEqual(["c1"]);
    expect(await prisma.orcamento.count({ where: { empresaId: "e1", AND: condicoesChips({ marcadorClienteId: "m2" }, new Date()) } })).toBe(0);
  });

  it("o preenchimento traz as etiquetas em texto, sem repetir marcador nem misturar empresas, e rodar de novo não muda nada", async () => {
    const comandos = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-05_cliente_marcadores_preencher.sql"), "utf8").replace(/^--.*$/gm, "").replace(/BEGIN;|COMMIT;/g, "").split(";").map((x) => x.trim()).filter(Boolean);
    expect(comandos).toHaveLength(2);
    const rodar = async () => { for (const c of comandos) await prisma.$executeRawUnsafe(c); return [await prisma.osMarcador.count(), await prisma.clienteMarcadorVinculo.count()]; };
    const depois = await rodar();
    expect(await doCliente("c2")).toEqual(["Contrato anual", "Vip"]);
    expect(await doCliente("c3")).toEqual(["Vip"]);
    expect(await prisma.osMarcador.findMany({ where: { empresaId: "e2" }, select: { nome: true }, orderBy: { nome: "asc" } })).toEqual([{ nome: "De fora" }, { nome: "VIP" }]);
    expect(await rodar()).toEqual(depois);
    expect((await prisma.cliente.findUnique({ where: { id: "c2" } })).etiquetas).toEqual(["VIP", "Contrato anual"]);
  });

  it("o SQL da tabela roda em cima do banco pronto sem erro (idempotente)", async () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-05_cliente_marcadores.sql"), "utf8").replace(/^--.*$/gm, "").replace(/BEGIN;|COMMIT;/g, "");
    const blocos = sql.split(/;\s*\n(?=CREATE|DO|\s*$)/).map((x) => x.trim()).filter(Boolean);
    for (const b of blocos) await prisma.$executeRawUnsafe(b);
    expect(blocos.length).toBeGreaterThanOrEqual(4);
  });
});
