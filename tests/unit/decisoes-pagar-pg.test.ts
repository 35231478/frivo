/**
 * Decisões D10 e D11 (auditoria 05/12, F16), contas a pagar: PostgreSQL real, rotas de verdade.
 *
 *  - D10: estorno de pagamento com motivo obrigatório e Financeiro › Fluxo de caixa. O pagamento não some: fica
 *    estornado, com quem, quando e o motivo. Saldo e status voltam pela regra de sempre. Multiempresa: 404.
 *  - D11: pagamento acima do saldo entra como juros ou multa, soma ao total e quita a conta (com confirmação).
 *    Pagamento menor ou igual ao saldo segue como antes.
 *  - O SQL de produção (prisma/sql/2027-04-11_pagar_estorno_juros.sql) rodado duas vezes: nada existente muda.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/decisoes-pagar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { hojeDiaCivil } from "@/lib/fuso";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_pagar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const req = (corpo: unknown, metodo = "POST") =>
  new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });

async function pagar(contaId: string, corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/contas-pagar/[id]/pagamentos/route");
  const res: Response = await mod.POST(req({ dataPagamento: "2026-11-15", ...corpo }), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function historico(contaId: string) {
  const mod = await import("@/app/api/contas-pagar/[id]/pagamentos/route");
  const res: Response = await mod.GET(req(undefined, "GET"), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function estornar(contaId: string, corpo: unknown) {
  const mod = await import("@/app/api/contas-pagar/[id]/pagamentos/estornar/route");
  const res: Response = await mod.POST(req(corpo), { params: Promise.resolve({ id: contaId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("D10 e D11: estorno e pagamento acima do saldo (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/contas-pagar/[id]/pagamentos/route");
    await import("@/app/api/contas-pagar/[id]/pagamentos/estornar/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    // Pergunta 7: pagamento só com conta bancária; as contas a pagar daqui saem desta
    await prisma.contaBancaria.create({ data: { id: "cbE1", empresaId: "e1", nome: "Inter PJ" } });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  /** Conta de R$ 1.000,00. Vencimento longe (PENDENTE) ou passado (VENCIDO quando volta a ficar sem pagamento) */
  const criarConta = (id: string, o: Record<string, unknown> = {}) => prisma.contaPagar.create({
    data: {
      id, empresaId: "e1", numero: id.toUpperCase(), fornecedor: "Clima Peças", descricao: "Filtros G4",
      valorTotal: 1000, valorPago: 0, saldoRestante: 1000, status: "PENDENTE", dataVencimento: new Date("2099-12-10T00:00:00Z"), contaBancariaId: "cbE1", ...o,
    },
  });
  beforeEach(async () => {
    await prisma.pagamentoContaPagar.deleteMany({});
    await prisma.contaPagar.deleteMany({});
    await criarConta("cp1");
    como();
  });

  const conta = async (id = "cp1") => {
    const c = await prisma.contaPagar.findUnique({ where: { id } });
    return { total: Number(c.valorTotal), pago: Number(c.valorPago), saldo: Number(c.saldoRestante), status: c.status };
  };
  const pagamentos = (id = "cp1") => prisma.pagamentoContaPagar.findMany({ where: { contaPagarId: id }, orderBy: { criadoEm: "asc" } });

  /* ───────── D11: pagamento acima do saldo ───────── */

  describe("D11: pagamento acima do saldo vira juros ou multa", () => {
    it("pagamento parcial segue como antes: desconta do saldo, sem juros, total igual", async () => {
      const r = await pagar("cp1", { valor: 400, formaPagamento: "PIX" });
      expect(r.status).toBe(201);
      expect(await conta()).toEqual({ total: 1000, pago: 400, saldo: 600, status: "PAGO_PARCIAL" });
      const [p] = await pagamentos();
      expect(p.jurosMulta).toBeNull();
    });

    it("pagamento igual ao saldo quita, sem juros", async () => {
      await pagar("cp1", { valor: 400 });
      expect((await pagar("cp1", { valor: 600 })).status).toBe(201);
      expect(await conta()).toEqual({ total: 1000, pago: 1000, saldo: 0, status: "PAGO_TOTAL" });
      expect((await pagamentos()).map((p: any) => p.jurosMulta)).toEqual([null, null]);
    });

    it("acima do saldo SEM confirmar: 409 com a diferença, e nada é lançado", async () => {
      const r = await pagar("cp1", { valor: 1050 });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(/passa do saldo em R\$\s?50,00/);
      expect(r.json.erro).toMatch(/juros ou multa/);
      expect(await pagamentos()).toHaveLength(0);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });
    });

    it("acima do saldo confirmado: a diferença soma ao total, fica gravada no pagamento e a conta é quitada", async () => {
      const r = await pagar("cp1", { valor: 1050, jurosMulta: 50 });
      expect(r.status).toBe(201);
      expect(await conta()).toEqual({ total: 1050, pago: 1050, saldo: 0, status: "PAGO_TOTAL" });
      const [p] = await pagamentos();
      expect([Number(p.valor), Number(p.jurosMulta)]).toEqual([1050, 50]);
    });

    it("depois de um parcial, o excedente conta sobre o saldo (não sobre o total)", async () => {
      await pagar("cp1", { valor: 400 });
      expect((await pagar("cp1", { valor: 650.25, jurosMulta: 50.25 })).status).toBe(201);
      expect(await conta()).toEqual({ total: 1050.25, pago: 1050.25, saldo: 0, status: "PAGO_TOTAL" });
    });

    it("confirmação que não bate com o saldo de agora é recusada (409): nada de juros que ninguém viu", async () => {
      expect((await pagar("cp1", { valor: 1050, jurosMulta: 40 })).status).toBe(409);
      // juros enviados quando não há excedente (o saldo mudou entre abrir e confirmar)
      const r = await pagar("cp1", { valor: 300, jurosMulta: 20 });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(/saldo da conta mudou/);
      expect(await pagamentos()).toHaveLength(0);
    });

    it("sem Financeiro › Fluxo de caixa: 403, nada muda; outra empresa: 404", async () => {
      como(montarPermissoes({ financeiro: ["visualizar"] }));
      expect((await pagar("cp1", { valor: 1050, jurosMulta: 50 })).status).toBe(403);
      como(permissoesTotais(), "e2");
      expect((await pagar("cp1", { valor: 1050, jurosMulta: 50 })).status).toBe(404);
      expect(await pagamentos()).toHaveLength(0);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });
    });
  });

  /* ───────── PR D do detalhe: multa à parte e desconto ───────── */

  describe("PR D: multa à parte e desconto na quitação", () => {
    it("desconto na quitação: sai do banco o saldo menos o desconto, o total cai e a conta fica quitada", async () => {
      const r = await pagar("cp1", { valor: 950, desconto: 50 });
      expect(r.status).toBe(201);
      expect(await conta()).toEqual({ total: 950, pago: 950, saldo: 0, status: "PAGO_TOTAL" });
      const [p] = await pagamentos();
      expect([Number(p.valor), p.jurosMulta, Number(p.multa), Number(p.desconto)]).toEqual([950, null, 0, 50]);
    });

    it("juros, multa e desconto juntos, depois de um parcial: grava as três partes; o histórico (GET) traz em números", async () => {
      await pagar("cp1", { valor: 400 });
      // saldo 600: sai 600 + 12,50 − 50 = 562,50
      expect((await pagar("cp1", { valor: 562.5, jurosMulta: 12.5, multa: 2.5, desconto: 50 })).status).toBe(201);
      expect(await conta()).toEqual({ total: 962.5, pago: 962.5, saldo: 0, status: "PAGO_TOTAL" });
      const linha = (await historico("cp1")).json.find((p: any) => p.desconto > 0);
      expect([linha.valor, linha.jurosMulta, linha.multa, linha.desconto]).toEqual([562.5, 12.5, 2.5, 50]);
    });

    it("desconto em pagamento parcial, ou com o saldo mudado: 409 e nada é lançado", async () => {
      const r = await pagar("cp1", { valor: 400, desconto: 50 });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(/Desconto só na quitação/);
      expect(await pagamentos()).toHaveLength(0);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });
    });

    it("multa maior que juros e multa, ou negativa: 400", async () => {
      expect((await pagar("cp1", { valor: 1050, jurosMulta: 50, multa: 60 })).status).toBe(400);
      expect((await pagar("cp1", { valor: 1000, desconto: -5 })).status).toBe(400);
      expect(await pagamentos()).toHaveLength(0);
    });

    it("estornar o pagamento com desconto e juros: o total volta ao de antes e o saldo reabre", async () => {
      await pagar("cp1", { valor: 962.5, jurosMulta: 12.5, multa: 2.5, desconto: 50 });
      expect(await conta()).toEqual({ total: 962.5, pago: 962.5, saldo: 0, status: "PAGO_TOTAL" });
      const [p] = await pagamentos();
      const r = await estornar("cp1", { pagamentoId: p.id, motivo: "Desconto lançado errado" });
      expect([r.status, r.json.jurosMulta, r.json.desconto]).toEqual([200, 12.5, 50]);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });
    });
  });

  /* ───────── D10: estorno ───────── */

  describe("D10: estorno de pagamento", () => {
    it("estornar o pagamento que quitou: a conta volta a parcial, saldo volta, o pagamento fica no histórico com quem, quando e motivo", async () => {
      await pagar("cp1", { valor: 400 });
      await pagar("cp1", { valor: 600 });
      expect((await conta()).status).toBe("PAGO_TOTAL");
      const [, segundo] = await pagamentos();
      const antes = Date.now();
      const r = await estornar("cp1", { pagamentoId: segundo.id, motivo: "Lançado na conta errada" });
      expect(r.status).toBe(200);
      expect(r.json.valor).toBe(600);
      expect(await conta()).toEqual({ total: 1000, pago: 400, saldo: 600, status: "PAGO_PARCIAL" });

      // não apaga: os dois continuam lá; o segundo marcado
      const lista = await pagamentos();
      expect(lista).toHaveLength(2);
      const est = lista.find((p: any) => p.id === segundo.id);
      expect(est.estornadoPorId).toBe("uA");
      expect(est.motivoEstorno).toBe("Lançado na conta errada");
      expect(est.estornadoEm.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(Number(est.valor)).toBe(600);
      expect(lista.find((p: any) => p.id !== segundo.id).estornadoEm).toBeNull();

      // o histórico (GET) traz o estornado com o nome de quem estornou
      const h = await historico("cp1");
      expect(h.status).toBe(200);
      const linha = h.json.find((p: any) => p.id === segundo.id);
      expect([linha.valor, linha.estornadoPor, linha.motivoEstorno]).toEqual([600, "Ana Souza", "Lançado na conta errada"]);
      expect(linha.estornadoEm).toBeTruthy();
    });

    it("estornar todos: sem pagamento valendo, a conta volta a PENDENTE (ou VENCIDO, se o vencimento passou)", async () => {
      await pagar("cp1", { valor: 1000 });
      const [p] = await pagamentos();
      expect((await estornar("cp1", { pagamentoId: p.id, motivo: "Pagamento duplicado" })).status).toBe(200);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });

      await criarConta("cp2", { dataVencimento: new Date("2020-01-10T00:00:00Z") });
      await pagar("cp2", { valor: 1000 });
      const [p2] = await pagamentos("cp2");
      expect((await estornar("cp2", { pagamentoId: p2.id, motivo: "Pagamento duplicado" })).status).toBe(200);
      expect(await conta("cp2")).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "VENCIDO" });
    });

    it("estornar o pagamento com juros: os juros saem do total junto", async () => {
      await pagar("cp1", { valor: 400 });
      await pagar("cp1", { valor: 650, jurosMulta: 50 });
      expect(await conta()).toEqual({ total: 1050, pago: 1050, saldo: 0, status: "PAGO_TOTAL" });
      const comJuros = (await pagamentos()).find((p: any) => p.jurosMulta);
      expect((await estornar("cp1", { pagamentoId: comJuros.id, motivo: "Multa cobrada por engano" })).json.jurosMulta).toBe(50);
      expect(await conta()).toEqual({ total: 1000, pago: 400, saldo: 600, status: "PAGO_PARCIAL" });
      // e dá para pagar de novo pelo saldo que voltou
      expect((await pagar("cp1", { valor: 600 })).status).toBe(201);
      expect(await conta()).toEqual({ total: 1000, pago: 1000, saldo: 0, status: "PAGO_TOTAL" });
    });

    it("motivo é obrigatório: vazio, curto ou ausente dá 400 e nada muda", async () => {
      await pagar("cp1", { valor: 1000 });
      const [p] = await pagamentos();
      for (const corpo of [{ pagamentoId: p.id, motivo: "" }, { pagamentoId: p.id, motivo: " . " }, { pagamentoId: p.id }]) {
        const r = await estornar("cp1", corpo);
        expect(r.status, JSON.stringify(corpo)).toBe(400);
        expect(r.json.erro).toMatch(/motivo do estorno/);
      }
      expect((await estornar("cp1", { motivo: "Pagamento duplicado" })).status).toBe(400); // sem pagamento escolhido
      expect(await conta()).toEqual({ total: 1000, pago: 1000, saldo: 0, status: "PAGO_TOTAL" });
      expect((await pagamentos())[0].estornadoEm).toBeNull();
    });

    it("sem Financeiro › Fluxo de caixa: 403 e nada muda (quem só vê o financeiro, ou só tem contas a receber)", async () => {
      await pagar("cp1", { valor: 1000 });
      const [p] = await pagamentos();
      for (const perm of [montarPermissoes({ financeiro: ["visualizar"] }), montarPermissoes({ financeiro: ["visualizar", "contasReceber"] })]) {
        como(perm);
        expect((await estornar("cp1", { pagamentoId: p.id, motivo: "Pagamento duplicado" })).status).toBe(403);
      }
      expect(await conta()).toEqual({ total: 1000, pago: 1000, saldo: 0, status: "PAGO_TOTAL" });
      expect((await pagamentos())[0].estornadoEm).toBeNull();
    });

    it("multiempresa: a outra empresa recebe 404 (conta e histórico); pagamento de outra conta não se estorna por esta", async () => {
      await pagar("cp1", { valor: 1000 });
      const [p] = await pagamentos();
      como(permissoesTotais(), "e2");
      expect((await estornar("cp1", { pagamentoId: p.id, motivo: "Pagamento duplicado" })).status).toBe(404);
      expect((await historico("cp1")).status).toBe(404);
      como();
      await criarConta("cp3");
      expect((await estornar("cp3", { pagamentoId: p.id, motivo: "Pagamento duplicado" })).status).toBe(404);
      expect(await conta()).toEqual({ total: 1000, pago: 1000, saldo: 0, status: "PAGO_TOTAL" });
      expect((await pagamentos())[0].estornadoEm).toBeNull();
    });

    it("não estorna duas vezes (409) nem em conta cancelada (409)", async () => {
      await pagar("cp1", { valor: 400 });
      await pagar("cp1", { valor: 300 });
      const [a, b] = await pagamentos();
      expect((await estornar("cp1", { pagamentoId: a.id, motivo: "Pagamento duplicado" })).status).toBe(200);
      const de_novo = await estornar("cp1", { pagamentoId: a.id, motivo: "Pagamento duplicado" });
      expect(de_novo.status).toBe(409);
      expect(de_novo.json.erro).toMatch(/já foi estornado/);
      expect(await conta()).toEqual({ total: 1000, pago: 300, saldo: 700, status: "PAGO_PARCIAL" });

      await prisma.contaPagar.update({ where: { id: "cp1" }, data: { status: "CANCELADO" } });
      const cancelada = await estornar("cp1", { pagamentoId: b.id, motivo: "Pagamento duplicado" });
      expect(cancelada.status).toBe(409);
      expect(cancelada.json.erro).toMatch(/cancelada/);
      expect((await pagamentos()).find((p: any) => p.id === b.id).estornadoEm).toBeNull();
    });

    it("dois estornos ao mesmo tempo do mesmo pagamento: só um vale", async () => {
      await pagar("cp1", { valor: 1000 });
      const [p] = await pagamentos();
      const rs = await Promise.all([1, 2].map(() => estornar("cp1", { pagamentoId: p.id, motivo: "Pagamento duplicado" })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await conta()).toEqual({ total: 1000, pago: 0, saldo: 1000, status: "PENDENTE" });
    });

    it("o estornado sai das saídas do mês do painel financeiro", async () => {
      const { resumoFinanceiro } = await import("@/lib/financeiro-server");
      const hoje = hojeDiaCivil(); // o mês de Brasília: na última noite do mês, o universal já é o seguinte
      const dia = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, "0")}-01`;
      await pagar("cp1", { valor: 400, dataPagamento: dia });
      await pagar("cp1", { valor: 250, dataPagamento: dia });
      const saidas = async () => ((await resumoFinanceiro("e1")) as any).meses.at(-1).saidas;
      expect(await saidas()).toBe(650);
      const [p] = await pagamentos();
      await estornar("cp1", { pagamentoId: p.id, motivo: "Pagamento duplicado" });
      expect(await saidas()).toBe(250);
    });
  });
});

/* ───────── O SQL de produção ───────── */

const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-04-11_pagar_estorno_juros.sql");
const SCHEMA_SQL = `teste_sql_pagar_estorno_${process.pid}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA_SQL} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const falha = (q: string) => { try { sql(q); return null; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL_PG)("SQL de produção: estorno e juros do pagamento (PostgreSQL real)", () => {
  const ANTES = `SELECT "id", "conta_pagar_id", "valor"::text, "data_pagamento"::text, COALESCE("forma_pagamento", '-'), COALESCE("observacao", '-'), "criado_em"::text FROM "pagamentos_conta_pagar" ORDER BY "id"`;
  let original = "";
  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE; CREATE SCHEMA ${SCHEMA_SQL};`]);
    // As tabelas como estão HOJE (só o que importa), com dados
    sql(`
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "valor_total" DECIMAL(12,2) NOT NULL, "valor_pago" DECIMAL(12,2) NOT NULL DEFAULT 0, "saldo_restante" DECIMAL(12,2) NOT NULL, "status" TEXT NOT NULL);
      CREATE TABLE "pagamentos_conta_pagar" (
        "id" TEXT PRIMARY KEY, "conta_pagar_id" TEXT NOT NULL REFERENCES "contas_pagar"("id") ON DELETE CASCADE,
        "valor" DECIMAL(12,2) NOT NULL, "data_pagamento" TIMESTAMP(3) NOT NULL, "forma_pagamento" TEXT, "banco" TEXT,
        "comprovante" TEXT, "observacao" TEXT, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO "usuarios" VALUES ('u1', 'Ana'), ('u2', 'Beto');
      INSERT INTO "contas_pagar" VALUES ('c1', 1000, 1000, 0, 'PAGO_TOTAL'), ('c2', 500, 200, 300, 'PAGO_PARCIAL');
      INSERT INTO "pagamentos_conta_pagar" ("id", "conta_pagar_id", "valor", "data_pagamento", "forma_pagamento", "observacao") VALUES
        ('p1', 'c1', 400, '2026-10-01', 'PIX', NULL), ('p2', 'c1', 600, '2026-10-15', 'BOLETO', 'Baixa em lote'), ('p3', 'c2', 200, '2026-11-01', NULL, NULL);
    `);
    original = sql(ANTES) + "\n" + sql(`SELECT * FROM "contas_pagar" ORDER BY "id"`);
    rodar();
    rodar(); // idempotente
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE;`]); });

  it("cria as quatro colunas opcionais e a chave estrangeira uma vez só", () => {
    const cols = sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA_SQL}' AND table_name = 'pagamentos_conta_pagar' AND column_name IN ('juros_multa', 'estornado_em', 'motivo_estorno', 'estornado_por_id')`);
    expect(cols).toBe("estornado_em:timestamp without time zone:YES,estornado_por_id:text:YES,juros_multa:numeric:YES,motivo_estorno:text:YES");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname = 'pagamentos_conta_pagar_estornado_por_id_fkey' AND connamespace = '${SCHEMA_SQL}'::regnamespace`)).toBe("1");
  });

  it("nada que já existia muda: pagamentos e contas iguais, colunas novas nulas", () => {
    expect(sql(ANTES) + "\n" + sql(`SELECT * FROM "contas_pagar" ORDER BY "id"`)).toBe(original);
    expect(sql(`SELECT count(*) FROM "pagamentos_conta_pagar" WHERE "juros_multa" IS NULL AND "estornado_em" IS NULL AND "motivo_estorno" IS NULL AND "estornado_por_id" IS NULL`)).toBe("3");
  });

  it("a chave só aceita usuário existente e vira nula se o usuário for apagado", () => {
    expect(falha(`UPDATE "pagamentos_conta_pagar" SET "estornado_por_id" = 'nao-existe' WHERE "id" = 'p1'`)).toMatch(/violates foreign key constraint/);
    sql(`UPDATE "pagamentos_conta_pagar" SET "estornado_por_id" = 'u2', "estornado_em" = now(), "motivo_estorno" = 'Teste' WHERE "id" = 'p3'`);
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u2'`);
    expect(sql(`SELECT COALESCE("estornado_por_id", 'NULL') || '|' || "motivo_estorno" FROM "pagamentos_conta_pagar" WHERE "id" = 'p3'`)).toBe("NULL|Teste");
  });
});
