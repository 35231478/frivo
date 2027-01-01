/**
 * Memória da empresa no PostgreSQL real: a regra é da empresa da sessão (ler, editar, usar e excluir), quem não gerencia
 * as configurações não mexe, o cadastro é conferido na empresa, uma ativa por nome, a mudança fica em ia_uso, o banco
 * recusa tipo fora da lista e, sem o SQL aplicado, nada quebra.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/ia-memoria-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_memoria_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const entrar = (empresaId = "e1", id = "u1", role = "ADMIN", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role, permissoes } };
};
const e1 = { empresaId: "e1", usuarioId: "u1" }, e2 = { empresaId: "e2", usuarioId: "u2" };
const SQL = path.join(RAIZ, "prisma/sql/2027-07-26_ia_memoria.sql");
const rodarSql = () => execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA};`, "-f", SQL], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });

describe.skipIf(!URL_PG)("memória da empresa (PostgreSQL real)", () => {
  let prisma: any, m: typeof import("@/lib/ia/memoria-server");
  const pedir = async (metodo: "PUT" | "DELETE", id: string, corpo?: unknown) => {
    const rota = await import("@/app/api/ia/memoria/[id]/route");
    const req = new NextRequest(`http://localhost/api/ia/memoria/${id}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined });
    const r = await rota[metodo](req, { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  const apelido = (a = e1, valor = `c-${a.empresaId}`, situacao: "ATIVA" | "RECUSADA" = "ATIVA") => m.gravarRegra(a, { tipo: "cliente", gatilho: "marlene", dito: "Marlene", valor, situacao });

  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    rodarSql();
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    m = await import("@/lib/ia/memoria-server");
    for (const [e, u] of [["e1", "u1"], ["e2", "u2"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `12.345.678/000${e[1]}-90`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: u, empresaId: e, nome: e === "e1" ? "Ana" : "Bia", email: `${u}@x.com`, senha: "x", role: "ADMIN" } });
      await prisma.empresaModulo.create({ data: { empresaId: e, modulo: "frivoIa", ativo: true } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: `Condomínio Primavera ${e}`, cpfCnpj: `1${e}` } });
      await prisma.cliente.create({ data: { id: `d-${e}`, empresaId: e, nome: `Santa Clara ${e}`, cpfCnpj: `2${e}` } });
      await prisma.equipe.create({ data: { id: `q-${e}`, empresaId: e, nome: "Norte" } });
      await prisma.produto.create({ data: { id: `p-${e}`, empresaId: e, nome: "Tubo de cobre 1/4" } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    entrar();
    for (const t of ["iaMemoria", "iaMemoriaCorrecao", "iaUso"]) await prisma[t].deleteMany();
    await prisma.cliente.updateMany({ data: { ativo: true } });
  });

  it("cada empresa só vê, edita e exclui o que é dela, mesmo com o id da outra na mão", async () => {
    const a = await apelido(e1), b = await apelido(e2);
    expect(a.ok && b.ok).toBe(true);
    const idB = (b as { id: string }).id;
    const { linhas } = await m.listarMemoria("e1");
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ quando: '"Marlene"', usa: "Condomínio Primavera e1", por: "Ana", situacao: "ATIVA", parada: false });
    expect(JSON.stringify(linhas)).not.toMatch(/e2|Bia/);
    expect((await pedir("PUT", idB, { valor: "c-e1" })).status).toBe(404);
    expect((await pedir("DELETE", idB)).status).toBe(404);
    expect(await prisma.iaMemoria.findUnique({ where: { id: idB } })).toMatchObject({ empresaId: "e2", valor: "c-e2" });
  });

  it("cadastro de outra empresa não entra em regra, nem ao gravar nem ao editar", async () => {
    expect(await apelido(e1, "c-e2")).toMatchObject({ ok: false });
    expect(await m.gravarRegra(e1, { tipo: "equipe", gatilho: "cliente:c-e2", clienteId: "c-e2", valor: "q-e1", situacao: "ATIVA" })).toMatchObject({ ok: false });
    for (const [tipo, valor] of [["equipe", "q-e2"], ["produto", "p-e2"]] as const) expect(await m.gravarRegra(e1, { tipo, gatilho: "todos", valor, situacao: "ATIVA" })).toMatchObject({ ok: false });
    const a = await apelido() as { id: string };
    expect((await pedir("PUT", a.id, { valor: "c-e2" })).status).toBe(400);
    expect(await prisma.iaMemoria.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("sem Configurações › Gerenciar, sem sessão ou com o módulo desligado, a API recusa e nada muda", async () => {
    const { id } = await apelido() as { id: string };
    entrar("e1", "u1", "OPERADOR", { ...permissoesTotais(), configuracoes: { visualizar: true } } as unknown as Permissoes);
    expect((await pedir("PUT", id, { valor: "d-e1" })).status).toBe(403);
    expect((await pedir("DELETE", id)).status).toBe(403);
    sessao.atual = null;
    expect((await pedir("DELETE", id)).status).toBe(401);
    entrar();
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos();
    expect(await pedir("DELETE", id)).toMatchObject({ status: 403, json: { modulo: "frivoIa" } });
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e1" }, data: { ativo: true } });
    esquecerModulos();
    expect(await prisma.iaMemoria.findUnique({ where: { id } })).toMatchObject({ valor: "c-e1" });
  });

  it("editar troca o valor e o nome dito, passa a valer quem editou e fica registrado", async () => {
    await prisma.usuario.upsert({ where: { id: "u3" }, update: {}, create: { id: "u3", empresaId: "e1", nome: "Lia", email: "u3@x.com", senha: "x", role: "ADMIN" } });
    const { id } = await apelido() as { id: string };
    entrar("e1", "u3");
    expect((await pedir("PUT", id, { valor: "d-e1", dito: "dona Marlene" })).status).toBe(200);
    expect((await m.listarMemoria("e1")).linhas[0]).toMatchObject({ quando: '"dona Marlene"', usa: "Santa Clara e1", por: "Lia" });
    expect(await prisma.iaMemoria.findUnique({ where: { id } })).toMatchObject({ gatilho: "dona marlene" });
    const uso = await prisma.iaUso.findMany({ where: { origem: "ia_memoria" }, orderBy: { criadoEm: "asc" } });
    expect(uso.map((x: any) => x.pergunta)).toEqual(['Regra confirmada. Outro nome do cliente: "Marlene" usa Condomínio Primavera e1', 'Regra editada. Outro nome do cliente: "dona Marlene" usa Santa Clara e1']);
    for (const dito of ["senha do portal", "12.345.678/0001-90", ""]) expect((await pedir("PUT", id, { dito })).status, dito).toBe(400);
    expect((await pedir("PUT", id, { preco: 10 })).status).toBe(400);
  });

  it("uma ativa por nome: o novo Sim troca a anterior, e a edição não cria duas", async () => {
    await apelido(e1, "c-e1");
    await apelido(e1, "d-e1");
    expect(await prisma.iaMemoria.findMany({ where: { empresaId: "e1" } })).toMatchObject([{ valor: "d-e1", situacao: "ATIVA" }]);
    const outra = await m.gravarRegra(e1, { tipo: "cliente", gatilho: "dona", dito: "Dona", valor: "c-e1", situacao: "ATIVA" }) as { id: string };
    expect(await pedir("PUT", outra.id, { dito: "Marlene" })).toMatchObject({ status: 409, json: { erro: expect.stringContaining("Já existe regra") } });
    await expect(prisma.iaMemoria.create({ data: { empresaId: "e1", tipo: "cliente", gatilho: "marlene", valor: "c-e1", situacao: "ATIVA", confirmadoPor: "u1", confirmadoEm: new Date() } })).rejects.toThrow();
  });

  it("dois Sim ao mesmo tempo gravam uma regra", async () => {
    await Promise.all(Array.from({ length: 6 }, () => apelido()));
    expect(await prisma.iaMemoria.count({ where: { empresaId: "e1", situacao: "ATIVA" } })).toBe(1);
  });

  it("a recusada não vale, e Usar liga", async () => {
    const { id } = await apelido(e1, "c-e1", "RECUSADA") as { id: string };
    expect((await m.listarMemoria("e1")).linhas[0].situacao).toBe("RECUSADA");
    expect((await pedir("PUT", id, { usar: true })).status).toBe(200);
    expect((await m.listarMemoria("e1")).linhas[0].situacao).toBe("ATIVA");
  });

  it("excluir apaga a regra e as correções que levaram a ela, só desta empresa", async () => {
    const { id } = await apelido() as { id: string };
    for (const e of ["e1", "e2"]) await prisma.iaMemoriaCorrecao.create({ data: { empresaId: e, usuarioId: "u", tipo: "cliente", gatilho: "marlene", valor: `c-${e}`, ref: "r" } });
    expect((await pedir("DELETE", id)).status).toBe(200);
    expect(await prisma.iaMemoria.count()).toBe(0);
    expect((await prisma.iaMemoriaCorrecao.findMany()).map((x: any) => x.empresaId)).toEqual(["e2"]);
    expect((await pedir("DELETE", id)).status).toBe(404);
  });

  it("cadastro inativo: a tela avisa que a regra não é usada", async () => {
    await apelido();
    await prisma.cliente.update({ where: { id: "c-e1" }, data: { ativo: false } });
    expect((await m.listarMemoria("e1")).linhas[0]).toMatchObject({ parada: true, usa: "Condomínio Primavera e1" });
  });

  it("o banco recusa tipo fora da lista: preço, senha e conta não têm onde entrar", async () => {
    for (const tipo of ["preco", "senha", "conta_bancaria"]) {
      await expect(prisma.iaMemoria.create({ data: { empresaId: "e1", tipo, gatilho: "x", valor: "1", situacao: "ATIVA", confirmadoPor: "u1", confirmadoEm: new Date() } })).rejects.toThrow(/ia_memoria_tipo_situacao/);
      await expect(prisma.iaMemoriaCorrecao.create({ data: { empresaId: "e1", usuarioId: "u1", tipo, gatilho: "x", valor: "1" } })).rejects.toThrow(/ia_memoria_correcoes_tipo/);
    }
  });

  it("o SQL roda de novo sem mudar nada e, sem ele, a lista fica vazia e a gravação avisa", async () => {
    await apelido();
    rodarSql();
    expect(await prisma.iaMemoria.count()).toBe(1);
    await prisma.$executeRawUnsafe("DROP TABLE ia_memoria");
    await prisma.$executeRawUnsafe("DROP TABLE ia_memoria_correcoes");
    expect(await m.listarMemoria("e1")).toEqual({ linhas: [], semTabela: true });
    expect(await apelido()).toMatchObject({ ok: false, status: 503 });
    // Só com o SQL (sem o db push), as tabelas nascem com o que o Prisma espera
    rodarSql();
    expect((await apelido()).ok).toBe(true);
    expect((await m.listarMemoria("e1")).linhas).toHaveLength(1);
  });
});
