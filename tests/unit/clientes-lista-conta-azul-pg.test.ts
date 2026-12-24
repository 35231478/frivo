/**
 * Filtros, opções e exportação da lista de Clientes e fornecedores (auditoria do Conta Azul, linhas 440 a 445 e 472) com
 * Prisma e PostgreSQL reais, em duas empresas.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lista_ca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role, permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("lista de Clientes e fornecedores (PostgreSQL real)", () => {
  let prisma: any;
  let f: typeof import("@/lib/listas/filtros");
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    f = await import("@/lib/listas/filtros");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "sp", empresaId: "e1", nome: "Padaria & Cia", tipoPessoa: "JURIDICA", cidade: "Campinas", estado: "SP", inscricaoEstadual: "110.042", inscricaoMunicipal: "777", criadoEm: new Date("2027-01-10T01:30:00Z") }, // 09/01 à noite em Brasília
      { id: "rj", empresaId: "e1", nome: "Ana Souza", tipoPessoa: "FISICA", cidade: "Niterói", estado: "RJ", criadoEm: new Date("2027-02-01T12:00:00Z") },
      { id: "cl", empresaId: "e1", nome: "Frio Sur", tipoPessoa: "ESTRANGEIRA", pais: "Chile", cidade: "Santiago", criadoEm: new Date("2027-02-01T12:00:00Z") },
      { id: "x2", empresaId: "e2", nome: "Da outra", tipoPessoa: "JURIDICA", cidade: "Campinas", estado: "SP", pais: "Peru" },
    ] });
    // A Ana tem um local ativo em Campinas, SP, e um inativo em Santos
    await prisma.unidade.createMany({ data: [
      { id: "l1", empresaId: "e1", clienteId: "rj", nome: "Loja", cidade: "campinas", estado: "SP" }, { id: "l2", empresaId: "e1", clienteId: "rj", nome: "Antiga", cidade: "Santos", estado: "SP", ativo: false },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "fPJ", empresaId: "e1", nome: "Peças PJ", documento: "11222333000181" }, { id: "fPF", empresaId: "e1", nome: "Peças PF", documento: "11144477735" }, { id: "fSem", empresaId: "e1", nome: "Sem documento" },
    ] });
    logar();
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  const clientes = async (sp: Record<string, string>) => (await prisma.cliente.findMany({ where: f.whereClientes("e1", sp).where, select: { id: true } })).map((c: any) => c.id).sort().join();
  const avulsos = async (sp: Record<string, string>) => {
    const where = f.whereFornecedoresAvulsos("e1", sp);
    return where && (await prisma.fornecedor.findMany({ where, select: { id: true } })).map((c: any) => c.id).sort().join();
  };

  it("cidade e UF acham pelo endereço do cadastro e pelo local ativo, no mesmo endereço", async () => {
    expect(await clientes({ cidade: "Campinas" })).toBe("rj,sp");
    expect(await clientes({ cidade: "Campinas", uf: "RJ" })).toBe("");
    expect(await clientes({ cidade: "Santos" })).toBe("");
    expect(await clientes({ uf: "RJ" })).toBe("rj");
  });
  it("país, tipo de pessoa, inscrições e data do cadastro (dia de Brasília)", async () => {
    expect([await clientes({ pais: "Brasil" }), await clientes({ pais: "Chile" }), await clientes({ pais: "Peru" })]).toEqual(["rj,sp", "cl", ""]);
    expect([await clientes({ pessoa: "FISICA" }), await clientes({ pessoa: "ESTRANGEIRA" })]).toEqual(["rj", "cl"]);
    expect([await clientes({ ie: "042" }), await clientes({ im: "777" })]).toEqual(["sp", "sp"]);
    expect([await clientes({ cadastroDe: "2027-01-09", cadastroAte: "2027-01-09" }), await clientes({ cadastroDe: "2027-01-10" })]).toEqual(["sp", "cl,rj"]);
  });
  it("só fornecedor: o tipo de pessoa vem do documento; a data também vale", async () => {
    expect([await avulsos({ pessoa: "JURIDICA" }), await avulsos({ pessoa: "FISICA" }), await avulsos({})]).toEqual(["fPJ", "fPF", "fPF,fPJ,fSem"]);
    expect(await avulsos({ cadastroAte: "2020-01-01" })).toBe("");
  });
  it("as opções de cidade e país são só da empresa, sem repetir a grafia", async () => {
    const { lugaresDosClientes } = await import("@/lib/clientes/lugares-server");
    expect(await lugaresDosClientes("e1")).toEqual({ cidades: ["Campinas", "Niterói", "Santiago"], paises: ["Brasil", "Chile"] });
  });
  it("Exportar em CSV e XML: as mesmas linhas da planilha, só da empresa, com o registro de quem exportou; sem permissão, 403", async () => {
    const { GET } = await import("@/app/api/importacao/[entidade]/exportar/route");
    const baixar = (formato: string, entidade = "clientes") => GET(new Request(`http://localhost/api/x?formato=${formato}`) as NextRequest, { params: Promise.resolve({ entidade }) } as any);
    const csv = await baixar("csv"), xml = await baixar("xml"), xlsx = await baixar("outro");
    expect([csv, xml, xlsx].map((r) => r.headers.get("content-disposition")!.match(/\.(\w+)"/)![1])).toEqual(["csv", "xml", "xlsx"]);
    const texto = await xml.text(), planilha = await csv.text();
    expect(texto.match(/<cliente>/g)).toHaveLength(3);
    expect(texto).toContain("Padaria &amp; Cia");
    expect(texto + planilha).not.toContain("Da outra");
    expect(planilha.trim().split("\r\n")).toHaveLength(4);
    expect((await baixar("xml", "fornecedores").then((r) => r.text())).match(/<fornecedor>/g)).toHaveLength(3);
    logar({}, "GESTOR");
    expect((await baixar("csv")).status).toBe(403);
    logar();
  });
});
