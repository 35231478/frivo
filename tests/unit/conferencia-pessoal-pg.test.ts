/**
 * Conferência dos números, área de pessoal: comissões, folha (custo de pessoal), custo-hora na Margem e na obra e o
 * fechamento do mês em dinheiro. PostgreSQL real. Cada valor esperado foi calculado à mão antes (a conta está no
 * comentário) e comparado em todos os lugares que o mostram. Uma empresa fictícia por assunto.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conferencia-pessoal-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-22T15:00:00.000Z"));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pessoal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarEmail: vi.fn(async () => {}) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn(), notificarRespostaOrcamento: vi.fn(), notificarOsCancelada: vi.fn() }));
vi.setConfig({ testTimeout: 120_000 });

const EMPRESAS = ["eV", "eC", "eX", "eF", "eH", "eZ"];
const logar = (id: string, empresaId: string) => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
/** O dia civil como o sistema grava (meia-noite UTC) */
const civil = (d: string) => new Date(`${d}T00:00:00.000Z`);
/** Um instante no relógio de Brasília */
const br = (d: string, h: string) => new Date(`${d}T${h}:00.000-03:00`);
const cent = (v: number) => Math.round(v * 100) / 100;
/** 4 de janeiro de 2027, 12h em Brasília: o dia em que os meses são fechados */
const JANEIRO = br("2027-01-04", "12:00");

