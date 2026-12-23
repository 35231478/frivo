/**
 * NOVO CADASTRO igual ao do Conta Azul (23/12), rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - código, RG e data de nascimento ou de abertura gravam, editam e limpam; sem o campo no corpo, nada muda;
 *  - o código não se repete na empresa (cliente ou só fornecedor, sem diferenciar maiúsculas); o da outra empresa não conta;
 *  - quem é só fornecedor grava endereço e informações fiscais e, ao virar cliente pela lista, leva tudo;
 *  - os filtros de cidade, código e inscrição da lista acham também quem é só fornecedor.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/cadastro-completo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cadcompleto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });
const novo = (cpfCnpj: string, extra: Record<string, unknown> = {}) => ({ tipoPessoa: "JURIDICA", nome: "Cliente Teste", cpfCnpj, ...extra });

describe.skipIf(!URL_PG)("Novo cadastro completo (PostgreSQL real)", () => {
  let prisma: any;
  let whereClientes: typeof import("@/lib/listas/filtros").whereClientes;
  let whereFornecedoresAvulsos: typeof import("@/lib/listas/filtros").whereFornecedoresAvulsos;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ whereClientes, whereFornecedoresAvulsos } = await import("@/lib/listas/filtros"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    // Quem existe só como fornecedor: o da e1 gravado só com dígitos; o da e2 com o CNPJ de outro teste
    await prisma.fornecedor.createMany({ data: [
      { id: "fExist", empresaId: "e1", nome: "Peças Exemplo Ltda", documento: "11222333000181" },
      { id: "fOutra", empresaId: "e2", nome: "Da outra", documento: "45723174000110" },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

  it("cliente: código, RG e data gravam, aparecem no histórico, e a edição sem os campos não mexe neles", async () => {
    const r = await chamar("clientes", "POST", {}, { tipoPessoa: "FISICA", nome: "Maria Exemplo", codigo: " C-10 ", rg: "12.345.678-9", dataNascimento: "1990-05-20" });
    expect(r.status).toBe(201);
    const ler = () => prisma.cliente.findUnique({ where: { id: r.json.id } });
    let c = await ler();
    expect({ codigo: c.codigo, rg: c.rg, dia: dia(c.dataNascimento) }).toEqual({ codigo: "C-10", rg: "12.345.678-9", dia: "1990-05-20" });
    expect((await chamar("clientes/[id]", "PUT", { id: r.json.id }, { tipoPessoa: "FISICA", nome: "Maria Exemplo", telefone: "6233334444" })).status).toBe(200);
    c = await ler();
    expect({ codigo: c.codigo, dia: dia(c.dataNascimento) }).toEqual({ codigo: "C-10", dia: "1990-05-20" });
    // A data volta do formulário com a hora (JSON): vale o dia
    await chamar("clientes/[id]", "PUT", { id: r.json.id }, { tipoPessoa: "FISICA", nome: "Maria Exemplo", codigo: "", dataNascimento: "1991-06-21T00:00:00.000Z" });
    c = await ler();
    expect({ codigo: c.codigo, dia: dia(c.dataNascimento) }).toEqual({ codigo: null, dia: "1991-06-21" });
    const h = await prisma.clienteAlteracao.findMany({ where: { clienteId: r.json.id } });
    expect(JSON.stringify(h)).toContain("21/06/1991");
  });

  it("data inválida ou no futuro: 400 no campo, nada gravado", async () => {
    for (const d of ["2024-02-31", "ontem", "2999-01-01"]) {
      const r = await chamar("clientes", "POST", {}, { tipoPessoa: "FISICA", nome: "Data Ruim", dataNascimento: d });
      expect(r.status).toBe(400);
      expect(r.json.campos.dataNascimento).toBeTruthy();
    }
    expect(await prisma.cliente.count({ where: { nome: "Data Ruim" } })).toBe(0);
  });

  it("o código não se repete na empresa: cliente contra cliente e contra só fornecedor; na outra empresa, pode", async () => {
    const a = await chamar("clientes", "POST", {}, { tipoPessoa: "JURIDICA", nome: "Primeira Ltda", nomeFantasia: "Primeira", codigo: "abc" });
    expect(a.status).toBe(201);
    const b = await chamar("clientes", "POST", {}, { tipoPessoa: "JURIDICA", nome: "Segunda", codigo: "ABC" });
    expect(b.status).toBe(400);
    expect(b.json.campos.codigo).toBe("Código já usado no cadastro Primeira.");
    const f = await chamar("cadastros-perfis/fornecedor", "POST", {}, { nome: "Forn", tipoPessoa: "JURIDICA", codigo: "Abc" });
    expect(f.json.campos.codigo).toBe("Código já usado no cadastro Primeira.");
    // o próprio cadastro não disputa com ele mesmo
    expect((await chamar("clientes/[id]", "PUT", { id: a.json.id }, { tipoPessoa: "JURIDICA", nome: "Primeira Ltda", codigo: "ABC" })).status).toBe(200);
    logar("e2");
    expect((await chamar("clientes", "POST", {}, { tipoPessoa: "JURIDICA", nome: "Da outra", codigo: "abc" })).status).toBe(201);
    logar();
  });

  it("só fornecedor: endereço e informações fiscais gravam, a lista filtra por eles e tudo acompanha ao virar cliente", async () => {
    const corpo = {
      nome: "Refri Peças", razaoSocial: "Refri Peças Comércio Ltda", tipoPessoa: "JURIDICA", codigo: "F-7", celular: "(62) 99999-0000", dataNascimento: "2001-03-04",
      inscricaoEstadual: "101234567", indicadorInscricaoEstadual: "CONTRIBUINTE", inscricaoMunicipal: "998877",
      cep: "74000-000", endereco: "rua das flores", numero: "10", bairro: "centro", cidade: "Goiânia", estado: "GO",
    };
    const r = await chamar("cadastros-perfis/fornecedor", "POST", {}, corpo);
    expect(r.status).toBe(201);
    const f = await prisma.fornecedor.findUnique({ where: { id: r.json.id } });
    expect(f).toMatchObject({ nome: "Refri Peças", razaoSocial: "Refri Peças Comércio Ltda", inscricaoEstadual: "101234567", cidade: "Goiânia", estado: "GO", codigoIbge: "5208707", empresaId: "e1" });
    const achados = async (sp: Record<string, string>) => (await prisma.fornecedor.findMany({ where: whereFornecedoresAvulsos("e1", sp) as any })).map((x: any) => x.id);
    for (const sp of [{ cidade: "goiânia" }, { uf: "GO" }, { codigo: "f-7" }, { ie: "1234" }, { im: "9988" }, { pais: "Brasil", cidade: "Goiânia" }, { busca: "Comércio Ltda" }, { busca: "f-7" }] as Record<string, string>[])
      expect(await achados(sp), JSON.stringify(sp)).toEqual([r.json.id]);
    expect(await achados({ cidade: "Campinas" })).toEqual([]);
    // Editar sem mandar o endereço não apaga o endereço; mandar vazio, apaga
    await chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id: r.json.id }, { nome: "Refri Peças", tipoPessoa: "JURIDICA", bairro: "" });
    expect(await prisma.fornecedor.findUnique({ where: { id: r.json.id } })).toMatchObject({ cidade: "Goiânia", bairro: null, codigo: "F-7" });
    // Outra empresa não edita
    logar("e2");
    expect((await chamar("cadastros-perfis/fornecedor/[id]", "PUT", { id: r.json.id }, corpo)).status).toBe(404);
    logar();
    const { trocarPerfil } = await import("@/lib/clientes/perfis-server");
    const t = await prisma.$transaction((tx: any) => trocarPerfil(tx, { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana" }, { tipo: "fornecedor", id: r.json.id }, "cliente", true, { clienteEditar: true, clienteCriar: true, fornecedor: true }));
    expect(t.status).toBe("feito");
    const c = await prisma.cliente.findFirst({ where: { fornecedor: { id: r.json.id } } });
    expect(c).toMatchObject({ nome: "Refri Peças Comércio Ltda", nomeFantasia: "Refri Peças", codigo: "F-7", cidade: "Goiânia", codigoIbge: "5208707", inscricaoEstadual: "101234567", indicadorInscricaoEstadual: "CONTRIBUINTE" });
    expect(dia(c.dataNascimento)).toBe("2001-03-04");
    const { where } = await whereClientes("e1", { codigo: "F-7" } as any);
    expect((await prisma.cliente.findMany({ where })).map((x: any) => x.id)).toEqual([c.id]);
  });
});
