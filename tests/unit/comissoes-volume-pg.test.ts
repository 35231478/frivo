/**
 * A conta das comissões com muita OS e muita venda, no PostgreSQL REAL: o número de consultas não cresce com o volume, o
 * valor é o da conta feita à mão, e a OS já paga num fechamento só volta à conta quando algo dela muda (o estorno).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/comissoes-volume-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_comissoes_volume_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 120_000 });

const agora = new Date("2026-06-15T15:00:00Z");
const E = "ev";
const r2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

describe.skipIf(!URL_PG)("comissões com volume (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/comissoes/servidor");
  let exe: typeof import("@/lib/comissoes/executor-server");
  /** O que olha as consultas da transação (trocado por cada teste) */
  let olhar: (tx: any) => any = (tx) => tx;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const original = prisma.$transaction.bind(prisma);
    prisma.$transaction = (f: any, o: any) => (typeof f === "function" ? original((tx: any) => f(olhar(tx)), o) : original(f, o));
    srv = await import("@/lib/comissoes/servidor");
    exe = await import("@/lib/comissoes/executor-server");
    await prisma.empresa.create({ data: { id: E, nome: "Clima Fictícia", cnpj: "11222333000181", email: "ev@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: E, comissaoQuando: "RECEBIMENTO", comissaoExecutorQuando: "RECEBIMENTO" } });
    await prisma.usuario.createMany({ data: ["ven", "tec"].map((id) => ({ id, empresaId: E, nome: id === "ven" ? "Vera Vendedora" : "Téo Técnico", email: `${id}@ficticio.test`, senha: "x" })) });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: E, nome: "Téo Técnico", cpf: "11", telefone: "1", email: "tec@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: E, nome: "Hospital Fictício", cpfCnpj: "45723174000110" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: E, clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te", empresaId: E, nome: "Split" } });
    await prisma.checklistTipoItem.create({ data: { id: "ci", empresaId: E, tipoEquipamentoId: "te", texto: "Filtro", tipoResposta: "OK_ATENCAO_NA", ordem: 1, criadoEm: new Date("2026-01-01") } });
    await prisma.tipoOs.create({ data: { id: "to", empresaId: E, nome: "Preventiva" } });
    await prisma.comissaoRegra.create({ data: { id: "rx", empresaId: E, quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" } });
  }, 300_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /** A fatura de uma OS ou de uma venda, com metade recebida */
  async function faturar(chave: string, valor: number, item: object, quando: Date) {
    await prisma.medicao.create({ data: { id: `m-${chave}`, empresaId: E, clienteId: "c1", numero: `F-${chave}`, tokenPublico: `t-${chave}`, status: "BOLETO_GERADO", valorLiquido: valor, criadoEm: quando,
      itens: { create: [{ descricao: "Serviço", valorUnitario: valor, valorTotal: valor, ...item }] } } });
    await prisma.contaReceber.create({ data: { id: `cr-${chave}`, empresaId: E, clienteId: "c1", numero: `CR-${chave}`, descricao: "Fatura", valor, status: "A_RECEBER", medicaoId: `m-${chave}`, dataVencimento: quando } });
    await prisma.contaReceberRecebimento.create({ data: { id: `rc-${chave}`, empresaId: E, contaReceberId: `cr-${chave}`, valor: valor / 2, data: new Date("2026-06-10T00:00:00Z") } });
  }
  /** OS concluída de R$ 100 × i, um equipamento feito */
  async function novaOs(i: number) {
    const id = `os${i}`, valor = 100 * i, dia = new Date("2026-06-05T12:00:00Z");
    await prisma.equipamento.create({ data: { id: `q${i}`, empresaId: E, unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: `Split ${i}`, patrimonio: `P-${i}`, tipoEquipamentoId: "te" } });
    await prisma.ordemServico.create({ data: { id, empresaId: E, numero: `OS-${i}`, clienteId: "c1", criadoPorId: "ven", descricao: "Preventiva", status: "CONCLUIDA", dataConclusao: dia, criadoEm: dia,
      itensOrcamento: { create: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: valor, valorTotal: valor, tipo: "SERVICO" }] } } });
    await prisma.atividadeOs.create({ data: { id: `a${i}`, empresaId: E, ordemServicoId: id, titulo: "Limpeza", tipoOsId: "to", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: dia, equipamentos: { create: [{ equipamentoId: `q${i}`, feito: true, feitoEm: dia }] } } });
    await prisma.checklistResposta.create({ data: { empresaId: E, atividadeId: `a${i}`, equipamentoId: `q${i}`, itemId: "ci", textoItem: "Filtro", status: "OK" } });
    await faturar(id, valor, { ordemServicoId: id }, dia);
  }
  /** Venda de R$ 200 × i com 5% para a vendedora, congelada na aprovação */
  async function novaVenda(i: number) {
    const id = `orc${i}`, valor = 200 * i;
    await prisma.orcamento.create({ data: { id, empresaId: E, codigo: `ORC-${i}`, nome: `Venda ${i}`, clienteId: "c1", criadoPorId: "ven", vendedorId: "ven", status: "APROVADO", tipo: "COMUM", tokenPublico: `to-${i}`, totalServicos: valor, totalGeral: valor } });
    await prisma.comissao.create({ data: { empresaId: E, orcamentoId: id, usuarioId: "ven", beneficiarioNome: "Vera Vendedora", itemTipo: "SERVICO", itemId: `s${i}`, descricao: "Limpeza", quantidade: 1, regraDescricao: "5% da venda", base: "PERC_VENDA", baseValor: valor, taxa: 5, valor: valor * 0.05, quando: "RECEBIMENTO" } });
    await faturar(id, valor, { orcamentoId: id }, new Date("2026-06-05T12:00:00Z"));
  }
  /** Quantas consultas a função fez (o que ela pede ao Prisma, dentro e fora da transação) */
  async function consultas(fn: () => Promise<unknown>): Promise<number> {
    let n = 0;
    const contar = (alvo: any): any => new Proxy(alvo, { get: (t, m) => {
      const v = t[m];
      if (typeof m === "string" && !m.startsWith("_") && !m.startsWith("$") && v && typeof v === "object") return new Proxy(v, { get: (mm, op) => (typeof mm[op] === "function" ? (...a: unknown[]) => { n++; return mm[op](...a); } : mm[op]) });
      return typeof v === "function" ? v.bind(t) : v;
    } });
    olhar = contar;
    try { await fn(); } finally { olhar = (tx) => tx; }
    return n;
  }
  const liberado = async (onde: object) => r2((await prisma.comissaoLancamento.aggregate({ where: { comissao: onde }, _sum: { valor: true } }))._sum.valor);

  it("30 OS e 30 vendas custam as mesmas consultas de 3, com o valor da conta feita à mão", async () => {
    for (const i of [1, 2, 3]) { await novaOs(i); await novaVenda(i); }
    await srv.sincronizarComissoes(E, {}, agora);
    // Técnico: 10% de (100+200+300) = 60, metade recebida = 30. Vendedora: 5% de (200+400+600) = 60, metade = 30
    expect(await liberado({ ordemServicoId: { not: null } })).toBe(30);
    expect(await liberado({ orcamentoId: { not: null } })).toBe(30);
    const comTres = await consultas(() => srv.sincronizarComissoes(E, {}, agora));

    for (let i = 4; i <= 30; i++) { await novaOs(i); await novaVenda(i); }
    await srv.sincronizarComissoes(E, {}, agora);
    // 1 a 30 soma 465: 10% de 46.500 ÷ 2 = 2.325 e 5% de 93.000 ÷ 2 = 2.325
    expect(await liberado({ ordemServicoId: { not: null } })).toBe(2325);
    expect(await liberado({ orcamentoId: { not: null } })).toBe(2325);
    expect(await consultas(() => srv.sincronizarComissoes(E, {}, agora))).toBe(comTres);
    expect((await srv.relatorioDeComissoes(E, "2026-06")).total).toBe(4650);
  });

  it("a OS paga em fechamento sai da conta; o recebimento estornado depois a traz de volta com o estorno", async () => {
    // Todas recebidas por inteiro: 4.650 liberados para o técnico, pagos no fechamento de junho
    for (let i = 1; i <= 30; i++) await prisma.contaReceberRecebimento.create({ data: { id: `rd-${i}`, empresaId: E, contaReceberId: `cr-os${i}`, valor: 50 * i, data: new Date("2026-06-12T00:00:00Z") } });
    await exe.sincronizarExecutor(E, {}, agora);
    expect(await liberado({ ordemServicoId: { not: null } })).toBe(4650);
    // O fechamento é depois de tudo o que já foi gravado (os carimbos são do relógio do banco)
    const fechado = new Date(Date.now() + 1000);
    await prisma.desempenhoFechamento.create({ data: { id: "f1", empresaId: E, competencia: "2026-06", painel: {}, premios: [], fechadoPorNome: "Gestora", fechadoEm: fechado } });
    await prisma.comissaoLancamento.updateMany({ where: { comissao: { ordemServicoId: { not: null } } }, data: { fechamentoId: "f1" } });
    const lidas: string[][] = [];
    olhar = (tx) => new Proxy(tx, { get: (t, m) => (m === "ordemServico"
      ? new Proxy(t[m], { get: (mm, op) => (op === "findMany" ? (a: any) => { if (a?.where?.id?.in && a.select?.itensOrcamento) lidas.push(a.where.id.in); return mm.findMany(a); } : mm[op]) })
      : typeof t[m] === "function" ? t[m].bind(t) : t[m]) });
    try {
      const depois = new Date("2026-09-01T12:00:00Z");
      expect(await exe.sincronizarExecutor(E, {}, depois)).toMatchObject({ criadas: 0, removidas: 0, lancamentos: 0 });
      expect(lidas.flat()).toEqual([]);
      // O segundo recebimento da OS de R$ 3.000 estornado: a conta muda, a OS volta e perde a metade (150)
      await prisma.contaReceberRecebimento.delete({ where: { id: "rd-30" } });
      await prisma.contaReceber.update({ where: { id: "cr-os30" }, data: { atualizadoEm: new Date(fechado.getTime() + 60_000) } });
      expect((await exe.sincronizarExecutor(E, {}, depois)).lancamentos).toBe(1);
      expect([...new Set(lidas.flat())]).toEqual(["os30"]);
    } finally { olhar = (tx) => tx; }
    expect(await liberado({ ordemServicoId: "os30" })).toBe(150);
    expect(await liberado({ ordemServicoId: { not: null } })).toBe(4500);
  });
});
