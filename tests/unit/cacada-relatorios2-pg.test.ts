/**
 * Caçada de defeitos dos relatórios, 2ª volta (PostgreSQL real):
 *  - RL2-1: a Visão de caixa conta o recebido e o pago em conta que depois foi inativada (antes sumia, e a Análise de
 *    pagamentos e recebimentos e a DRE de competência contavam);
 *  - RL2-2: a previsão de contrato (PREVISTO) com vencimento passado não é "Vencido" na Posição e na Relação de contas
 *    (como nos Inadimplentes e no card Vencidos); fica a vencer, sem maior atraso e sem "próximo vencimento" no passado;
 *  - RL2-3: o PDF do Cumprimento de prazos pede Relatórios › Ver, além de Exportar (a tela pede Ver).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-relatorios2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_relatorios2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const AGORA = new Date("2026-12-22T15:00:00.000Z");
const meio = (d: string) => new Date(`${d}T12:00:00.000Z`);

describe.skipIf(!URL_PG)("Caçada dos relatórios, 2ª volta (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "serv", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" },
    ] });
    await prisma.categoriaFinanceira.update({ where: { id: "serv" }, data: { grupoId: "g301" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "novo", empresaId: "e1", nome: "Banco Novo", tipo: "CORRENTE", saldoInicial: 0, padrao: true },
      { id: "antigo", empresaId: "e1", nome: "Banco Antigo", tipo: "CORRENTE", saldoInicial: 0 },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("RL2-1: o recebido numa conta inativada depois continua na Visão de caixa do mês", async () => {
    await prisma.contaReceber.create({ data: {
      id: "crFev", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Manutenção", valor: 10000, valorRecebido: 10000, status: "RECEBIDO",
      categoriaId: "serv", contaBancariaId: "antigo", dataCompetencia: meio("2026-02-10"), dataVencimento: meio("2026-02-10"), dataRecebimento: meio("2026-02-10"),
    } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "crFev", valor: 10000, data: meio("2026-02-10"), contaBancariaId: "antigo" } });
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const receita = async () => ((await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA)).linhas as any[])
      .find((l: any) => l.tipo === "secao" && l.secao.secao === "RECEITA_BRUTA").secao.valores[1];
    expect(await receita()).toBe(10000);
    await prisma.contaBancaria.update({ where: { id: "antigo" }, data: { ativo: false } });
    expect(await receita()).toBe(10000);
    // O Extrato também continua com ele (o seletor é que oferece só as contas ativas)
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { de: "2026-02-01", ate: "2026-02-28" }, AGORA);
    expect(e.linhas.some((l: any) => l.realizada && l.valor === 10000)).toBe(true);
  });

  it("RL2-2: a previsão de contrato vencida fica a vencer na Posição de contas (não é Vencido nem atraso)", async () => {
    await prisma.contaReceber.createMany({ data: [
      { id: "prev", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Contrato dez/26", valor: 500, status: "PREVISTO", categoriaId: "serv",
        dataCompetencia: meio("2026-12-10"), dataVencimento: meio("2026-12-10") },
      { id: "venc", empresaId: "e1", clienteId: "c1", numero: "CR-3", descricao: "Fatura nov/26", valor: 300, status: "ATRASADO", categoriaId: "serv",
        dataCompetencia: meio("2026-12-15"), dataVencimento: meio("2026-12-15") },
    ] });
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const p = await posicaoDaEmpresa("e1", { periodo: "todos", lado: "receber" }, ["receber"], AGORA);
    const linha = p.linhas.find((l: any) => l.chave === "c1")!;
    expect(linha.vencido).toBe(300);
    expect(linha.aVencer).toBe(500);
    expect(linha.maiorAtraso).toBe(7);
    expect(linha.proximo).toBeNull();
  });

  it("RL2-3: o PDF do Cumprimento de prazos com Exportar e sem Ver é recusado", async () => {
    const { GET } = await import("@/app/api/relatorios/cumprimento-prazos/route");
    const so = montarPermissoes({ relatorios: ["exportar"] });
    expect(so.relatorios?.exportar).toBe(true);
    expect(so.relatorios?.visualizar).toBeFalsy();
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes: so, tecnicoId: null } };
    const r = await GET(new NextRequest("http://localhost/api/relatorios/cumprimento-prazos?periodo=todos"));
    expect(r.status).toBe(403);
    // Com as duas, segue (o PDF sai)
    sessao.atual = { user: { ...sessao.atual.user, permissoes: permissoesTotais() } };
    expect((await GET(new NextRequest("http://localhost/api/relatorios/cumprimento-prazos?periodo=todos"))).status).toBe(200);
  });
});
