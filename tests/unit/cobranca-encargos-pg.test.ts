/**
 * Cobrança C1 — Configurar cobranças, pela rota real com PostgreSQL real:
 *  - GET sem configuração: o padrão de fábrica (2% e 1% nos dois meios); PUT grava os quatro e GET devolve;
 *  - o boleto grava nas colunas que a emissão do banco já lê (encargosDaEmpresa devolve o mesmo, sem mudar a emissão);
 *  - PUT fora da faixa é recusado e nada muda; PUT exige Configurações › gerenciar; GET: Contas a receber ou
 *    Configurações › visualizar;
 *  - multiempresa: a outra empresa não vê nem muda;
 *  - a tela geral de Configurações não sobrescreve nenhum dos quatro.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cobranca-encargos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cobranca_encargos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "u1@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

const FABRICA = { BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 }, PIX: { multaPercentual: 2, jurosPercentualMes: 1 } };
const NOVO = { BOLETO: { multaPercentual: 1.5, jurosPercentualMes: 0.5 }, PIX: { multaPercentual: 2, jurosPercentualMes: 0.33 } };

describe.skipIf(!URL_PG)("Configurar cobranças (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/configuracoes/cobrancas/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/configuracoes/cobrancas/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ler = async () => { const r = await rota.GET(new NextRequest("http://localhost/api/configuracoes/cobrancas")); return { status: r.status, json: await r.json() }; };
  const gravar = async (corpo: unknown) => {
    const r = await rota.PUT(new NextRequest("http://localhost/api/configuracoes/cobrancas", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }));
    return { status: r.status, json: await r.json() };
  };

  it("sem configuração: o padrão de fábrica; grava os quatro e lê de volta", async () => {
    logar();
    expect((await ler()).json).toEqual(FABRICA);
    const r = await gravar(NOVO);
    expect(r.status).toBe(200);
    expect(r.json).toEqual(NOVO);
    expect((await ler()).json).toEqual(NOVO);
  });

  it("o boleto ficou nas colunas que a emissão do banco já lê", async () => {
    const { encargosDaEmpresa } = await import("@/lib/financeiro/boleto-server");
    expect(await encargosDaEmpresa("e1")).toEqual(NOVO.BOLETO);
    const c = await prisma.configuracao.findUnique({ where: { empresaId: "e1" } });
    expect([Number(c.pixMultaPercentual), Number(c.pixJurosMesPercentual)]).toEqual([2, 0.33]);
  });

  it("o Informar recebimento pede também os feriados da empresa: só os dela, e só os ativos", async () => {
    await prisma.feriado.createMany({ data: [
      { empresaId: "e1", nome: "Aniversário da cidade", data: new Date("2027-04-15T00:00:00Z"), todoAno: true },
      { empresaId: "e1", nome: "Ponte", data: new Date("2027-04-16T00:00:00Z") },
      { empresaId: "e1", nome: "Inativo", data: new Date("2027-04-19T00:00:00Z"), ativo: false },
      { empresaId: "e2", nome: "De outra empresa", data: new Date("2027-04-20T00:00:00Z") },
    ] });
    const r = await rota.GET(new NextRequest("http://localhost/api/configuracoes/cobrancas?feriados"));
    expect((await r.json()).feriados).toEqual({ datas: ["2027-04-16"], todoAno: ["04-15"] });
  });
  it("fora da faixa (ou faltando um meio) é recusado e nada muda", async () => {
    logar();
    expect((await gravar({ ...NOVO, PIX: { multaPercentual: 11, jurosPercentualMes: 1 } })).status).toBe(400);
    expect((await gravar({ ...NOVO, BOLETO: { multaPercentual: -1, jurosPercentualMes: 1 } })).status).toBe(400);
    expect((await gravar({ BOLETO: NOVO.BOLETO })).status).toBe(400);
    expect((await ler()).json).toEqual(NOVO);
  });

  it("permissões: PUT só com Configurações › gerenciar; GET com Contas a receber ou Configurações › visualizar", async () => {
    logar("e1", montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await gravar(FABRICA)).status).toBe(403);
    expect((await ler()).status).toBe(200);
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    expect((await ler()).json).toEqual(NOVO);
    logar("e1", montarPermissoes({ ordens: ["visualizar"] }));
    expect((await ler()).status).toBe(403);
    logar();
    expect((await ler()).json).toEqual(NOVO);
  });

  it("multiempresa: a outra empresa continua no padrão de fábrica e grava só o dela", async () => {
    logar("e2");
    expect((await ler()).json).toEqual(FABRICA);
    await gravar({ ...FABRICA, PIX: { multaPercentual: 1, jurosPercentualMes: 1 } });
    logar("e1");
    expect((await ler()).json).toEqual(NOVO);
  });

  it("a tela geral de Configurações devolve tudo no PUT e não mexe na multa e nos juros", async () => {
    logar();
    const geral = await import("@/app/api/configuracoes/route");
    const atual = await (await geral.GET()).json();
    const r = await geral.PUT(new NextRequest("http://localhost/api/configuracoes", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...atual, boletoMultaPercentual: 9, boletoJurosMesPercentual: 9, pixMultaPercentual: 9, pixJurosMesPercentual: 9 }),
    }));
    expect(r.status).toBeLessThan(500);
    expect((await ler()).json).toEqual(NOVO);
  });
});
