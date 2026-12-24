/**
 * Conferência da mudança na rota e no servidor de verdade: os totais batem com o cadastro, o informado fica por empresa,
 * dinheiro só para quem vê o financeiro, e nada de cadastro ou lançamento muda. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/conferencia-mudanca-pg --maxWorkers=1
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_conferencia_mudanca");
const SQL = path.resolve(__dirname, "../../prisma/sql/2027-07-15_conferencia_mudanca.sql");

describe.skipIf(!URL_PG)("conferência da mudança (PostgreSQL real)", () => {
  const empresaId = daEmpresa("a", "Empresa");
  const tudo = { dinheiro: true, custo: true, temModulo: () => true };
  const agora = new Date("2027-02-15T15:00:00Z");
  const informar = (item: string, valor: unknown) => pedir("implantacao/conferencia", "PUT", { corpo: { item, valor } });
  const conferir = async (ve = tudo) => (await import("@/lib/conferencia-mudanca/servidor")).carregarConferencia(empresaId, ve, agora);
  const linha = async (item: string) => (await conferir()).linhas.find((l) => l.item === item)!;

  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.contaReceber.updateMany({ where: { empresaId }, data: { status: "CANCELADO" } });
    await p.contaPagar.updateMany({ where: { empresaId }, data: { status: "CANCELADO" } });
    const clienteId = daEmpresa("a", "Cliente");
    const nova = (id: string, valor: number, dataVencimento: string | null, extra = {}) => p.contaReceber.create({
      data: { id, empresaId, clienteId, numero: id, descricao: `Fictícia ${id}`, valor, dataVencimento: dataVencimento && new Date(`${dataVencimento}T00:00:00Z`), status: "A_RECEBER", ...extra },
    });
    await nova("cr1", 100, "2027-01-10");
    await nova("cr2", 250.5, "2027-02-20");
    await nova("cr3", 250.5, "2027-02-20");
    await nova("cr4", 300, "2027-03-05", { valorRecebido: 120 });
    await nova("cr5", 999, "2027-03-05", { status: "PREVISTO" });
    await nova("cr6", 40, null);
  }, 180_000);
  afterAll(() => banco.descer());

  it("soma o que falta receber, separa o vencido e o previsto, e abre por mês", async () => {
    const a = await linha("receberAberto");
    expect(a).toMatchObject({ frivo: 821, quantidade: 5, situacao: "informar", anterior: null });
    expect(a.meses.map((m) => [m.mes, m.quantidade, m.frivo])).toEqual([["2027-01", 1, 100], ["2027-02", 2, 501], ["2027-03", 1, 180], ["sem", 1, 40]]);
    expect(a.fora).toMatchObject([{ quantidade: 1, valor: 999 }]);
    expect(await linha("receberVencido")).toMatchObject({ frivo: 100, quantidade: 1 });
  });

  it("informado: grava por empresa, mostra a diferença, quem informou e onde está a sobra; vazio apaga", async () => {
    entrar(sessao, "a", "administrador");
    expect((await informar("receberAberto", 570.5)).status).toBe(200);
    expect((await informar("receberAberto:2027-02", 250.5)).status).toBe(200);
    expect((await informar("receberAberto:2027-06", 77)).status).toBe(200);
    const a = await linha("receberAberto");
    expect(a).toMatchObject({ anterior: 570.5, diferenca: 250.5, situacao: "sobra", informadoPor: expect.any(String) });
    expect(a.repetidas.map((c) => c.id)).toEqual(["cr3"]);
    expect(a.mesmoValor.map((c) => c.id)).toEqual(["cr2", "cr3"]);
    expect(a.meses.find((m) => m.mes === "2027-02")).toMatchObject({ diferenca: 250.5, situacao: "sobra" });
    // O mês que só o sistema anterior tem: é o que não foi importado
    expect(a.meses.find((m) => m.mes === "2027-06")).toMatchObject({ quantidade: 0, frivo: 0, diferenca: -77, situacao: "falta" });
    entrar(sessao, "b", "administrador");
    expect((await informar("receberAberto", 1)).status).toBe(200);
    expect(await linha("receberAberto")).toMatchObject({ anterior: 570.5 });
    entrar(sessao, "a", "administrador");
    expect((await informar("receberAberto", null)).status).toBe(200);
    expect(await linha("receberAberto")).toMatchObject({ anterior: null, situacao: "informar" });
    expect(await banco.prisma.conferenciaMudanca.count({ where: { empresaId: daEmpresa("b", "Empresa") } })).toBeGreaterThan(0);
  });

  it("locais: o Principal que nasce com o cliente fica fora da conta; com o nome do outro sistema, entra", async () => {
    const p = banco.prisma, clienteId = daEmpresa("a", "Cliente");
    const antes = await linha("locais");
    const auto = await p.unidade.create({ data: { empresaId, clienteId, nome: "Principal", principal: true }, select: { id: true } });
    const filial = await p.unidade.create({ data: { empresaId, clienteId, nome: "Filial Norte" }, select: { id: true } });
    const depois = await linha("locais");
    const foraDe = (l: typeof antes) => l.fora.find((f) => f.rotulo.startsWith("Principal"))?.quantidade ?? 0;
    expect([depois.frivo! - antes.frivo!, foraDe(depois) - foraDe(antes)]).toEqual([1, 1]);
    // A planilha de locais preencheu o Principal com o nome do outro sistema: é um local de lá e passa a contar
    await p.unidade.update({ where: { id: auto.id }, data: { nome: "Matriz" } });
    expect((await linha("locais")).frivo).toBe(depois.frivo! + 1);
    await p.unidade.deleteMany({ where: { id: { in: [auto.id, filial.id] } } });
  });

  it("cadastro: conta os ativos e diz quantos ficaram de fora", async () => {
    const p = banco.prisma;
    const ativos = await p.cliente.count({ where: { empresaId, ativo: true } });
    await p.cliente.create({ data: { empresaId, nome: "Inativo Fictício", ativo: false } });
    entrar(sessao, "a", "administrador");
    await informar("clientes", ativos + 3);
    expect(await linha("clientes")).toMatchObject({ frivo: ativos, diferenca: -3, situacao: "falta", fora: expect.arrayContaining([expect.objectContaining({ rotulo: "Inativos" })]) });
  });

  it("recusa item desconhecido, número inválido, conta de outra empresa e quem não tem permissão", async () => {
    entrar(sessao, "a", "administrador");
    expect((await informar("outro", 1)).status).toBe(400);
    expect((await informar("clientes", 1.5)).status).toBe(400);
    expect((await informar("clientes", "3")).status).toBe(400);
    expect((await informar("clientes", undefined)).status).toBe(400);
    expect((await informar(`saldo:${daEmpresa("b", "ContaBancaria")}`, 1)).status).toBe(404);
    expect((await informar(`saldo:${daEmpresa("a", "ContaBancaria")}`, -12.3)).status).toBe(200);
    entrar(sessao, "a", "soVe");
    expect((await informar("clientes", 1)).status).toBe(403);
    entrar(sessao, "a", "soVe", { configuracoes: { gerenciar: true }, financeiro: { visualizar: false } });
    expect((await informar("clientes", 1)).status).toBe(200);
    expect((await informar("receberAberto", 1)).status).toBe(403);
  });

  it("sem ver o financeiro, nenhum valor em dinheiro sai do servidor; módulo desligado some", async () => {
    const sem = (await conferir({ ...tudo, dinheiro: false })).linhas;
    expect(sem.length).toBeGreaterThan(0);
    expect(sem.every((l) => l.tipo === "quantidade")).toBe(true);
    const nenhum = (await conferir({ ...tudo, temModulo: () => false })).linhas.map((l) => l.item);
    expect(nenhum).toEqual(["clientes", "locais", "fornecedores", "produtos", "servicos", "colaboradores"]);
  });

  it("sem a tabela, os totais do Frivo aparecem; o SQL (3 vezes) cria a tabela igual à do Prisma e só acrescenta", async () => {
    const [{ schema }] = await banco.prisma.$queryRaw`SELECT current_schema() AS schema`;
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!.split("?")[0], "-v", "ON_ERROR_STOP=1", "-qAt", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${schema}` }, stdio: "pipe" }).toString();
    const retrato = () => psql("-c", `SELECT column_name || data_type || is_nullable || coalesce(column_default, '-') || coalesce(numeric_precision::text, '') || coalesce(numeric_scale::text, '') FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'conferencia_mudanca' ORDER BY 1`)
      + psql("-c", `SELECT indexdef FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = 'conferencia_mudanca' ORDER BY 1`)
      + psql("-c", `SELECT conname || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'conferencia_mudanca'::regclass ORDER BY 1`);
    const antes = retrato();
    psql("-c", `DROP TABLE "conferencia_mudanca"`);
    const calado = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = await conferir();
    calado.mockRestore();
    expect(c.guarda).toBe(false);
    expect(c.linhas.find((l) => l.item === "receberAberto")).toMatchObject({ frivo: 821 });
    const comandos = readFileSync(SQL, "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(comandos.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "")).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i);
    for (let i = 0; i < 3; i++) psql("-f", SQL);
    expect(retrato()).toBe(antes);
  });
});
