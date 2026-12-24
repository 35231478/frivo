/**
 * Mudar de sistema: a exportação de Fornecedores traz razão social, inscrição estadual e endereço. O cadastro tem todos
 * esses campos, mas a planilha não os lia: a prévia só dizia "ignoradas" e o fornecedor entrava sem eles.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { CAMPOS_FISCAIS_FORNECEDOR, IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mudar_fornecedor_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const CAB = ["Nome", "Razão social", "CNPJ", "Inscrição Estadual", "E-mail", "CEP", "Estado", "Cidade", "Endereço", "Número", "Bairro", "Complemento", "Observações"];
const LINHA = ["Friopeças", "Friopeças Comercial Ltda", "11.444.777/0001-61", "10.234.567-8", "vendas@friopecas.exemplo", "74015010", "GO", "Goiânia", "Avenida Goiás", "500", "Setor Central", "Loja 2", "Entrega às terças"];
const ctx = () => ({ existentes: new Map(), refs: {}, podeAtualizar: true, mapas: {} }) as any;
const ler = (cab: string[], ...ls: string[][]) => analisar([cab, ...ls], IMPORTACOES.fornecedores, ctx());

describe("a planilha de fornecedores lê o cadastro inteiro", () => {
  it("razão social, inscrição estadual e endereço entram, e nenhuma coluna fica ignorada", () => {
    const a = ler(CAB, LINHA);
    expect(a.colunasIgnoradas).toEqual([]);
    expect(a.linhas[0].erros).toEqual([]);
    expect(a.linhas[0].dados).toMatchObject({
      nome: "Friopeças", razaoSocial: "Friopeças Comercial Ltda", inscricaoEstadual: "10.234.567-8", cep: "74015-010", endereco: "Avenida Goiás", numero: "500",
      complemento: "Loja 2", bairro: "Setor Central", cidade: "Goiânia", estado: "GO",
    });
  });
  it("só com Razão social, ela continua sendo o nome; igual ao nome, não se repete", () => {
    expect(ler(["Razão Social", "CNPJ"], ["Friopeças Comercial Ltda", "11.444.777/0001-61"]).linhas[0].dados).toMatchObject({ nome: "Friopeças Comercial Ltda" });
    const l = ler(["Razão Social", "Nome"], ["FRIOPECAS", "Friopeças"]).linhas[0];
    expect([l.erros, l.dados?.nome, l.dados?.razaoSocial]).toEqual([[], "Friopeças", undefined]);
  });
  it("CEP ou estado errado é apontado na linha", () => {
    const { erros } = ler(["Nome", "CEP", "Estado"], ["A Peças", "740", "Goias do Sul"]).linhas[0];
    expect(erros.map((e) => e.split(/[: ]/)[0]).sort()).toEqual(["cep", "estado"]);
  });
});

describe.skipIf(!URL_PG)("gravado no PostgreSQL real", () => {
  let prisma: any;
  async function importar(linhas: string[][], entidade = "fornecedores") {
    const fd = new FormData();
    fd.append("arquivo", new File([gerarCsv(linhas)], "f.csv", { type: "text/csv" }));
    fd.append("etapa", "confirmar");
    const { POST } = await import("@/app/api/importacao/[entidade]/route");
    return (await POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) })).status;
  }
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const e = await prisma.empresa.create({ data: { nome: "Brisa Sul Fictícia", cnpj: "12345678000190", email: "e@brisa.exemplo" } });
    const u = await prisma.usuario.create({ data: { empresaId: e.id, nome: "Ana Fictícia", email: "ana@brisa.exemplo", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: u.id, empresaId: e.id, role: "ADMIN", name: "Ana Fictícia", permissoes: permissoesTotais() } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria com todos os campos; a planilha seguinte sem o endereço não o apaga", async () => {
    expect(await importar([CAB, LINHA])).toBe(200);
    const ler = () => prisma.fornecedor.findFirst({ select: { nome: true, ...Object.fromEntries(CAMPOS_FISCAIS_FORNECEDOR.map((c) => [c, true])) } });
    const esperado = { nome: "Friopeças", razaoSocial: "Friopeças Comercial Ltda", inscricaoEstadual: "10.234.567-8", cep: "74015-010", endereco: "Avenida Goiás", numero: "500", complemento: "Loja 2", bairro: "Setor Central", cidade: "Goiânia", estado: "GO" };
    expect(await ler()).toEqual(esperado);
    expect(await importar([["Nome", "CNPJ", "Número"], ["Friopeças", "11.444.777/0001-61", "502"]])).toBe(200);
    expect([await ler(), await prisma.fornecedor.count()]).toEqual([{ ...esperado, numero: "502" }, 1]);
  });

  it("cliente que também é fornecedor: um cadastro só, nas duas ordens", async () => {
    const ligacao = async (documento: string) => (await prisma.fornecedor.findFirst({ where: { documento }, select: { perfilFornecedor: true, cliente: { select: { cpfCnpj: true } } } }));
    // Clientes primeiro: a planilha de fornecedores se liga pelo CNPJ
    expect(await importar([["Nome", "CNPJ"], ["Auto Peças Avenida", "11.222.333/0001-81"]], "clientes")).toBe(200);
    expect(await importar([["Nome", "CNPJ"], ["Auto Peças", "11222333000181"]])).toBe(200);
    expect(await ligacao("11222333000181")).toEqual({ perfilFornecedor: true, cliente: { cpfCnpj: "11.222.333/0001-81" } });
    // Desfazer a planilha de fornecedores tira a etiqueta, e o cliente fica
    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "fornecedores" }, orderBy: { criadoEm: "desc" }, select: { id: true } });
    const { POST } = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
    expect((await POST(new NextRequest("http://localhost/x", { method: "POST" }), { params: Promise.resolve({ id: lote.id }) })).status).toBe(200);
    expect([await ligacao("11222333000181"), await prisma.cliente.count()]).toEqual([null, 1]);
    expect(await importar([["Nome", "CNPJ"], ["Auto Peças", "11222333000181"]])).toBe(200);
    // Fornecedores primeiro: a coluna perfil diz que ele também é cliente
    expect(await importar([["Nome", "CNPJ", "perfil"], ["Friopeças", "11.444.777/0001-61", "Cliente e fornecedor"]], "clientes")).toBe(200);
    expect(await ligacao("11444777000161")).toEqual({ perfilFornecedor: true, cliente: { cpfCnpj: "11.444.777/0001-61" } });
    expect([await prisma.fornecedor.count(), await prisma.cliente.count()]).toEqual([2, 2]);
  });
});
