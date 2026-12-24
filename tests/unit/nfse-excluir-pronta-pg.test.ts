/**
 * "Excluir nota" da linha pronta para envio (CSV do Conta Azul, linha 425), com o Prisma num PostgreSQL REAL:
 *  - a linha sai da lista, dos cards, do sino e do filtro "sem nota"; a fatura e a conta a receber continuam;
 *  - a conta que esperava a nota (Previsto) fica liberada; a recebida e a cancelada não mudam;
 *  - outra empresa = 404; sem Fiscal ou sem Faturas = 403; com nota na prefeitura ou fora da vez = 409;
 *  - salvar o rascunho pela fatura traz a nota de volta; a rotina dos contratos não emite a excluída sozinha.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/nfse-excluir-pronta-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_pronta_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TUDO = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } };
};
const AGORA = new Date("2026-10-20T15:00:00Z");
const d = (s: string) => new Date(s);

describe.skipIf(!URL_PG)("Excluir a nota pronta para envio (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/fiscal/notas/pronta/route");
  let central: typeof import("@/lib/nfse/central-server");
  let rascunho: typeof import("@/lib/nfse/rascunho-server");
  let sino: typeof import("@/lib/financeiro/receitas-sem-nfse-server");
  let rotina: typeof import("@/lib/faturamento/rotina-contratos-server");
  const excluir = (id: string) => rota.DELETE(new NextRequest(`http://x/api/fiscal/notas/pronta?medicaoId=${id}`, { method: "DELETE" }));
  const abertas = async () => (await central.carregarCentral("e1", {}, AGORA));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/fiscal/notas/pronta/route");
    central = await import("@/lib/nfse/central-server");
    rascunho = await import("@/lib/nfse/rascunho-server");
    sino = await import("@/lib/financeiro/receitas-sem-nfse-server");
    rotina = await import("@/lib/faturamento/rotina-contratos-server");
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    for (const t of ["faturamentoContratoExecucao", "nfseRascunho", "notaFiscal", "contaReceber", "medicaoItem", "medicao", "contrato", "cliente", "usuario", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "60.701.190/0001-04" }, { id: "c2", empresaId: "e2", nome: "Outro", cpfCnpj: "11.222.333/0001-81" }] });
    const m = (id: string, o: object = {}) => ({ id, empresaId: "e1", clienteId: "c1", numero: `MED-${id}`, status: "PC_RECEBIDO", valorTotal: 300, valorLiquido: 300, tokenPublico: `t-${id}`, criadoEm: d("2026-10-13T12:00:00Z"), ...o });
    await prisma.medicao.createMany({ data: [m("m1"), m("m2"), m("mPc", { status: "AGUARDANDO_PC" }), m("mE2", { empresaId: "e2", clienteId: "c2" })] });
    const cr = (id: string, medicaoId: string, status: string, o: object = {}) => ({ id, empresaId: "e1", clienteId: "c1", medicaoId, numero: id, descricao: "Fatura", valor: 300, status, dataVencimento: d("2026-11-10T12:00:00Z"), ...o });
    await prisma.contaReceber.createMany({ data: [cr("cr1", "m1", "PREVISTO"), cr("cr2", "m2", "PREVISTO"), cr("cr2x", "m2", "CANCELADO")] });
    logar(TUDO);
  });

  it("a nota sai da lista, dos cards, do sino e do filtro; a fatura e a conta continuam, e a conta fica liberada", async () => {
    const antes = await abertas();
    expect([antes.resumo.aberto, antes.notas.map((n) => n.medicaoId).sort()]).toEqual([{ q: 2, v: 600 }, ["m1", "m2"]]);
    expect((await excluir("m1")).status).toBe(200);
    const depois = await abertas();
    expect([depois.resumo.aberto, depois.notas.map((n) => n.medicaoId)]).toEqual([{ q: 1, v: 300 }, ["m2"]]);
    expect(await sino.contarReceitasSemNfse("e1")).toEqual({ receitasSemNfse: 1, receitasSemNfseTotal: 300, receitaSemNfseMedicaoId: "m2" });
    expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).status).toBe("PC_RECEBIDO");
    const conta = await prisma.contaReceber.findUnique({ where: { id: "cr1" } });
    expect([conta.status, Number(conta.valor), conta.canceladaEm, conta.excluidaEm]).toEqual(["A_RECEBER", 300, null, null]);
    // A outra fatura não muda
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).status).toBe("PREVISTO");
    const marca = await prisma.nfseRascunho.findUnique({ where: { medicaoId: "m1" } });
    expect([!!marca.excluidaEm, marca.excluidaPorId]).toEqual([true, "u1"]);
  });

  it("a conta cancelada continua cancelada; excluir de novo a mesma nota = 409", async () => {
    expect((await excluir("m2")).status).toBe(200);
    expect((await prisma.contaReceber.findMany({ orderBy: { id: "asc" }, where: { medicaoId: "m2" } })).map((c: any) => c.status)).toEqual(["A_RECEBER", "CANCELADO"]);
    expect((await excluir("m2")).status).toBe(409);
  });

  it("outra empresa = 404; sem Fiscal ou sem Faturas = 403; fatura que espera o pedido ou com nota na prefeitura = 409", async () => {
    expect((await excluir("mE2")).status).toBe(404);
    expect((await excluir("mPc")).status).toBe(409);
    await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", medicaoId: "m1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "PROCESSANDO", grupo: "g", valorServicos: 300, discriminacao: "x", tomadorCpfCnpj: "1", tomadorNome: "x" } });
    expect((await excluir("m1")).status).toBe(409);
    logar(montarPermissoes({ financeiro: ["visualizar", "medicoes"] }));
    expect((await excluir("m2")).status).toBe(403);
    logar(montarPermissoes({ financeiro: ["visualizar", "fiscal"] }));
    expect((await excluir("m2")).status).toBe(403);
    expect(await prisma.nfseRascunho.count()).toBe(0);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).status).toBe("PREVISTO");
  });

  it("com rascunho: o texto guardado sai junto; salvar o rascunho pela fatura traz a nota de volta", async () => {
    const ator = { id: "u1", empresaId: "e1" };
    await rascunho.salvarRascunho(ator, "m1", { g: "Texto" }, ["a@x.com"]);
    expect((await excluir("m1")).status).toBe(200);
    expect(await rascunho.lerRascunho("e1", "m1")).toBeNull();
    // Descartar um rascunho que não existe mais não desfaz a exclusão
    await rascunho.descartarRascunho("e1", "m1");
    expect((await abertas()).resumo.aberto.q).toBe(1);
    await rascunho.salvarRascunho(ator, "m1", { g: "De novo" });
    expect((await abertas()).resumo.aberto.q).toBe(2);
  });

  it("a rotina do contrato não emite a nota excluída: vira pendência com o que fazer", async () => {
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d("2026-01-01T12:00:00Z"), emitirNfseAuto: true } });
    await prisma.medicao.update({ where: { id: "m1" }, data: { contratoId: "ct1" } });
    const ex = await prisma.faturamentoContratoExecucao.create({ data: { empresaId: "e1", contratoId: "ct1", refAno: 2026, refMes: 10, medicaoId: "m1", etapa: "NFSE" } });
    expect((await excluir("m1")).status).toBe(200);
    await rotina.processarExecucao(ex.id, AGORA);
    const depois = await prisma.faturamentoContratoExecucao.findUnique({ where: { id: ex.id } });
    expect([depois.situacao, depois.erro]).toEqual(["PENDENCIA", "A nota da medição MED-m1 foi excluída da lista. Emita a nota pela fatura ou o boleto pela conta a receber."]);
    expect(await prisma.notaFiscal.count()).toBe(0);
  });

  it("o SQL da mudança é o mesmo do schema, só acrescenta e pode rodar duas vezes", async () => {
    const sql = fs.readFileSync(path.join(RAIZ, "prisma/sql/2027-07-13_nfse_pronta_excluida.sql"), "utf8");
    expect(sql.replace(/--.*/g, "")).not.toMatch(/drop|delete|update|not null/i);
    await prisma.$executeRawUnsafe(`ALTER TABLE "nfse_rascunhos" DROP COLUMN "excluida_em", DROP COLUMN "excluida_por_id"`);
    for (let i = 0; i < 2; i++) for (const c of sql.replace(/--.*/g, "").split(";").map((x) => x.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(c);
    expect((await excluir("m1")).status).toBe(200);
  });
});