describe.skipIf(!URL_PG)("Conferência dos números de pessoal (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/comissoes/servidor");
  let fech: typeof import("@/lib/desempenho/fechamento-server");
  let n = 0;

  const usuario = (id: string, empresaId: string, nome: string) => prisma.usuario.create({ data: { id, empresaId, nome, email: `${id}@ficticio.test`, senha: "x", role: "ADMIN" } });
  const tecnico = (id: string, empresaId: string, nome: string, extra: Record<string, unknown> = {}) =>
    prisma.tecnico.create({ data: { id, empresaId, nome, cpf: `${++n}`.padStart(11, "0"), telefone: "62999990000", ...extra } });
  const regra = (empresaId: string, d: Record<string, unknown>) => prisma.comissaoRegra.create({ data: { empresaId, quemTipo: "TODOS", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", ...d } });

  /** A fatura (medição) com a conta a receber e as entradas dela */
  async function faturar(empresaId: string, p: { valor: number; emitida: Date; entradas: { valor: number; dia: string; estornada?: boolean }[]; item: Record<string, unknown>; extra?: Record<string, unknown> }) {
    const i = ++n;
    const m = await prisma.medicao.create({ data: {
      empresaId, clienteId: `cli-${empresaId}`, numero: `MED-${i}`, tipo: "ADICIONAL", status: "APROVADA", avulsa: true, valorTotal: p.valor, valorLiquido: p.valor,
      tokenPublico: `tok-med-${i}`, dataEnvio: p.emitida, ...p.extra,
      itens: { create: [{ descricao: "Serviço fictício", quantidade: 1, valorUnitario: p.valor, valorTotal: p.valor, ...p.item }] },
    } });
    await prisma.contaReceber.create({ data: {
      empresaId, clienteId: `cli-${empresaId}`, numero: `CR-${i}`, descricao: "Fatura fictícia", valor: p.valor, status: "A_RECEBER", medicaoId: m.id, criadoEm: p.emitida,
      recebimentos: { create: p.entradas.map((e) => ({ empresaId, valor: e.valor, data: civil(e.dia), ...(e.estornada ? { estornadoEm: br("2026-12-20", "10:00") } : {}) })) },
    } });
    return m.id as string;
  }

  /** A venda aprovada, com a comissão gerada */
  async function vender(empresaId: string, vendedorId: string, p: { valor: number; total?: number; iss?: number; desconto?: number; custo?: number }) {
    const i = ++n;
    const o = await prisma.orcamento.create({ data: {
      empresaId, codigo: `ORC-${i}`, nome: `Venda fictícia ${i}`, clienteId: `cli-${empresaId}`, criadoPorId: vendedorId, vendedorId, status: "APROVADO",
      tokenPublico: `tok-orc-${i}`, issAliquota: p.iss ?? 0, descontoServicos: p.desconto ?? 0, totalGeral: p.total ?? p.valor,
      servicos: { create: [{ descricao: "Serviço fictício", quantidade: 1, valorUnitario: p.valor, valorTotal: p.valor }] },
    }, include: { servicos: true } });
    if (p.custo) await prisma.orcamentoMaterial.create({ data: {
      orcamentoId: o.id, orcamentoServicoId: o.servicos[0].id, descricao: "Material fictício", comportamento: "INCLUSO_NO_SERVICO", quantidade: 1, valorVendaUnit: 0, custoUnit: p.custo,
    } });
    expect(await srv.gerarComissoesDoOrcamento(empresaId, o.id, br("2026-10-01", "09:00"))).toBe(1);
    return o.id as string;
  }

  const autor = (empresaId: string) => ({ empresaId, usuarioId: `adm-${empresaId}`, nome: "Gestora Fictícia" }) as any;
  const relatorio = async (empresaId: string, mes: string, vista: "EMISSAO" | "RECEBIMENTO") => {
    const r = await srv.relatorioDeComissoes(empresaId, mes, vista);
    return { ...Object.fromEntries(r.pessoas.map((p) => [p.nome, p.valor])), total: r.total };
  };
  /** A soma do liberado − estornado no mês (o que o fechamento paga), por pessoa */
  const lancado = async (empresaId: string, mes: string) => {
    const ls = await prisma.comissaoLancamento.findMany({ where: { empresaId }, include: { comissao: true } });
    const { competenciaDaData } = await import("@/lib/comissoes/regras");
    const r: Record<string, number> = {};
    for (const l of ls) if (competenciaDaData(l.data) === mes) r[l.comissao.beneficiarioNome] = cent((r[l.comissao.beneficiarioNome] ?? 0) + Number(l.valor));
    return r;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/comissoes/servidor");
    fech = await import("@/lib/desempenho/fechamento-server");
    await prisma.empresa.createMany({ data: EMPRESAS.map((e, i) => ({ id: e, nome: `Clima Fictícia ${e}`, cnpj: `112223330001${String(i).padStart(2, "0")}`, email: `${e}@ficticio.test` })) });
    // comissaoEquipeDesde vazio: a divisão em equipe vale para tudo
    await prisma.configuracao.createMany({ data: EMPRESAS.map((empresaId) => ({ empresaId, comissaoEquipeDesde: null })) });
    await prisma.cliente.createMany({ data: EMPRESAS.map((e, i) => ({ id: `cli-${e}`, empresaId: e, nome: `Hotel Fictício ${e}`, cpfCnpj: `457231740001${String(i).padStart(2, "0")}` })) });
    for (const e of EMPRESAS) await usuario(`adm-${e}`, e, `Gestora ${e}`);
  }, 300_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── comissões: as contas puras ───────── */

  it("meio centavo sobe: comissão, folha e o app usam o mesmo arredondamento", async () => {
    const { round2, valorDaComissao } = await import("@/lib/comissoes/regras");
    const { centavos } = await import("@/lib/folha/calculo");
    const { valorDoLancamento } = await import("@/lib/folha/lancamentos");
    const { comissoesDaTela } = await import("@/lib/tecnico/comissao");
    // 5% de 201,50 = 10,075 → 10,08
    expect(valorDaComissao({ base: "PERC_VENDA", valor: 5 }, { venda: 201.5, vendaLiquida: 201.5, custo: null, quantidade: 1 }, false).valor).toBe(10.08);
    // 1,5 h × 13,35 = 20,025 → 20,03
    expect(valorDoLancamento({ porHoras: true, horas: 1.5, valorHora: 13.35 })).toBe(20.03);
    // No app: 10,075 → 10,08
    expect(comissoesDaTela([{ equipamento: { id: "eq" }, feito: true, completo: true }], { porEquipamento: { eq: 201.5 * 0.05 }, confirmadas: {} }).get("eq")?.valor).toBe(10.08);
    // Todas as taxas de 0,5% a 20% sobre valores de 0,50 a 1.000,00: a conta exata em inteiros
    let erros = 0;
    for (let c = 50; c <= 100_000; c += 50) for (let t = 5; t <= 200; t += 5) {
      const certo = Math.floor((c * t + 500) / 1000) / 100; // c centavos × t décimos de % ÷ 1000, meio centavo para cima
      if (round2((c / 100) * (t / 10) / 100) !== certo || centavos((c / 100) * (t / 10) / 100) !== certo) erros++;
    }
    expect(erros).toBe(0);
    expect(round2(-10.075)).toBe(-10.08);
  });

  it("desconto e ISS do grupo repartidos entre as linhas sem sobrar nem faltar centavo", async () => {
    const { itensDaVenda } = await import("@/lib/comissoes/regras");
    const l = (id: string) => ({ id, descricao: id, quantidade: 1, valorTotal: 100, custo: null });
    // 3 × 100,00 − 100,00 = 200,00; ISS 5% = 10,00 → 210,00
    const itens = itensDaVenda({ servicos: [l("a"), l("b"), l("c")], produtos: [l("p"), l("q"), l("r")], descontoServicos: 100, descontoProdutos: 100, issAliquota: 5 });
    const serv = itens.filter((i) => i.tipo === "SERVICO"), prod = itens.filter((i) => i.tipo === "PRODUTO");
    expect(serv.map((i) => i.vendaLiquida)).toEqual([66.67, 66.67, 66.66]);
    expect(cent(serv.reduce((s, i) => s + i.vendaLiquida, 0))).toBe(200);
    expect(cent(serv.reduce((s, i) => s + i.venda, 0))).toBe(210);
    expect(cent(prod.reduce((s, i) => s + i.venda, 0))).toBe(200);
  });

  /* ───────── comissões do vendedor, do recebimento à conta a pagar ───────── */

  it("vendedor: lançamentos, relatório, extrato, prévia, fechamento, conta a pagar e CSV com o mesmo valor em cada mês", async () => {
    await usuario("vera", "eV", "Vera Vendas"); await usuario("lucas", "eV", "Lucas Lucro");
    await tecnico("tec-vera", "eV", "Vera Vendas", { email: "vera@ficticio.test" });
    await regra("eV", { quemTipo: "PESSOA", usuarioId: "vera", valor: 5 });
    await regra("eV", { quemTipo: "PESSOA", usuarioId: "lucas", valor: 10, base: "PERC_LUCRO" });
    // 1) 201,50 × 5% = 10,08, recebida em 30/11
    const o1 = await vender("eV", "vera", { valor: 201.5 });
    await faturar("eV", { valor: 201.5, emitida: br("2026-11-20", "10:00"), entradas: [{ valor: 201.5, dia: "2026-11-30" }], item: { orcamentoId: o1 } });
    // 2) 999,99 × 5% = 50,00, em 3 × 333,33: 16,67 (acumulado 16,67) + 16,66 (33,33) + 16,67 (50,00)
    const o2 = await vender("eV", "vera", { valor: 999.99 });
    await faturar("eV", { valor: 999.99, emitida: br("2026-10-01", "10:00"), entradas: ["2026-10-10", "2026-11-10", "2026-12-10"].map((dia) => ({ valor: 333.33, dia })), item: { orcamentoId: o2 } });
    // 3) 10.000,00 + ISS 2% = 10.200,00 × 5% = 510,00; a fatura cheia saiu sem o ISS (10.000,00), emitida às 23h30 de
    //    31/12 e recebida em 31/12: 100% da venda faturada e recebida = 510,00 em dezembro
    const o3 = await vender("eV", "vera", { valor: 10000, iss: 2, total: 10200 });
    await faturar("eV", { valor: 10000, emitida: br("2026-12-31", "23:30"), entradas: [{ valor: 10000, dia: "2026-12-31" }], item: { orcamentoId: o3 } });
    // 4) 100,00 × 5% = 5,00, emitida em dezembro e recebida em 1º/01/2027
    const o4 = await vender("eV", "vera", { valor: 100 });
    await faturar("eV", { valor: 100, emitida: br("2026-12-15", "10:00"), entradas: [{ valor: 100, dia: "2027-01-01" }], item: { orcamentoId: o4 } });
    // 5) Lucro: 1.000,00 − 100,00 = 900,00; ISS 5% (945,00) não é lucro; 900,00 − 350,40 = 549,60 × 10% = 54,96
    const o5 = await vender("eV", "lucas", { valor: 1000, desconto: 100, iss: 5, total: 945, custo: 350.4 });
    await faturar("eV", { valor: 945, emitida: br("2026-12-10", "10:00"), entradas: [{ valor: 945, dia: "2026-12-12" }], item: { orcamentoId: o5 } });
    // 6) 400,00 × 5% = 20,00; entrou metade (10,00) e a outra metade foi estornada
    const o6 = await vender("eV", "vera", { valor: 400 });
    await faturar("eV", { valor: 400, emitida: br("2026-12-01", "10:00"), entradas: [{ valor: 200, dia: "2026-12-05" }, { valor: 200, dia: "2026-12-06", estornada: true }], item: { orcamentoId: o6 } });

    await srv.sincronizarComissoes("eV", {}, JANEIRO);
    const V = "Vera Vendas", L = "Lucas Lucro";
    // Outubro 16,67 · novembro 10,08 + 16,66 = 26,74 · dezembro 16,67 + 510,00 + 10,00 = 536,67 · janeiro 5,00
    const esperado: Record<string, Record<string, number>> = { "2026-10": { [V]: 16.67 }, "2026-11": { [V]: 26.74 }, "2026-12": { [V]: 536.67, [L]: 54.96 }, "2027-01": { [V]: 5 } };
    for (const [mes, porPessoa] of Object.entries(esperado)) {
      expect(await lancado("eV", mes), `lançamentos ${mes}`).toEqual(porPessoa);
      expect(await relatorio("eV", mes, "RECEBIMENTO"), `relatório ${mes}`).toEqual({ ...porPessoa, total: cent(Object.values(porPessoa).reduce((s, v) => s + v, 0)) });
    }
    // Por emissão: outubro 50,00 · novembro 10,08 · dezembro 510,00 + 5,00 + 20,00 = 535,00 (e o Lucas 54,96)
    expect(await relatorio("eV", "2026-10", "EMISSAO")).toEqual({ [V]: 50, total: 50 });
    expect(await relatorio("eV", "2026-11", "EMISSAO")).toEqual({ [V]: 10.08, total: 10.08 });
    expect(await relatorio("eV", "2026-12", "EMISSAO")).toEqual({ [V]: 535, [L]: 54.96, total: 589.96 });
    expect(await relatorio("eV", "2027-01", "EMISSAO")).toEqual({ total: 0 });
    // O extrato da Vera: liberada 16,67 + 26,74 + 536,67 + 5,00 = 585,08; prevista 10,00 (a metade estornada)
    expect((await srv.extratoDoUsuario("eV", "vera", JANEIRO)).totais).toEqual({ prevista: 10, liberada: 585.08, paga: 0 });

    // Fecha outubro e novembro, e dezembro com dois pedidos ao mesmo tempo: só um vale
    for (const competencia of ["2026-10", "2026-11"]) await fech.fecharMes(autor("eV"), { competencia, ciente: true }, JANEIRO);
    expect((await fech.previaDoFechamento("eV", "2026-12", JANEIRO)).folha.totalComissao).toBe(591.63); // 536,67 + 54,96
    const dois = await Promise.allSettled([1, 2].map(() => fech.fecharMes(autor("eV"), { competencia: "2026-12", ciente: true }, JANEIRO)));
    expect(dois.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    const f = (dois.find((x) => x.status === "fulfilled") as PromiseFulfilledResult<any>).value;
    expect(f.folha.linhas.map((l: any) => [l.nome, l.valor, l.comissao])).toEqual([[L, 0, 54.96], [V, 0, 536.67]]);
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "eV" }, orderBy: [{ valorTotal: "asc" }] });
    // 5º dia útil de janeiro/2027: 1 (sexta), 4, 5, 6 e 7. As de outubro e novembro já venceram: vencem no dia do fechamento
    expect(contas.map((c: any) => [c.fornecedor, Number(c.valorTotal), Number(c.saldoRestante), c.descricao, c.dataVencimento.toISOString().slice(0, 10)])).toEqual([
      [V, 16.67, 16.67, "Comissões — 10/2026", "2027-01-04"], [V, 26.74, 26.74, "Comissões — 11/2026", "2027-01-04"],
      [L, 54.96, 54.96, "Comissões — 12/2026", "2027-01-07"], [V, 536.67, 536.67, "Comissões — 12/2026", "2027-01-07"],
    ]);
    const csv = (await fech.csvDoFechamento("eV", f.id))!.conteudo;
    const linhas = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    expect(linhas.slice(1).map((l) => [l[1], l[6], l[7], l[8]])).toEqual([[L, "0,00", "54,96", "54,96"], [V, "0,00", "536,67", "536,67"], ["Total", "0,00", "591,63", "591,63"]]);
    // O extrato depois: paga 16,67 + 26,74 + 536,67 = 580,08; liberada 5,00 (janeiro)
    expect((await srv.extratoDoUsuario("eV", "vera", JANEIRO)).totais).toEqual({ prevista: 10, liberada: 5, paga: 580.08 });

    // Reabrir cancela as contas do mês e fechar de novo dá o mesmo valor, sem conta em dobro
    await fech.reabrirMes(autor("eV"), f.id, "Conferência fictícia do mês", JANEIRO);
    const de_novo = await fech.fecharMes(autor("eV"), { competencia: "2026-12", ciente: true }, JANEIRO);
    expect(de_novo.folha.totalComissao).toBe(591.63);
    const vivas = await prisma.contaPagar.aggregate({ where: { empresaId: "eV", status: { not: "CANCELADO" } }, _sum: { valorTotal: true }, _count: true });
    expect([Number(vivas._sum.valorTotal), vivas._count]).toEqual([635.04, 4]); // 16,67 + 26,74 + 591,63
    // A outra empresa não vê nada
    expect(await relatorio("eZ", "2026-12", "RECEBIMENTO")).toEqual({ total: 0 });
    expect(await fech.csvDoFechamento("eZ", f.id)).toBeNull();
  });

  it("fechado às 23h30 de Brasília: a conta vence no próprio dia, não no seguinte", () => {
    // Outubro fechado em 29/12 às 23h30: o vencimento (5º dia útil de novembro) já passou, vence em 29/12
    expect(fech.vencimentoDoFechamento("2026-10", br("2026-12-29", "23:30")).toISOString().slice(0, 10)).toBe("2026-12-29");
  });

  /* ───────── contrato ───────── */

  it("contrato: a mensalidade paga em dois meses paga a comissão em cada mês", async () => {
    await usuario("caio", "eC", "Caio Contratos");
    await regra("eC", { sobreTipo: "CONTRATOS", base: "PERC_MENSALIDADE", valor: 10, meses: 1 });
    await regra("eC", { sobreTipo: "CONTRATOS", base: "FIXO_CONTRATO", valor: 200 });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "eC", clienteId: "cli-eC", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: civil("2026-11-01"), valorMensal: 1000, vendedorId: "caio" } });
    const { gerarComissoesDoContrato } = await import("@/lib/comissoes/contrato-server");
    expect(await gerarComissoesDoContrato("eC", "ct1", { agora: br("2026-11-03", "10:00") })).toBe(2);
    await faturar("eC", { valor: 1000, emitida: br("2026-11-05", "10:00"), entradas: [{ valor: 400, dia: "2026-11-30" }, { valor: 600, dia: "2026-12-05" }], item: {},
      extra: { contratoId: "ct1", tipo: "MENSAL_FIXO", avulsa: false, mes: 11, ano: 2026 } });
    await srv.sincronizarComissoes("eC", {}, br("2026-12-22", "12:00"));
    // Novembro: 10% de 400,00 = 40,00 + 40% de 200,00 = 80,00 → 120,00. Dezembro: 60,00 + 120,00 = 180,00
    for (const [mes, valor] of [["2026-11", 120], ["2026-12", 180]] as const) {
      expect(await lancado("eC", mes)).toEqual({ "Caio Contratos": valor });
      expect(await relatorio("eC", mes, "RECEBIMENTO")).toEqual({ "Caio Contratos": valor, total: valor });
    }
    expect((await fech.previaDoFechamento("eC", "2026-11", br("2026-12-22", "12:00"))).folha.totalComissao).toBe(120);
    expect((await srv.extratoDoUsuario("eC", "caio", br("2026-12-22", "12:00"))).totais).toEqual({ prevista: 0, liberada: 300, paga: 0 });

    // Mensalidade reajustada para 1.200,00 e recebida inteira antes de a comissão ser recalculada: 10% = 120,00 na
    // primeira conta (e não os 100,00 previstos antes do reajuste); o fixo, 200,00
    await prisma.contrato.create({ data: { id: "ct2", empresaId: "eC", clienteId: "cli-eC", numero: "CT-2", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: civil("2026-10-01"), valorMensal: 1000, vendedorId: "caio" } });
    expect(await gerarComissoesDoContrato("eC", "ct2", { agora: br("2026-10-01", "10:00") })).toBe(2);
    await prisma.contrato.update({ where: { id: "ct2" }, data: { valorMensal: 1200 } });
    await faturar("eC", { valor: 1200, emitida: br("2026-10-05", "10:00"), entradas: [{ valor: 1200, dia: "2026-10-31" }], item: {}, extra: { contratoId: "ct2", tipo: "MENSAL_FIXO", avulsa: false, mes: 10, ano: 2026 } });
    expect((await fech.previaDoFechamento("eC", "2026-10", br("2026-12-22", "12:00"))).folha.totalComissao).toBe(320);
  });

  /* ───────── executores ───────── */

  it("executores: 10,00 entre três somam 10,00; OS concluída às 23h30 de 31/12 é de dezembro; a estornada sai do relatório", async () => {
    await usuario("ze", "eX", "Zé Um");
    await tecnico("t1", "eX", "Zé Um", { email: "ze@ficticio.test" }); await tecnico("t2", "eX", "Téo Dois"); await tecnico("t3", "eX", "Tom Três");
    await regra("eX", { papel: "EXECUTOR", valor: 10, divisao: "IGUAL" });
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "eX", numero: "OS-1", clienteId: "cli-eX", criadoPorId: "adm-eX", descricao: "Serviço fictício", status: "CONCLUIDA", dataConclusao: br("2026-12-31", "23:30"),
      itensOrcamento: { create: [{ descricao: "Limpeza fictícia", tipo: "SERVICO", quantidade: 1, valorUnitario: 100, valorTotal: 100 }] },
      atividades: { create: [{ empresaId: "eX", titulo: "Limpeza", status: "CONCLUIDA", tecnicoId: "t1", iniciadaEm: br("2026-12-31", "21:00"), concluidaEm: br("2026-12-31", "23:30"),
        tecnicosEquipe: { create: [{ tecnicoId: "t2" }, { tecnicoId: "t3" }] } }] },
    } });
    await faturar("eX", { valor: 100, emitida: br("2026-12-31", "23:40"), entradas: [{ valor: 100, dia: "2026-12-31" }], item: { ordemServicoId: os.id } });
    const agora = br("2026-12-31", "23:50");
    await srv.sincronizarComissoes("eX", {}, agora);
    // 10% de 100,00 = 10,00 ÷ 3 = 3,34 + 3,33 + 3,33
    const partes = await lancado("eX", "2026-12");
    expect(Object.values(partes).sort()).toEqual([3.33, 3.33, 3.34]);
    for (const vista of ["EMISSAO", "RECEBIMENTO"] as const) expect(await relatorio("eX", "2026-12", vista)).toEqual({ ...partes, total: 10 });
    expect((await fech.previaDoFechamento("eX", "2026-12", agora)).folha.totalComissao).toBe(10);
    expect((await fech.previaDoFechamento("eX", "2027-01", JANEIRO)).folha.linhas.reduce((s, l) => s + (l.comissao ?? 0), 0)).toBeCloseTo(10, 6); // em aberto, segue até ser paga
    // O retorno confirmado estorna a parte do Téo: o relatório mostra só o que continua valendo
    const teo = await prisma.comissao.findFirst({ where: { empresaId: "eX", tecnicoId: "t2" } });
    await prisma.comissaoRevisao.create({ data: { empresaId: "eX", comissaoId: teo.id, osRetornoId: os.id, situacao: "ESTORNAR", descricao: "Retorno fictício" } });
    await srv.sincronizarComissoes("eX", {}, agora);
    const semTeo = Object.fromEntries(Object.entries(partes).filter(([nome]) => nome !== "Téo Dois"));
    const total = cent(10 - partes["Téo Dois"]);
    for (const vista of ["EMISSAO", "RECEBIMENTO"] as const) expect(await relatorio("eX", "2026-12", vista), vista).toEqual({ ...semTeo, total });
    expect((await fech.previaDoFechamento("eX", "2026-12", agora)).folha.totalComissao).toBe(total);
    // OS cancelada: tudo estornado, nas duas vistas
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    await srv.sincronizarComissoes("eX", {}, agora);
    for (const vista of ["EMISSAO", "RECEBIMENTO"] as const) expect(await relatorio("eX", "2026-12", vista), vista).toEqual({ total: 0 });
    expect((await fech.previaDoFechamento("eX", "2026-12", agora)).folha.linhas).toEqual([]);
  });

  /* ───────── folha ───────── */

  it("folha: CLT, PJ, diarista e autônomo, com lançamentos; a foto do mês não muda e não dobra", async () => {
    const { folhaAtual, fecharMes, evolucao } = await import("@/lib/folha/server");
    await tecnico("carla", "eF", "Carla CLT", { salario: 3000 });
    await prisma.colaboradorFolha.create({ data: { empresaId: "eF", colaboradorId: "carla", regime: "CLT", adicionalTipo: "PERICULOSIDADE", adicionalPercent: 30, valeTransporte: 220, descontaVt: true, valeAlimentacao: 500, planoSaude: 150.5 } });
    await tecnico("pedro", "eF", "Pedro PJ", { salario: 4400 });
    await prisma.colaboradorFolha.create({ data: { empresaId: "eF", colaboradorId: "pedro", regime: "PJ" } });
    await tecnico("dani", "eF", "Dani Diarista");
    await prisma.colaboradorFolha.create({ data: { empresaId: "eF", colaboradorId: "dani", regime: "DIARISTA", valorDiaria: 180, diasMes: 22, horasMes: 176 } });
    await tecnico("nara", "eF", "Nara Autônoma", { salario: 2000 });
    await prisma.colaboradorFolha.create({ data: { empresaId: "eF", colaboradorId: "nara", regime: "AUTONOMO" } });
    await tecnico("igor", "eF", "Igor Inativo", { salario: 9000, ativo: false });
    await tecnico("zeca", "eZ", "Zeca da outra", { salario: 7000 });
    const { valorDoLancamento } = await import("@/lib/folha/lancamentos");
    const lancar = (tipo: string, valor: number, extra = {}) => prisma.folhaLancamento.create({ data: { empresaId: "eF", colaboradorId: "carla", competencia: "2026-12", tipo, data: civil("2026-12-31"), valor, criadoPorNome: "Gestora", ...extra } });
    await lancar("HORA_EXTRA", valorDoLancamento({ porHoras: true, horas: 1.5, valorHora: 13.35 })); // 20,03
    await lancar("BONUS", 100); await lancar("DESCONTO", 50);
    await lancar("BONUS", 999, { excluidoEm: new Date(), excluidoPorNome: "Gestora" });
    await lancar("BONUS", 777, { competencia: "2027-01", data: civil("2027-01-02") });

    const { linhas } = await folhaAtual("eF", "2026-12");
    const de = (id: string) => linhas.find((l) => l.id === id)!.custo;
    // Carla: 3.000,00 + periculosidade 900,00 + 120,03 (hora extra e bônus) = 4.020,03
    //  encargos: 20% 804,01 · 2% 80,40 · 5,8% 233,16 · 8% 321,60 · 8,33% 334,87 · 11,11% 446,63 = 2.220,67
    //  benefícios 220,00 + 500,00 + 150,50 = 870,50 · descontos: VT 6% de 3.000,00 = 180,00 + 50,00 = 230,00
    //  total 4.020,03 + 2.220,67 + 870,50 − 230,00 = 6.881,20 · hora 6.881,20 ÷ 220 = 31,28
    expect(de("carla")).toMatchObject({ base: 3000, adicional: 900, horasExtras: 120.03, remuneracao: 4020.03, encargos: 2220.67, beneficios: 870.5, descontoVt: 180, descontos: 230, total: 6881.2, custoHora: 31.28 });
    expect(de("carla").encargosItens.map((i) => i.valor)).toEqual([804.01, 80.4, 233.16, 321.6, 334.87, 446.63]);
    // Pedro 4.400,00 ÷ 220 = 20,00 · Dani 180,00 × 22 = 3.960,00 ÷ 176 = 22,50 · Nara 2.000,00 + 20% = 2.400,00 ÷ 220 = 10,91
    expect(["pedro", "dani", "nara"].map((id) => [de(id).total, de(id).custoHora])).toEqual([[4400, 20], [3960, 22.5], [2400, 10.91]]);
    expect(linhas).toHaveLength(4);
    // O mês: 6.881,20 + 4.400,00 + 3.960,00 + 2.400,00 = 17.641,20, também com dois cliques em Fechar mês
    const r = await Promise.allSettled([1, 2].map(() => fecharMes("eF", "2026-12", "Gestora")));
    expect(r.filter((x) => x.status === "fulfilled").map((x: any) => x.value.total)).toContain(17641.2);
    const foto = async () => (await prisma.folhaSnapshot.findMany({ where: { empresaId: "eF", competencia: "2026-12" } })) as any[];
    expect(await foto()).toHaveLength(4);
    expect(cent((await foto()).reduce((s, x) => s + Number(x.custoTotal), 0))).toBe(17641.2);
    expect(Number((await foto()).find((x) => x.colaboradorId === "carla").adicionais)).toBe(1020.03);
    // O aumento depois não muda o mês fechado
    await prisma.tecnico.update({ where: { id: "pedro" }, data: { salario: 5000 } });
    expect((await evolucao("eF", "2026-12", 12)).map((x: any) => [x.competencia, Number(x.total)])).toEqual([["2026-12", 17641.2]]);
    expect(await evolucao("eZ", "2026-12", 12)).toEqual([]);
  });

  it("planilha: o que se importa pelo modelo dá o mesmo custo do cadastro", async () => {
    const { linhasModelo } = await import("@/lib/folha/importacao");
    const { gerarCsv } = await import("@/lib/folha/planilha");
    const { folhaAtual } = await import("@/lib/folha/server");
    const { cabecalho } = linhasModelo();
    const linha = (v: Record<string, string>) => cabecalho.map((c: string) => v[c] ?? "");
    const csv = gerarCsv([cabecalho, linha({ nome: "Iara Importada", cpf: "529.982.247-25", tipo_contrato: "CLT", salario_base: "3.000,50", horas_mes: "200", vale_transporte: "150,00" })]);
    const form = new FormData();
    form.set("arquivo", new File([csv], "colaboradores.csv", { type: "text/csv" })); form.set("etapa", "confirmar");
    logar("adm-eZ", "eZ");
    const { POST } = await import("@/app/api/folha/importar/route");
    const r = await POST(new NextRequest("http://localhost/api/folha/importar", { method: "POST", body: form }));
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    // Encargos de 3.000,50: 600,10 + 60,01 + 174,03 (174,029) + 240,04 + 249,94 (249,94165) + 333,36 (333,35555) = 1.657,48
    // VT 150,00 com desconto de 150,00 (6% seriam 180,03) → 3.000,50 + 1.657,48 = 4.657,98 · ÷ 200 h = 23,29
    const iara = (await folhaAtual("eZ", "2026-12")).linhas.find((l) => l.nome === "Iara Importada")!;
    expect(iara.custo).toMatchObject({ base: 3000.5, encargos: 1657.48, beneficios: 150, descontos: 150, total: 4657.98, custoHora: 23.29 });
  });

  /* ───────── custo-hora: Margem, obra e apontamento ───────── */

  it("custo-hora: a mesma hora com o mesmo custo na Margem (OS e obra), no custo da obra e no apontamento", async () => {
    // Tito: 2.202,20 ÷ 220 = 10,01 por hora · Rui: 2.937,00 ÷ 220 = 13,35 por hora
    for (const [id, salario] of [["tito", 2202.2], ["rui", 2937]] as const) {
      await tecnico(id, "eH", id, { salario });
      await prisma.colaboradorFolha.create({ data: { empresaId: "eH", colaboradorId: id, regime: "PJ" } });
    }
    await prisma.projeto.create({ data: { id: "obraH", empresaId: "eH", numero: "OBR-1", titulo: "Obra fictícia", clienteId: "cli-eH" } });
    for (const id of ["osO", "osA", "osB"]) await prisma.ordemServico.create({ data: { id, empresaId: "eH", numero: id, clienteId: "cli-eH", criadoPorId: "adm-eH", descricao: "Fictícia" } });
    await prisma.projetoOs.create({ data: { empresaId: "eH", projetoId: "obraH", ordemServicoId: "osO", origem: "VINCULADA" } });
    const { congelarAoConcluir } = await import("@/lib/projetos/apontamentos-server");
    const atividade = async (os: string, tecnicoId: string, ini: Date, fim: Date | null, pausas: [Date, Date][] = []) => {
      const a = await prisma.atividadeOs.create({ data: { empresaId: "eH", ordemServicoId: os, titulo: "Fictícia", status: fim ? "CONCLUIDA" : "EM_ANDAMENTO", tecnicoId, iniciadaEm: ini, concluidaEm: fim,
        pausas: { create: pausas.map(([inicio, f]) => ({ empresaId: "eH", inicio, fim: f, motivo: "Almoço", clientId: `p${++n}` })) } } });
      return a.id as string;
    };
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const mo = async (mes: string, visao: string) => {
      const m = await margemDaEmpresa("eH", { mes, visao }, new Date());
      return Object.fromEntries(m.linhas.map((l: any) => [l.id, l.maoDeObra]));
    };
    const obra = async () => (await custoRealDasObras("eH", ["obraH"], true)).get("obraH")!.maoDeObra;

    // Obra, três dias de 1h20 do Tito: 1,3333 h × 10,01 = 13,35 em cada → 40,05
    for (const d of ["2026-10-05", "2026-10-06", "2026-10-07"]) await atividade("osO", "tito", br(d, "08:00"), br(d, "09:20"));
    // Obra, 1h30 do Rui: 1,5 × 13,35 = 20,025 → 20,03. Total 60,08
    await atividade("osO", "rui", br("2026-10-08", "08:00"), br("2026-10-08", "09:30"));
    for (const a of await prisma.atividadeOs.findMany({ where: { ordemServicoId: "osO" } })) expect(await congelarAoConcluir("eH", a.id, null)).toBe(true);
    expect(await mo("2026-10", "os")).toEqual({ osO: 60.08 });
    expect(await mo("2026-10", "obra")).toEqual({ obraH: 60.08 });
    const custo = await obra();
    expect(custo.valor).toBe(60.08);
    expect(custo.pessoas!.map((p) => [p.tecnicoId, p.horas, p.custoHora, p.valor])).toEqual([["tito", 3.9999, 10.01, 40.05], ["rui", 1.5, 13.35, 20.03]]);

    // Fora da obra, em novembro. Duas OS ao mesmo tempo: A 08h–10h e B 09h–11h: 1,5 h cada (3 h no relógio)
    //  1,5 × 10,01 = 15,015 → 15,02 em cada
    await atividade("osA", "tito", br("2026-11-03", "08:00"), br("2026-11-03", "10:00"));
    await atividade("osB", "tito", br("2026-11-03", "09:00"), br("2026-11-03", "11:00"));
    // Pausa de 1 h: 08h–12h = 3 h × 13,35 = 40,05 na A
    await atividade("osA", "rui", br("2026-11-04", "08:00"), br("2026-11-04", "12:00"), [[br("2026-11-04", "09:00"), br("2026-11-04", "10:00")]]);
    // Atravessa a meia-noite do fim do mês (31/10 22h → 1º/11 02h): 4 h × 10,01 = 40,04, no mês em que terminou, na B
    await atividade("osB", "tito", br("2026-10-31", "22:00"), br("2026-11-01", "02:00"));
    // Terminou às 23h30 de 30/11: 0,5 h × 10,01 = 5,005 → 5,01, em novembro, na B
    await atividade("osB", "tito", br("2026-11-30", "23:00"), br("2026-11-30", "23:30"));
    // Em aberto desde 20/11 13h: não conta e não tira da concluída 14h–16h, que fica com as 2 h × 13,35 = 26,70 na A
    await atividade("osB", "rui", br("2026-11-20", "13:00"), null);
    await atividade("osA", "rui", br("2026-11-20", "14:00"), br("2026-11-20", "16:00"));
    // A: 15,02 + 40,05 + 26,70 = 81,77 · B: 15,02 + 40,04 + 5,01 = 60,07
    expect(await mo("2026-11", "os")).toEqual({ osA: 81.77, osB: 60.07 });
    expect(await mo("2026-10", "os")).toEqual({ osO: 60.08 });
    expect(await mo("2026-12", "os")).toEqual({});

    // O salário dobra: a obra, com o custo congelado na conclusão, não muda em lugar nenhum
    await prisma.tecnico.update({ where: { id: "tito" }, data: { salario: 4404.4 } });
    expect((await obra()).valor).toBe(60.08);
    expect(await mo("2026-10", "obra")).toEqual({ obraH: 60.08 });
    await prisma.tecnico.update({ where: { id: "tito" }, data: { salario: 2202.2 } });

    // Mais de 2.000 atividades no período: a simultânea de dezembro continua dividida (1 h cada, 10,01)
    await atividade("osA", "tito", br("2026-12-10", "08:00"), br("2026-12-10", "09:00"));
    const t0 = br("2026-08-01", "00:00").getTime();
    await prisma.ordemServico.create({ data: { id: "osM", empresaId: "eH", numero: "osM", clienteId: "cli-eH", criadoPorId: "adm-eH", descricao: "Fictícia" } });
    await atividade("osM", "tito", new Date(t0 - 3_600_000), new Date(t0));
    await prisma.atividadeOs.createMany({ data: Array.from({ length: 2005 }, (_, i) => ({ empresaId: "eH", ordemServicoId: "osM", titulo: "Curta", status: "CONCLUIDA", tecnicoId: "tito", iniciadaEm: new Date(t0 + i * 60_000), concluidaEm: new Date(t0 + i * 60_000 + 30_000) })) });
    await atividade("osM", "tito", br("2026-12-10", "08:00"), br("2026-12-10", "09:00"));
    const { horasSemDobra } = await import("@/lib/projetos/horas-simultaneas-server");
    const alvos = await prisma.atividadeOs.findMany({
      where: { empresaId: "eH", OR: [{ ordemServicoId: "osA", concluidaEm: br("2026-12-10", "09:00") }, { ordemServicoId: "osM", concluidaEm: new Date(t0) }] },
      include: { pausas: true, tecnicosEquipe: true, presentes: true },
    });
    const horas = await horasSemDobra(prisma, "eH", alvos);
    expect(horas.get(`${alvos.find((a: any) => a.ordemServicoId === "osA").id}|tito`)).toBe(0.5); // 08h–09h em duas OS
  });
});
