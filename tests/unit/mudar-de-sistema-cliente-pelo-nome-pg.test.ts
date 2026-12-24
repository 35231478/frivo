/**
 * Mudar de sistema: locais, contatos, equipamentos e contratos do Field Control trazem só o nome do cliente. Com as rotas
 * reais num PostgreSQL real: a linha acha o cliente pelo nome ou pelo nome fantasia; nome de dois clientes não entra
 * sozinho; cliente de outra empresa nunca casa; o CNPJ/CPF, quando vem, continua mandando.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { lerCapacidade } from "@/lib/importacao/entidades";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mudar_nome_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

async function importar(entidade: string, etapa: "previa" | "confirmar", linhas: string[][]) {
  const fd = new FormData();
  fd.append("arquivo", new File([gerarCsv(linhas)], "dados.csv", { type: "text/csv" }));
  fd.append("etapa", etapa);
  const { POST } = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const erros = (r: any) => r.json.analise.linhas.map((l: any) => l.erros);

describe("capacidade em HP", () => {
  it.each([["8 HP", "8 HP"], ["10hp", "10 HP"], ["7,5 HP", "7,5 HP"], ["5 TR", "5 TR"], ["36.000", "36.000 BTU/h"]])("%s", (v, e) => expect(lerCapacidade(v)).toEqual({ valor: e }));
});

describe.skipIf(!URL_PG)("o cliente pelo nome (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/importacao/[entidade]/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["contrato", "equipamento", "contatoCliente", "unidade", "cliente"]) await prisma[m].deleteMany({});
    await prisma.empresa.deleteMany({});
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Pão Quente Alimentos Ltda", nomeFantasia: "Padaria Pão Quente", cpfCnpj: "11.222.333/0001-81", tipoPessoa: "JURIDICA" },
      { id: "c2", empresaId: "e1", nome: "Rede Sul Matriz", nomeFantasia: "Rede Sul", cpfCnpj: "11.444.777/0001-61", tipoPessoa: "JURIDICA" },
      { id: "c3", empresaId: "e1", nome: "Rede Sul Filial", nomeFantasia: "Rede Sul", cpfCnpj: "48.372.015/0001-07", tipoPessoa: "JURIDICA" },
      { id: "c4", empresaId: "e1", nome: "João Sem Documento", tipoPessoa: "FISICA" },
      { id: "x1", empresaId: "e2", nome: "Só da Outra", cpfCnpj: "529.982.247-25", tipoPessoa: "FISICA" },
    ] });
    await prisma.unidade.createMany({ data: ["c1", "c2", "c3", "c4"].map((c) => ({ id: `u-${c}`, empresaId: "e1", clienteId: c, nome: "Principal", principal: true })) });
    sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } };
  });

  it("locais: pelo fantasia, pelo nome e o cliente sem documento", async () => {
    const r = await importar("unidades", "confirmar", [["Cliente", "Nome", "Cidade"], ["padaria pao quente", "Loja Centro", "Goiânia"], ["Rede Sul Matriz", "Depósito", "Goiânia"], ["João Sem Documento", "Casa", "Goiânia"]]);
    expect(r.json).toMatchObject({ criados: 3 });
    expect((await prisma.unidade.findMany({ where: { principal: false }, orderBy: { nome: "asc" } })).map((u: any) => [u.nome, u.clienteId])).toEqual([["Casa", "c4"], ["Depósito", "c2"], ["Loja Centro", "c1"]]);
  });

  it("nome de dois clientes, nome que não existe e cliente de outra empresa não entram", async () => {
    const r = await importar("contatos", "previa", [["Cliente", "Nome"], ["Rede Sul", "Ana"], ["Ninguém", "Bia"], ["Só da Outra", "Caio"]]);
    expect(erros(r)).toEqual([
      ["cnpj_cpf: há mais de um cliente com o nome “Rede Sul”. Preencha o CNPJ ou CPF."],
      ["cnpj_cpf: nenhum cliente com o nome “Ninguém”. Importe os clientes antes ou preencha o CNPJ ou CPF."],
      ["cnpj_cpf: nenhum cliente com o nome “Só da Outra”. Importe os clientes antes ou preencha o CNPJ ou CPF."],
    ]);
  });

  it("com as duas colunas, o CNPJ manda; na linha sem ele, vale o nome", async () => {
    const r = await importar("contatos", "confirmar", [["CNPJ", "Cliente", "Nome"], ["48.372.015/0001-07", "Rede Sul", "Ana"], ["", "Padaria Pão Quente", "Bia"]]);
    expect(r.json).toMatchObject({ criados: 2 });
    expect((await prisma.contatoCliente.findMany({ orderBy: { nome: "asc" } })).map((c: any) => [c.nome, c.clienteId])).toEqual([["Ana", "c3"], ["Bia", "c1"]]);
  });

  it("equipamentos: janela, HP e a ficha sem marca, que avisa; a marca vazia não apaga a que já existe", async () => {
    const cab = ["Número de série", "Modelo", "Tipo de equipamento", "Marca", "Capacidade", "Cliente"];
    const planilha = [cab, ["SN1", "CCF12", "Ar-condicionado de janela", "", "10000", "Padaria Pão Quente"], ["SN2", "MV8", "VRF", "LG", "8 HP", "João Sem Documento"]];
    const p = await importar("equipamentos", "previa", planilha);
    expect(erros(p)).toEqual([[], []]);
    expect(p.json.analise.linhas[0].avisos).toEqual(["Sem marca: completar na visita."]);
    expect((await importar("equipamentos", "confirmar", planilha)).json).toMatchObject({ criados: 2 });
    const eq = () => prisma.equipamento.findMany({ orderBy: { numeroSerie: "asc" } });
    expect((await eq()).map((e: any) => [e.numeroSerie, e.tipo, e.marca, e.modelo, e.capacidade, e.unidadeId])).toEqual([["SN1", "AR_CONDICIONADO_JANELA", "", "CCF12", "10.000 BTU/h", "u-c1"], ["SN2", "VRF", "LG", "MV8", "8 HP", "u-c4"]]);
    await importar("equipamentos", "confirmar", [cab, ["SN2", "", "VRF", "", "10 HP", "João Sem Documento"]]);
    expect((await eq())[1]).toMatchObject({ marca: "LG", modelo: "MV8", capacidade: "10 HP" });
  });

  it("contratos pelo nome do cliente", async () => {
    const cab = ["Número", "Cliente", "Tipo", "Início da vigência", "Fim da vigência", "Valor", "Periodicidade", "Dia de vencimento"];
    const p = await importar("contratos", "previa", [cab, ["CT-1", "Rede Sul", "PMOC", "01/02/2026", "31/01/2027", "380,00", "Mensal", "5"]]);
    expect(erros(p)[0]).toEqual(["cnpj_cpf: há mais de um cliente com o nome “Rede Sul”. Preencha o CNPJ ou CPF."]);
    const r = await importar("contratos", "confirmar", [cab, ["CT-1", "Padaria Pão Quente", "PMOC", "01/02/2026", "31/01/2027", "380,00", "Trimestral", "5"]]);
    expect(r.json).toMatchObject({ criados: 1 });
    expect(await prisma.contrato.findFirst()).toMatchObject({ clienteId: "c1", periodicidade: "TRIMESTRAL" });
  });
});
