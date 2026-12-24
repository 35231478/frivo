/**
 * D-36 (decisão de 23/12, a "D-33" do pedido): em que mês da DRE por competência entra a conta que o sistema cria sozinho.
 *   comissão = mês do fechamento · medição de obra = mês da aprovação · documento de veículo = mês do início da validade.
 * Só contas novas; a que já existe fica como está. PostgreSQL real, dados fictícios, valores contados à mão.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/competencia-automatica-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { competenciaDaDespesa, despesaDoDocumento, extrasDoDocumento, mudancasDaConta } from "@/lib/veiculos/despesas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_comp_auto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SQL = path.join(RAIZ, "prisma/sql/2027-07-13_veiculo_documento_inicio_validade.sql");
vi.setConfig({ testTimeout: 60_000 });

const veiculo = { placa: "ABC1D23", modelo: "Strada" };
const seguro = (dataInicioValidade: string | null, dataVencimento = "2027-11-10") =>
  despesaDoDocumento({ tipo: "SEGURO", nome: "Apólice", valor: 2400, dataVencimento, dataInicioValidade }, veiculo)!;
const dia = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

describe("o início da validade do documento (puro)", () => {
  it("é a competência da conta nova; vazio ou inválido, vale o vencimento", () => {
    expect(dia(competenciaDaDespesa(undefined, seguro("2026-11-10")))).toBe("2026-11-10");
    expect(competenciaDaDespesa(undefined, seguro(null))).toBeNull();
    expect(competenciaDaDespesa(undefined, seguro("abc"))).toBeNull();
  });
  it("renovado só no vencimento: o início antigo não vale para a conta nova", () => {
    expect(competenciaDaDespesa(seguro("2026-11-10"), seguro("2026-11-10", "2028-11-10"))).toBeNull();
    expect(dia(competenciaDaDespesa(seguro("2026-11-10"), seguro("2027-11-10", "2028-11-10")))).toBe("2027-11-10");
  });
  it("a conta que já existe só muda quando a pessoa muda o campo", () => {
    const conta = { valorTotal: 2400, dataVencimento: new Date("2027-11-10"), descricao: seguro(null).descricao };
    expect(mudancasDaConta(conta, seguro(null), seguro(null))).toEqual({});
    expect(mudancasDaConta(conta, seguro(null), seguro("2026-11-10"))).toEqual({ competencia: new Date("2026-11-10") });
    expect(mudancasDaConta(conta, seguro("2026-11-10"), seguro(null))).toEqual({ competencia: null });
  });
  it("grava só nos documentos que geram despesa", () => {
    expect(dia(extrasDoDocumento("IPVA", { dataInicioValidade: "2027-01-01" }, new Set()).dataInicioValidade)).toBe("2027-01-01");
    expect(extrasDoDocumento("CNH_MOTORISTA", { dataInicioValidade: "2027-01-01" }, new Set()).dataInicioValidade).toBeNull();
  });
});

describe.skipIf(!URL_PG)("a conta automática no mês certo da DRE (PostgreSQL real)", () => {
  let prisma: any;
  const quem = { usuarioId: "u1", usuarioNome: "Ana" };
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8" }).trim();
  /** Entradas e saídas do mês na DRE por competência */
  async function dre(mes: string) {
    const { movimentosCompetencia } = await import("@/lib/financeiro/dre-centros-server");
    const fim = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0)).toISOString().slice(0, 10);
    const { movimentos } = await movimentosCompetencia("e1", { de: `${mes}-01`, ate: fim }, new Date("2026-12-20T15:00:00Z"));
    const soma = (t: string) => Math.round(movimentos.filter((m) => m.tipo === t).reduce((s, m) => s + m.valor * 100, 0)) / 100;
    return { receita: soma("ENTRADA"), despesa: soma("SAIDA") };
  }
  const limpar = async () => { await prisma.veiculoDocumento.deleteMany({}); await prisma.contaPagar.deleteMany({}); await prisma.contaReceber.deleteMany({}); await prisma.financeiroFechamento.deleteMany({}); };
  const fecharContabil = (competencia: string) => prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia, acao: "FECHAR", usuarioNome: "Ana" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" }, { id: "u2", empresaId: "e1", nome: "Carlos", email: "carlos@ficticio.test", senha: "x" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", comissaoEquipeDesde: null } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", email: "carlos@ficticio.test" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada" } });
  }, 120_000);
  afterAll(async () => { await prisma?.$disconnect(); psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`]); });

  describe("comissão", () => {
    const autor = { empresaId: "e1", usuarioId: "u1", nome: "Ana" };
    const em = new Date("2026-12-03T15:00:00Z");
    beforeAll(async () => {
      await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" } });
      const quando = new Date("2026-11-10T15:00:00Z");
      await prisma.ordemServico.create({ data: {
        id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Limpeza", status: "CONCLUIDA", criadoEm: quando, dataConclusao: quando,
        itensOrcamento: { create: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 1500, valorTotal: 1500, tipo: "SERVICO" }] },
        atividades: { create: [{ empresaId: "e1", titulo: "Limpeza", status: "CONCLUIDA", tecnicoId: "t1", iniciadaEm: quando, concluidaEm: quando }] },
      } });
      const { sincronizarExecutor } = await import("@/lib/comissoes/executor-server");
      await sincronizarExecutor("e1", {}, quando);
    });

    it("a de novembro que vence em dezembro (10% de R$ 1.500 = R$ 150) entra em novembro; o mês contábil fechado recusa", async () => {
      const { fecharMes } = await import("@/lib/desempenho/fechamento-server");
      const fechado = await fecharContabil("2026-11");
      await expect(fecharMes(autor as any, { competencia: "2026-11", ciente: true }, em)).rejects.toThrow(/novembro/i);
      expect(await prisma.contaPagar.count()).toBe(0);
      await prisma.financeiroFechamento.delete({ where: { id: fechado.id } });

      // Dezembro fechado não impede: a despesa é de novembro
      const dez = await fecharContabil("2026-12");
      await fecharMes(autor as any, { competencia: "2026-11", ciente: true }, em);
      await prisma.financeiroFechamento.delete({ where: { id: dez.id } });
      const [conta] = await prisma.contaPagar.findMany();
      expect([Number(conta.valorTotal), dia(conta.dataCompetencia), dia(conta.dataVencimento)!.slice(0, 7)]).toEqual([150, "2026-11-30", "2026-12"]);
      expect(await dre("2026-11")).toEqual({ receita: 0, despesa: 150 });
      expect(await dre("2026-12")).toEqual({ receita: 0, despesa: 0 });
      await prisma.desempenhoFechamento.deleteMany({});
      await limpar();
    });
  });

  describe("medição de obra", () => {
    const medicao = (id: string, numero: number, aprovadaEm: string) => prisma.projetoMedicao.create({ data: {
      id, empresaId: "e1", projetoId: "p1", numero, periodoInicio: new Date("2026-11-01"), periodoFim: new Date("2026-11-30"), base: "QUANTIDADE", tokenPublico: `tk-${id}`,
      situacao: "APROVADA", aprovadaEm: new Date(aprovadaEm), valorLiquido: 8000,
    } });
    it("aprovada às 22h30 de 30/11 (horário de Brasília), com 30 dias para pagar: receita de novembro", async () => {
      await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OB-1", titulo: "Sede", clienteId: "c1", medicaoDiasVencimento: 30 } });
      await medicao("m1", 1, "2026-12-01T01:30:00Z");
      const { faturarMedicao } = await import("@/lib/projetos/medicao-financeiro-server");
      const fechado = await fecharContabil("2026-11");
      await expect(prisma.$transaction((tx: any) => faturarMedicao(tx, "e1", "m1", quem))).rejects.toThrow(/novembro/i);
      await prisma.financeiroFechamento.delete({ where: { id: fechado.id } });
      await prisma.$transaction((tx: any) => faturarMedicao(tx, "e1", "m1", quem));
      const contas = await prisma.contaReceber.findMany();
      expect(contas.map((c: any) => [dia(c.dataCompetencia), dia(c.dataVencimento)])).toEqual(contas.map(() => ["2026-11-30", "2026-12-30"]));
      expect(await dre("2026-11")).toEqual({ receita: 8000, despesa: 0 });
      expect(await dre("2026-12")).toEqual({ receita: 0, despesa: 0 });
      await limpar();
    });
  });

  describe("documento de veículo", () => {
    const salvar = async (d: { inicio?: string | null; vence: string; conta?: string | null }) => {
      const { contasDosDocumentos, sincronizarDespesasDoVeiculo } = await import("@/lib/veiculos/despesas-server");
      const antes = await contasDosDocumentos("v1");
      await prisma.veiculoDocumento.deleteMany({});
      const doc = await prisma.veiculoDocumento.create({ data: { veiculoId: "v1", tipo: "SEGURO", nome: "Apólice", valor: 2400, dataVencimento: new Date(d.vence), dataInicioValidade: d.inicio ? new Date(d.inicio) : null, contaPagarId: d.conta ?? null } });
      const r = await sincronizarDespesasDoVeiculo("v1", "e1", antes);
      const { contaPagarId } = await prisma.veiculoDocumento.findUniqueOrThrow({ where: { id: doc.id } });
      return { ...r, conta: contaPagarId ? await prisma.contaPagar.findUnique({ where: { id: contaPagarId } }) : null };
    };

    it("vale de 10/11/2026 a 10/11/2027: a despesa é de novembro de 2026", async () => {
      const { conta } = await salvar({ inicio: "2026-11-10", vence: "2027-11-10" });
      expect([dia(conta.dataCompetencia), dia(conta.dataVencimento)]).toEqual(["2026-11-10", "2027-11-10"]);
      expect(await dre("2026-11")).toEqual({ receita: 0, despesa: 2400 });
      expect(await dre("2027-11")).toEqual({ receita: 0, despesa: 0 });
      await limpar();
    });

    it("sem o início, vale o vencimento; salvar de novo não muda; informar o início muda a conta em aberto", async () => {
      const a = await salvar({ vence: "2027-11-10" });
      expect(a.conta.dataCompetencia).toBeNull();
      expect(await dre("2027-11")).toEqual({ receita: 0, despesa: 2400 });
      const b = await salvar({ vence: "2027-11-10", conta: a.conta.id });
      expect([b.criadas, b.atualizadas, b.conta.dataCompetencia]).toEqual([0, 0, null]);
      const c = await salvar({ inicio: "2026-11-10", vence: "2027-11-10", conta: a.conta.id });
      expect([c.criadas, c.atualizadas, dia(c.conta.dataCompetencia)]).toEqual([0, 1, "2026-11-10"]);
      await limpar();
    });

    it("com o mês do início fechado, a conta não nasce e o aviso diz o mês", async () => {
      await fecharContabil("2026-11");
      const r = await salvar({ inicio: "2026-11-10", vence: "2027-11-10" });
      expect(r.conta).toBeNull();
      expect(r.aviso).toMatch(/novembro/i);
      await limpar();
    });
  });

  it("o SQL de produção acrescenta só a coluna, e roda mais de uma vez", () => {
    const colunas = () => psql(["-c", `SELECT column_name || ' ' || data_type || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'veiculo_documentos' ORDER BY 1`]);
    const doPrisma = colunas();
    psql(["-c", 'ALTER TABLE "veiculo_documentos" DROP COLUMN "data_inicio_validade"']);
    expect(colunas()).not.toBe(doPrisma);
    psql(["-f", SQL]);
    psql(["-f", SQL]);
    expect(colunas()).toBe(doPrisma);
  });
});
