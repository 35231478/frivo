/**
 * CONTATOS E MARCADORES DE QUEM É SÓ FORNECEDOR (diferencas-conta-azul.csv, linha 468), rotas reais, PostgreSQL real:
 *  - criar e editar gravam a lista inteira; sem a lista no corpo, nada muda; outra empresa não edita nem marca;
 *  - a lista filtra pelo marcador (e pelo link antigo, por nome) também quem é só fornecedor;
 *  - ao virar cliente, os contatos e os marcadores vão junto, sem repetir o que o cliente já tem;
 *  - quem só grava fornecedores (sem OS nem Clientes) lista e cria marcadores;
 *  - excluir o fornecedor sem histórico leva os contatos e os marcadores; o SQL de produção cria as tabelas e repete sem erro.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/fornecedor-contatos-marcadores-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { PALETA_MARCADOR } from "@/lib/os/ficha/dados-novos-field";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_forncont_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Contatos e marcadores de quem é só fornecedor (PostgreSQL real)", () => {
  let prisma: any;
  const quem = { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana" };
  const tudo = { clienteEditar: true, clienteCriar: true, fornecedor: true };
  const novo = async (nome: string, extra: object = {}) => {
    const r = await chamar("cadastros-perfis/fornecedor", "POST", {}, { nome, tipoPessoa: "JURIDICA", ...extra });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const doFornecedor = async (id: string) => {
    const f = await prisma.fornecedor.findUnique({ where: { id }, include: { contatos: { orderBy: { nome: "asc" } }, marcadores: { orderBy: { marcadorId: "asc" } } } });
    return { contatos: f.contatos.map((c: any) => c.nome), marcadores: f.marcadores.map((m: any) => m.marcadorId) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    // As tabelas vêm do SQL que vai para a produção, rodado duas vezes (não das que o Prisma criou)
    await prisma.$executeRawUnsafe('DROP TABLE "fornecedor_contatos", "fornecedor_marcador_vinculos"');
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-14_fornecedor_contatos_marcadores.sql"), "utf8").replace(/^--.*$/gm, "").replace(/BEGIN;|COMMIT;/g, "");
    const blocos = sql.split(/;\s*\n(?=CREATE|DO|\s*$)/).map((x) => x.trim()).filter(Boolean);
    expect(blocos.length).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < 2; i++) for (const b of blocos) await prisma.$executeRawUnsafe(b);
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" }, { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.osMarcador.createMany({ data: [
      { id: "m1", empresaId: "e1", nome: "Peças", cor: "#2563eb" }, { id: "m2", empresaId: "e1", nome: "Urgente", cor: "#dc2626" }, { id: "mFora", empresaId: "e2", nome: "De fora", cor: "#dc2626" },
    ] });
    logar();
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("criar e editar gravam a lista inteira; sem a lista no corpo, nada muda", async () => {
    const id = await novo("Refri Peças", { contatos: [{ nome: " João Lima ", cargo: "Vendas", email: "JOAO@X.COM", principal: true }, { nome: "Bia" }], marcadorIds: ["m1", "m1"] });
    expect(await doFornecedor(id)).toEqual({ contatos: ["Bia", "João Lima"], marcadores: ["m1"] });
    expect(await prisma.fornecedorContato.findFirst({ where: { nome: "João Lima" } })).toMatchObject({ email: "joao@x.com", principal: true, empresaId: "e1", tipo: "OUTRO" });
    const editar = (extra: object) => chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id }, { nome: "Refri Peças", tipoPessoa: "JURIDICA", ...extra });
    expect((await editar({})).status).toBe(200);
    expect(await doFornecedor(id)).toEqual({ contatos: ["Bia", "João Lima"], marcadores: ["m1"] });
    // O marcador desativado que já estava continua aceito; um novo desativado, não
    await prisma.osMarcador.update({ where: { id: "m1" }, data: { ativo: false } });
    expect((await editar({ contatos: [{ nome: "Bia" }], marcadorIds: ["m1", "m2"] })).status).toBe(200);
    expect(await doFornecedor(id)).toEqual({ contatos: ["Bia"], marcadores: ["m1", "m2"] });
    expect((await chamar("cadastros-perfis/fornecedor", "POST", {}, { nome: "X", tipoPessoa: "JURIDICA", marcadorIds: ["m1"] })).status).toBe(400);
    await prisma.osMarcador.update({ where: { id: "m1" }, data: { ativo: true } });
    expect((await editar({ contatos: [], marcadorIds: [] })).status).toBe(200);
    expect(await doFornecedor(id)).toEqual({ contatos: [], marcadores: [] });
  });

  it("marcador de outra empresa: 400 e nada gravado; outra empresa não edita", async () => {
    const id = await novo("Cobre Forte", { contatos: [{ nome: "Rui" }] });
    const r = await chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id }, { nome: "Mudou", tipoPessoa: "JURIDICA", contatos: [], marcadorIds: ["mFora"] });
    expect(r).toMatchObject({ status: 400, json: { erro: "Marcador inválido. Escolha outro." } });
    logar("e2");
    expect((await chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id }, { nome: "Mudou", tipoPessoa: "JURIDICA", contatos: [] })).status).toBe(404);
    logar();
    expect(await doFornecedor(id)).toEqual({ contatos: ["Rui"], marcadores: [] });
    expect((await prisma.fornecedor.findUnique({ where: { id } })).nome).toBe("Cobre Forte");
  });

  it("a lista filtra pelo marcador também quem é só fornecedor", async () => {
    const { whereFornecedoresAvulsos } = await import("@/lib/listas/filtros");
    const id = await novo("Com marcador", { marcadorIds: ["m2"] });
    const achados = async (sp: Record<string, string>) => (await prisma.fornecedor.findMany({ where: whereFornecedoresAvulsos("e1", sp) as any })).map((x: any) => x.id);
    expect(await achados({ marcadorId: "m2" })).toEqual([id]);
    expect(await achados({ etiqueta: "urgente" })).toEqual([id]);
    expect(await achados({ marcadorId: "m1" })).toEqual([]);
    expect(whereFornecedoresAvulsos("e1", { segmento: "HOSPITAL" } as any)).toBeNull();
  });

  it("virou cliente pela lista: os contatos e os marcadores vão junto", async () => {
    const { trocarPerfil } = await import("@/lib/clientes/perfis-server");
    const id = await novo("Vai virar", { contatos: [{ nome: "Leo", telefone: "(62) 3333-4444", principal: true }], marcadorIds: ["m1"] });
    expect((await prisma.$transaction((tx: any) => trocarPerfil(tx, quem, { tipo: "fornecedor", id }, "cliente", true, tudo))).status).toBe("feito");
    const c = await prisma.cliente.findFirst({ where: { fornecedor: { id } }, include: { contatosCliente: true, marcadores: true } });
    expect(c.contatosCliente).toMatchObject([{ nome: "Leo", telefone: "(62) 3333-4444", principal: true, empresaId: "e1", senha: null }]);
    expect(c.marcadores.map((m: any) => m.marcadorId)).toEqual(["m1"]);
  });

  it("ligado ao cliente que já existia (mesmo CNPJ): só entra o que faltava, e o principal do cliente fica", async () => {
    const { trocarPerfil } = await import("@/lib/clientes/perfis-server");
    const id = await novo("Dos dois", { cpfCnpj: "11.222.333/0001-81", contatos: [{ nome: "ANA ", principal: true }, { nome: "Novo Contato", principal: true }], marcadorIds: ["m1", "m2"] });
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Dos dois Ltda", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA",
      contatosCliente: { create: { empresaId: "e1", nome: "Ana", principal: true, email: "ana@cliente.com" } }, marcadores: { create: { empresaId: "e1", marcadorId: "m1" } } } });
    expect((await prisma.$transaction((tx: any) => trocarPerfil(tx, quem, { tipo: "cliente", id: c.id }, "fornecedor", true, tudo))).status).toBe("feito");
    const contatos = await prisma.contatoCliente.findMany({ where: { clienteId: c.id }, orderBy: { nome: "asc" } });
    expect(contatos.map((x: any) => [x.nome, x.principal])).toEqual([["Ana", true], ["Novo Contato", false]]);
    expect(contatos[0].email).toBe("ana@cliente.com");
    expect(await prisma.clienteMarcadorVinculo.count({ where: { clienteId: c.id } })).toBe(2);
    // Nada se apaga do fornecedor
    expect(await doFornecedor(id)).toEqual({ contatos: [expect.stringMatching(/^ana$/i), "Novo Contato"], marcadores: ["m1", "m2"] });
  });

  it("quem só grava fornecedores lista e cria marcadores; sem nenhuma das permissões, 403", async () => {
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }), "OPERADOR");
    expect((await chamar("os-marcadores", "GET")).json.map((m: any) => m.nome)).toEqual(["Peças", "Urgente"]);
    expect((await chamar("os-marcadores", "POST", {}, { nome: "Importado", cor: PALETA_MARCADOR[0] })).status).toBe(201);
    logar("e1", montarPermissoes({ estoque: ["visualizar"] }), "OPERADOR");
    expect((await chamar("os-marcadores", "GET")).status).toBe(403);
    expect((await chamar("os-marcadores", "POST", {}, { nome: "Nada", cor: PALETA_MARCADOR[0] })).status).toBe(403);
    logar();
  });

  it("excluir quem não tem histórico leva os contatos e os marcadores junto", async () => {
    const id = await novo("Sem uso", { contatos: [{ nome: "Zé" }], marcadorIds: ["m1"] });
    expect((await chamar("cadastros-perfis/fornecedor/[id]", "DELETE", { id })).status).toBe(200);
    expect(await prisma.fornecedorContato.count({ where: { fornecedorId: id } })).toBe(0);
    expect(await prisma.fornecedorMarcadorVinculo.count({ where: { fornecedorId: id } })).toBe(0);
  });
});
