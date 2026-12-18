/**
 * 17/12, item 3 — regra automática de retenção, rotas reais, Prisma real, PostgreSQL real:
 *  - a regra é da empresa (Dados fiscais), só com Financeiro › Fiscal; desligada até alguém ligar;
 *  - o cliente grava "órgão público" pela rota do cadastro;
 *  - a retenção herdada (a mesma do Faturar, da medição do contrato e do Faturar o mês) usa o regime do cliente e os
 *    limites; o "reter" do serviço vale por cima; com a regra desligada, tudo como antes.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/regra-retencao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_regra_ret_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Retenção automática pelo regime do cliente (PostgreSQL real)", () => {
  let prisma: any;
  let retencoesHerdadas: typeof import("@/lib/financeiro/retencoes-server").retencoesHerdadas;
  const reter = (clienteId: string, valor: number, servicoId = "sManu") =>
    retencoesHerdadas("e1", { valorTotal: valor, valorLiquido: valor, linhas: [{ tipo: "SERVICO", valorTotal: valor, servicoId }] }, { clienteId });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ retencoesHerdadas } = await import("@/lib/financeiro/retencoes-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "cNormal", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11", optanteSimples: false },
      { id: "cSimples", empresaId: "e1", nome: "Padaria Exemplo", cpfCnpj: "22.222.222/0001-22", optanteSimples: true },
      { id: "cOrgao", empresaId: "e1", nome: "Prefeitura Exemplo", cpfCnpj: "33.333.333/0001-33", orgaoPublico: true },
    ] });
    await prisma.servico.createMany({ data: [
      // manutenção sem nenhuma retenção marcada (a regra decide)
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      // exceção manual: o serviço marca "reter PIS/COFINS/CSLL"
      { id: "sRet", empresaId: "e1", nome: "Locação de mão de obra", codigo: "MAO01", codigoLc116: "17.05", retPis: true, aliquotaPIS: 0.65, retCofins: true, aliquotaCOFINS: 3, retCsll: true, aliquotaCSLL: 1 },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("desligada (quem já usa): nada muda — só o \"reter\" do serviço", async () => {
    expect((await chamar("fiscal/regra-retencao", "GET")).json.regra.ativa).toBe(false);
    expect((await reter("cNormal", 5000)).total).toBe(0);
    expect((await reter("cSimples", 5000, "sRet")).campos).toMatchObject({ retPisAliquota: 0.65, retCofinsAliquota: 3, retCsllAliquota: 1, retIrAliquota: null });
  });

  it("Dados fiscais: grava a regra só com o Fiscal; outra empresa não vê", async () => {
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "medicoes"] }), "OPERADOR");
    expect((await chamar("fiscal/regra-retencao", "GET")).status).toBe(403);
    expect((await chamar("fiscal/regra-retencao", "PUT", { ativa: true })).status).toBe(403);
    logar();
    expect((await chamar("fiscal/regra-retencao", "PUT", { aliquotas: { pis: "0" } })).status).toBe(400);
    const r = await chamar("fiscal/regra-retencao", "PUT", { ativa: true, csrf: { modo: "ACIMA_LIMITE", limite: "215,05" }, irrf: { modo: "ACIMA_LIMITE", limite: "10" } });
    expect(r.status).toBe(200);
    expect(r.json.regra).toMatchObject({ ativa: true, aliquotas: { pis: 0.65, cofins: 3, csll: 1, ir: 1.5, irOrgaoPublico: 4.8 } });
    logar("e2");
    expect((await chamar("fiscal/regra-retencao", "GET")).json.regra.ativa).toBe(false);
    logar();
  });

  it("ligada: regime normal acima dos limites retém IR, PIS, COFINS e CSLL; abaixo, nada", async () => {
    const r = await reter("cNormal", 5000);
    expect(r.campos).toMatchObject({ retIrAliquota: 1.5, retPisAliquota: 0.65, retCofinsAliquota: 3, retCsllAliquota: 1, retIssAliquota: null, retInssAliquota: null });
    expect(r.total).toBe(307.5); // 75 + 32,50 + 150 + 50
    expect((await reter("cNormal", 200)).total).toBe(0); // nota até R$ 215,05 e IR de R$ 3,00
  });

  it("Simples: sem PIS/COFINS/CSLL, só o IRRF; a exceção manual do serviço continua valendo", async () => {
    expect((await reter("cSimples", 5000)).campos).toMatchObject({ retIrAliquota: 1.5, retPisAliquota: null, retCofinsAliquota: null, retCsllAliquota: null });
    expect((await reter("cSimples", 5000, "sRet")).campos).toMatchObject({ retIrAliquota: 1.5, retPisAliquota: 0.65, retCofinsAliquota: 3, retCsllAliquota: 1 });
  });

  it("órgão público: IRRF de 4,80%; o cadastro do cliente grava o campo pela rota", async () => {
    expect((await reter("cOrgao", 5000)).campos).toMatchObject({ retIrAliquota: 4.8, retPisAliquota: 0.65 });
    const atual = await prisma.cliente.findUnique({ where: { id: "cNormal" } });
    const res = await (await import("@/app/api/clientes/[id]/route")).PUT(
      new NextRequest("http://localhost/api/clientes/cNormal", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipoPessoa: "JURIDICA", nome: atual.nome, cpfCnpj: atual.cpfCnpj, orgaoPublico: true }) }),
      { params: Promise.resolve({ id: "cNormal" }) },
    );
    expect(res.status).toBeLessThan(300);
    expect((await prisma.cliente.findUnique({ where: { id: "cNormal" } })).orgaoPublico).toBe(true);
    expect((await reter("cNormal", 5000)).campos.retIrAliquota).toBe(4.8);
  });
});
