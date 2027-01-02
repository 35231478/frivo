/**
 * Aviso de conta vencida na Nova OS, contra PostgreSQL real: a rota manda só o que Contas a receber mostra como Vencido (a
 * previsão que ninguém faturou fica fora, senão "Ver contas" abriria vazio), e só para quem vê o financeiro do cliente.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nova_os_vencida_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Nova OS: valor vencido do cliente (PostgreSQL real)", () => {
  let prisma: any;
  const pedir = async (permissoes = permissoesTotais(), role = "ADMIN") => {
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role, permissoes, tecnicoId: null } };
    const { GET } = await import("@/app/api/clientes/[id]/status-financeiro/route");
    return (await GET(null as any, { params: Promise.resolve({ id: "c1" }) })).json();
  };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa e1", cnpj: "12345678000190", email: "e1@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente", tipoPessoa: "JURIDICA" } });
    const conta = (numero: string, status: string, valor: number, dia: string, valorRecebido = 0) =>
      prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero, status, valor, valorRecebido, dataVencimento: new Date(`${dia}T00:00:00Z`), descricao: numero } });
    await conta("CR-1", "A_RECEBER", 450, "2020-01-10", 50);
    await conta("CR-2", "PREVISTO", 1000, "2020-01-10");
    await conta("CR-3", "A_RECEBER", 700, "2090-01-10");
    await conta("CR-4", "RECEBIDO", 300, "2020-01-10", 300);
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("soma só o vencido da lista, pelo que falta receber", async () => {
    expect((await pedir()).valorVencido).toBe(400);
  });
  it("quem não vê o financeiro não recebe o valor", async () => {
    expect(await pedir(montarPermissoes({ ordens: ["visualizar", "criar"], clientes: ["visualizar"] }), "OPERADOR")).not.toHaveProperty("valorVencido");
  });
});
