/**
 * Frente E, itens 7 e 10 — Vendas por cliente (maiores clientes e sem comprar há mais tempo) e Vendas por vendedor,
 * Prisma real, PostgreSQL real. Os números conferidos contra os registros gravados (hoje = 21/12/2026):
 *  - a venda é a receita pela competência (a mesma da DRE): a receita avulsa com retenção vale o bruto da nota; o
 *    parcelado conta uma vez; a cancelada, a da outra empresa e as fora do período ficam de fora;
 *  - o vendedor: o da fatura, o do orçamento, o do contrato (também o contrato da fatura); sem nenhum, "Sem vendedor";
 *  - sem comprar: a última compra em todo o histórico (a futura não conta), o cliente que nunca comprou, o inativo fora,
 *    a faixa "há mais de N dias";
 *  - as páginas e o Exportar (PDF, planilha, CSV); sem a permissão do Contas a receber, 403 e sem-permissão;
 *  - a situação de cada venda (recebido com juros, em aberto, vencido; o parcelado pelas parcelas), a Relação de vendas
 *    com o total por mês e os filtros, e os serviços e produtos vendidos: os itens da fatura, do orçamento (repartidos
 *    na proporção, centavos exatos) e do contrato; a soma dos itens com as vendas sem itens é o valor vendido.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/vendas-relatorios-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_vendas_rel_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Vendas por cliente e por vendedor (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
  const receber = (p: Record<string, unknown> & { cliente: string; valor: number; comp: string }) => {
    n += 1;
    const { cliente, comp, ...resto } = p;
    return prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: cliente, numero: `CR-${n}`, descricao: `Venda ${n}`, status: "A_RECEBER",
      dataVencimento: dia(comp), dataCompetencia: dia(comp), ...resto,
    } });
  };

  beforeAll(async () => {
    // As páginas e o Exportar leem o dia de hoje: parado em 21/12/2026, senão a conta que vence em 28/12 vira vencida
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno Vendas", email: "bruno@x.com", senha: "x", role: "OPERADOR" },
      { id: "uC", empresaId: "e1", nome: "Carla Lima", email: "carla@x.com", senha: "x", role: "OPERADOR" },
      { id: "uZ", empresaId: "e2", nome: "Zé", email: "ze@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "22.222.222/0001-22" },
      { id: "c3", empresaId: "e1", nome: "Condomínio Exemplo", cpfCnpj: "44.444.444/0001-44" },
      { id: "c4", empresaId: "e1", nome: "Loja Nova", cpfCnpj: "55.555.555/0001-55" },
      { id: "c5", empresaId: "e1", nome: "Antigo Inativo", cpfCnpj: "66.666.666/0001-66", ativo: false },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c3", numero: "101", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01"), vendedorId: "uA" } });
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "FAT-1", tokenPublico: "tok-m1", vendedorId: "uB" },
      { id: "m2", empresaId: "e1", clienteId: "c3", contratoId: "k1", numero: "FAT-2", tokenPublico: "tok-m2" },
    ] });
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-001", tokenPublico: "tok-o1", nome: "Proposta", clienteId: "c2", criadoPorId: "uA", vendedorId: "uC",
      status: "APROVADO", totalGeral: 1500,
    } });

    // Indústria: a receita avulsa com 5% de ISS retido (a conta 1.900, a nota 2.000) e a fatura do Bruno
    await receber({ cliente: "c1", valor: 1900, comp: "2026-03-10", valorBruto: 2000, valorRetencoes: 100, retIssAliquota: 5 });
    await receber({ cliente: "c1", valor: 3000, comp: "2026-06-15", medicaoId: "m1", status: "RECEBIDO", valorRecebido: 3000 });
    await receber({ cliente: "c1", valor: 800, comp: "2025-12-15", status: "RECEBIDO", valorRecebido: 800 }); // ano passado
    await receber({ cliente: "c1", valor: 9999, comp: "2026-05-01", status: "CANCELADO" });
    // Hotel: a venda do orçamento da Carla; o parcelado (1.200 em 2 x 600) conta uma vez; a venda de 2027
    await receber({ cliente: "c2", valor: 1500, comp: "2026-09-01", orcamentoId: "o1" });
    const lanc = await receber({ cliente: "c2", valor: 1200, comp: "2026-10-10", status: "PARCELADO" });
    const p1 = await receber({ cliente: "c2", valor: 600, comp: "2026-10-10", lancamentoId: lanc.id, status: "RECEBIDO", valorRecebido: 600 });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: p1.id, valor: 600, jurosMulta: 10, data: dia("2026-10-12") } });
    await receber({ cliente: "c2", valor: 600, comp: "2026-11-10", lancamentoId: lanc.id });
    await receber({ cliente: "c2", valor: 700, comp: "2027-01-10" });
    // Condomínio: a mensalidade do contrato da Ana; a fatura do contrato (sem vendedor na fatura) é da Ana também
    await receber({ cliente: "c3", valor: 1000, comp: "2026-11-01", contratoId: "k1", dataVencimento: dia("2026-12-28") });
    await receber({ cliente: "c3", valor: 500, comp: "2026-12-01", medicaoId: "m2" });
    // Os itens: a fatura do Bruno (serviço e produto), a do contrato (o serviço e um item sem cadastro), o orçamento da
    // Carla (1.200 + 400 numa venda de 1.500: 1.125 e 375) e o contrato (1 x 1.000)
    await prisma.servico.createMany({ data: [{ id: "s1", empresaId: "e1", nome: "Manutenção preventiva" }, { id: "s2", empresaId: "e1", nome: "Instalação de split" }] });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro de ar" } });
    await prisma.medicaoItem.createMany({ data: [
      { medicaoId: "m1", tipo: "SERVICO", servicoId: "s1", descricao: "Preventiva", quantidade: 2, valorUnitario: 1000, valorTotal: 2000 },
      { medicaoId: "m1", tipo: "PRODUTO", produtoId: "p1", descricao: "Filtro", quantidade: 4, valorUnitario: 250, valorTotal: 1000 },
      { medicaoId: "m2", tipo: "SERVICO", servicoId: "s1", descricao: "Preventiva", quantidade: 1, valorUnitario: 450, valorTotal: 450 },
      { medicaoId: "m2", tipo: "SERVICO", descricao: "Deslocamento", quantidade: 1, valorUnitario: 50, valorTotal: 50 },
    ] });
    await prisma.orcamentoServico.create({ data: { orcamentoId: "o1", servicoId: "s2", descricao: "Instalação", quantidade: 1, valorUnitario: 1200, valorTotal: 1200 } });
    await prisma.orcamentoProduto.create({ data: { orcamentoId: "o1", produtoId: "p1", descricao: "Filtro", quantidade: 2, valorUnitario: 200, valorTotal: 400 } });
    await prisma.contratoItem.create({ data: { contratoId: "k1", servicoId: "s1", descricao: "Mensalidade", quantidade: 1, valorUnitario: 1000 } });
    // A outra empresa
    await prisma.contaReceber.create({ data: { empresaId: "e2", clienteId: "c9", numero: "X-1", descricao: "Outra", valor: 5555, status: "A_RECEBER", dataCompetencia: dia("2026-06-01"), dataVencimento: dia("2026-06-01") } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("os maiores clientes do ano: o bruto da nota, o parcelado uma vez, a parte e a parte acumulada", async () => {
    const { vendasClientesDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasClientesDaEmpresa("e1", {}, AGORA);
    expect(r.periodo.rotulo).toContain("2026");
    expect(r.maiores!.linhas.map((l) => [l.nome, l.vendas, l.valor, l.ticket, l.percentual, l.acumulado, l.ultima])).toEqual([
      ["Indústria Exemplo", 2, 5000, 2500, 54.3, 54.3, "2026-06-15"],
      ["Hotel Fictício", 2, 2700, 1350, 29.3, 83.7, "2026-10-10"],
      ["Condomínio Exemplo", 2, 1500, 750, 16.3, 100, "2026-12-01"],
    ]);
    expect(r.maiores!.total).toEqual({ vendas: 6, valor: 9200, clientes: 3, ticket: 1533.33, recebido: 3610, aberto: 5500, vencido: 4500 });
    // A situação por cliente: a Indústria recebeu a fatura e deve a avulsa (vencida); o Hotel recebeu uma parcela com
    // R$ 10 de juros; o Condomínio tem a mensalidade a vencer (28/12) e a fatura vencida
    expect(r.maiores!.linhas.map((l) => [l.nome, l.recebido, l.aberto, l.vencido])).toEqual([
      ["Indústria Exemplo", 3000, 1900, 1900],
      ["Hotel Fictício", 610, 2100, 2100],
      ["Condomínio Exemplo", 0, 1500, 500],
    ]);
    // O mês de junho: só a fatura do Bruno
    const junho = await vendasClientesDaEmpresa("e1", { mes: "2026-06" }, AGORA);
    expect(junho.maiores!.linhas.map((l) => [l.nome, l.valor])).toEqual([["Indústria Exemplo", 3000]]);
    // Todo o período: entram 2025 e 2027
    const todos = await vendasClientesDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect(todos.maiores!.total.valor).toBe(10700);
  });

  it("sem comprar: a última compra no histórico, quem nunca comprou no fim, o inativo fora, a faixa", async () => {
    const { vendasClientesDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasClientesDaEmpresa("e1", { visao: "sem-comprar" }, AGORA);
    expect(r.semComprar!.linhas.map((l) => [l.nome, l.ultima, l.dias, l.vendas, l.valor])).toEqual([
      ["Indústria Exemplo", "2026-06-15", 189, 3, 5800],
      ["Hotel Fictício", "2026-10-10", 72, 2, 2700],
      ["Condomínio Exemplo", "2026-12-01", 20, 2, 1500],
      ["Loja Nova", null, null, 0, 0],
    ]);
    expect(r.semComprar!.resumo).toEqual({ ativos: 4, nunca: 1, mais90: 1, ate30: 1 });
    const mais90 = await vendasClientesDaEmpresa("e1", { visao: "sem-comprar", sem: "90" }, AGORA);
    expect(mais90.minimo).toBe(90);
    expect(mais90.semComprar!.linhas.map((l) => l.nome)).toEqual(["Indústria Exemplo", "Loja Nova"]);
  });

  it("por vendedor: a fatura, o orçamento, o contrato e o contrato da fatura; Sem vendedor no fim", async () => {
    const { vendasVendedoresDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await vendasVendedoresDaEmpresa("e1", {}, AGORA);
    expect(r.linhas.map((l) => [l.nome, l.vendas, l.clientes, l.valor, l.ticket, l.percentual])).toEqual([
      ["Bruno Vendas", 1, 1, 3000, 3000, 32.6],
      ["Ana Souza", 2, 1, 1500, 750, 16.3],
      ["Carla Lima", 1, 1, 1500, 1500, 16.3],
      ["Sem vendedor", 2, 2, 3200, 1600, 34.8],
    ]);
    expect(r.total).toEqual({ vendas: 6, valor: 9200, clientes: 3, ticket: 1533.33, recebido: 3610, aberto: 5500, vencido: 4500 });
    expect(r.linhas.map((l) => [l.nome, l.recebido, l.aberto, l.vencido])).toEqual([
      ["Bruno Vendas", 3000, 0, 0], ["Ana Souza", 0, 1500, 500], ["Carla Lima", 0, 1500, 1500], ["Sem vendedor", 610, 2500, 2500],
    ]);
  });

  it("relação de vendas: cada venda com a origem e a situação, o total por mês e os filtros", async () => {
    const { relacaoVendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const r = await relacaoVendasDaEmpresa("e1", {}, {}, AGORA);
    expect(r.linhas.map((l) => [l.dia, l.cliente, l.origem, l.vendedor, l.valor, l.recebido, l.aberto, l.vencido, l.situacao])).toEqual([
      ["2026-03-10", "Indústria Exemplo", "Lançamento", "Sem vendedor", 2000, 0, 1900, 1900, "vencida"],
      ["2026-06-15", "Indústria Exemplo", "FAT-1", "Bruno Vendas", 3000, 3000, 0, 0, "recebida"],
      ["2026-09-01", "Hotel Fictício", "ORC-001", "Carla Lima", 1500, 0, 1500, 1500, "vencida"],
      ["2026-10-10", "Hotel Fictício", "Lançamento", "Sem vendedor", 1200, 610, 600, 600, "vencida"],
      ["2026-11-01", "Condomínio Exemplo", "Contrato 101", "Ana Souza", 1000, 0, 1000, 0, "aberto"],
      ["2026-12-01", "Condomínio Exemplo", "FAT-2", "Ana Souza", 500, 0, 500, 500, "vencida"],
    ]);
    // O mesmo total das Vendas por cliente e da receita bruta da DRE (as entradas da competência do ano)
    expect(r.total).toEqual({ vendas: 6, bruto: 9200, desconto: 0, valor: 9200, recebido: 3610, aberto: 5500, vencido: 4500 });
    const { movimentosDoAno } = await import("@/lib/financeiro/dre-server");
    const dre = await movimentosDoAno("e1", "competencia", 2026, AGORA);
    const entradas = (juros: boolean) => Math.round(dre.filter((m) => m.tipo === "ENTRADA" && String(m.categoriaId).startsWith("encargo:") === juros).reduce((t, m) => t + m.valor * 100, 0)) / 100;
    expect(entradas(false)).toBe(r.total.valor);
    // Os R$ 10 de juros entram na competência na data da baixa, em Receitas financeiras (decisão de 22/12): não são venda
    expect(entradas(true)).toBe(10);
    expect(r.meses).toHaveLength(12);
    expect(r.meses.filter((m) => m.valor).map((m) => [m.mes, m.vendas, m.valor])).toEqual([
      ["2026-03", 1, 2000], ["2026-06", 1, 3000], ["2026-09", 1, 1500], ["2026-10", 1, 1200], ["2026-11", 1, 1000], ["2026-12", 1, 500],
    ]);
    expect(r.porSituacao).toEqual({ recebida: { vendas: 1, valor: 3000 }, aberto: { vendas: 1, valor: 1000 }, vencida: { vendas: 4, valor: 5200 }, perda: { vendas: 0, valor: 0 } });
    expect(r.linhas[0].href).toMatch(/^\/financeiro\/contas-receber\?conta=/);
    // Os filtros: as vencidas da Ana; as sem vendedor; a página
    const ana = await relacaoVendasDaEmpresa("e1", { vendedor: "uA", situacao: "vencida" }, {}, AGORA);
    expect(ana.linhas.map((l) => l.origem)).toEqual(["FAT-2"]);
    expect(ana.nomeVendedor).toBe("Ana Souza");
    expect(ana.porSituacao.aberto.vendas).toBe(1); // os cartões contam antes do filtro de situação
    expect((await relacaoVendasDaEmpresa("e1", { vendedor: "sem" }, {}, AGORA)).total.valor).toBe(3200);
    expect((await relacaoVendasDaEmpresa("e1", { vendedor: "uZ" }, {}, AGORA)).vendedor).toBeNull(); // o da outra empresa não vale
    const p2 = await relacaoVendasDaEmpresa("e1", { por: "25", pagina: "9" }, {}, AGORA);
    expect([p2.pagina, p2.linhas.length, p2.linhasTotal]).toEqual([1, 6, 6]);
    // Todo o período: de 12/2025 a 01/2027
    const todos = await relacaoVendasDaEmpresa("e1", { periodo: "todos" }, {}, AGORA);
    expect([todos.meses[0].mes, todos.meses[todos.meses.length - 1].mes, todos.total.valor]).toEqual(["2025-12", "2027-01", 10700]);
  });

  it("serviços prestados e produtos vendidos: os itens de cada origem, a proporção e a soma com as vendas sem itens", async () => {
    const { itensVendidosDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const s = await itensVendidosDaEmpresa("e1", {}, AGORA);
    expect(s.tipo).toBe("servico");
    expect(s.linhas.map((l) => [l.nome, l.quantidade, l.vendas, l.clientes, l.valor, l.recebido, l.aberto, l.vencido])).toEqual([
      ["Manutenção preventiva", 4, 3, 2, 3450, 2000, 1450, 450],
      ["Instalação de split", 1, 1, 1, 1125, 0, 1125, 1125],
      ["Deslocamento", 1, 1, 1, 50, 0, 50, 50],
    ]);
    expect(s.total.valor).toBe(4625);
    expect([s.outroTipo, s.semItens, s.vendido]).toEqual([1375, { vendas: 2, valor: 3200 }, 9200]);
    expect(s.total.valor + s.outroTipo + s.semItens.valor).toBe(s.vendido);
    const p = await itensVendidosDaEmpresa("e1", { tipo: "produto" }, AGORA);
    expect(p.linhas.map((l) => [l.nome, l.quantidade, l.vendas, l.valor, l.recebido, l.aberto])).toEqual([["Filtro de ar", 6, 2, 1375, 1000, 375]]);
    // Junho: só a fatura do Bruno
    const junho = await itensVendidosDaEmpresa("e1", { mes: "2026-06", tipo: "produto" }, AGORA);
    expect(junho.linhas.map((l) => [l.nome, l.valor])).toEqual([["Filtro de ar", 1000]]);
  });

  it("orçamento cobrado em três contas: a quantidade do serviço soma 1 em Serviços prestados e na lista de itens", async () => {
    const { itensVendidosDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const admin = { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" };
    await prisma.orcamento.create({ data: {
      id: "o3x", empresaId: "e1", codigo: "ORC-3X", tokenPublico: "tok-o3x", nome: "Em três vezes", clienteId: "c2", criadoPorId: "uA", status: "APROVADO", totalGeral: 1500,
      servicos: { create: [{ servicoId: "s2", descricao: "Instalação", quantidade: 1, valorUnitario: 1500, valorTotal: 1500 }] },
    } });
    const ids: string[] = [];
    for (const mes of ["01", "02", "03"]) ids.push((await receber({ cliente: "c2", valor: 500, comp: `2023-${mes}-10`, orcamentoId: "o3x" })).id);
    const ano = { periodo: "ano", ref: "2023-01-01" };
    const s = await itensVendidosDaEmpresa("e1", ano, AGORA);
    expect(s.linhas.map((l) => [l.nome, l.quantidade, l.valor])).toEqual([["Instalação de split", 1, 1500]]);
    const lista = await relatorioMontado("e1", modeloPorId("livre-itens-venda")!, ano, admin, AGORA);
    expect(lista.quadro.total![lista.quadro.colunas.findIndex((c) => c.id === "quantidade")]).toBe(1);
    await prisma.contaReceber.deleteMany({ where: { id: { in: ids } } });
    await prisma.orcamento.delete({ where: { id: "o3x" } });
  });

  it("os relatórios prontos de vendas somam o mesmo que a Relação de vendas; o que fica fora aparece no aviso", async () => {
    const { relatorioMontado, tabelaDoMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const admin = { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" };
    const abrir = (id: string, sp: Record<string, string> = {}, quem: any = admin) => relatorioMontado("e1", modeloPorId(id)!, sp, quem, AGORA);
    const total = (r: any, col: string) => r.quadro.total[r.quadro.colunas.findIndex((c: any) => c.id === col)];
    const mes = await abrir("vendas-mes");
    expect(mes.quadro.linhas.map((l: any) => l.rotulo)).toHaveLength(6);
    expect([total(mes, "liquido"), total(mes, "vendas")]).toEqual([9200, 6]);
    expect(mes.quadro.grafico!.pontos.map((x: any) => x.valores[0])).toEqual([2000, 3000, 1500, 1200, 1000, 500]);
    const vend = await abrir("vendedores-situacao");
    expect(["liquido", "vencer", "vencido", "recebido"].map((c) => total(vend, c))).toEqual([9200, 1000, 4500, 3610]);
    expect(vend.quadro.linhas.map((l: any) => l.rotulo)).toEqual(["Sem vendedor", "Bruno Vendas", "Ana Souza", "Carla Lima"]);
    const serv = await abrir("servicos-detalhe"), prod = await abrir("produtos-detalhe");
    expect([total(serv, "liquido"), total(prod, "liquido"), serv.quadro.linhas.length, prod.quadro.linhas.length]).toEqual([4625, 1375, 5, 2]);
    expect(serv.avisos).toEqual([expect.stringMatching(/^2 vendas sem itens ficam fora: R\$\s3\.200,00\.$/)]);
    const cs = await abrir("cliente-servico");
    expect(total(cs, "liquido")).toBe(6000);
    expect(cs.quadro.linhas.find((l: any) => l.rotulo === "Indústria Exemplo")!.filhas!.map((f: any) => [f.rotulo, f.celulas[f.celulas.length - 5]])).toEqual([["Filtro de ar", 1000], ["Manutenção preventiva", 2000]]);
    const pv = await abrir("produtos-vendedor");
    expect(pv.quadro.linhas.map((l: any) => l.rotulo).sort()).toEqual(["Bruno Vendas", "Carla Lima"]);
    // A pílula filtra a tela e vai escrita no arquivo
    const ana = await abrir("vendas-mes", { f_vendedor: "uA" });
    expect(total(ana, "liquido")).toBe(1500);
    expect(tabelaDoMontado(ana).filtros).toContain("Vendedor: Ana Souza");
  });

  it("o CMV: custo médio do estoque pela quantidade; produto sem custo no aviso; sem a permissão do custo, nada dele sai", async () => {
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const total = (r: any, col: string) => r.quadro.total[r.quadro.colunas.findIndex((c: any) => c.id === col)];
    const admin = { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" };
    const antes = await relatorioMontado("e1", modeloPorId("cmv")!, {}, admin, AGORA);
    expect(antes.avisos).toContain("1 produto sem custo no estoque: fora do custo total.");
    await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: "p1", tipo: "ENTRADA", origem: "COMPRA", quantidade: 10, saldoApos: 10, custoUnitario: 80, criadoEm: dia("2026-01-05") } });
    const r = await relatorioMontado("e1", modeloPorId("cmv")!, {}, admin, AGORA);
    expect([total(r, "quantidade"), total(r, "custoMedio"), total(r, "custo")]).toEqual([6, 80, 480]);
    expect(r.avisos.some((a: string) => a.includes("sem custo"))).toBe(false);
    // Contas a receber sem o custo: a receita pedida no endereço não traz a coluna, e o CMV não abre
    const semCusto = montarPermissoes({ financeiro: ["contasReceber"] });
    const s = await relatorioMontado("e1", modeloPorId("cmv")!, { colunas: "custo,custoMedio,quantidade" }, { id: "uA", permissoes: semCusto, role: "OPERADOR" }, AGORA);
    expect(JSON.stringify([s.campos, s.receita, s.quadro])).not.toMatch(/custo/i);
    const { GET } = await import("@/app/api/financeiro/relatorios/consulta/route");
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/consulta/page");
    const req = (q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/consulta?${q}`);
    entrar(semCusto);
    expect((await GET(req("modelo=cmv&formato=csv"))).status).toBe(403);
    await expect(Pagina({ searchParams: Promise.resolve({ modelo: "cmv" }) })).rejects.toThrow("redirect /sem-permissao");
    expect((await GET(req("modelo=produtos-detalhe&formato=csv"))).status).toBe(200);
    entrar();
    expect((await GET(req("modelo=nao-existe&formato=csv"))).status).toBe(404);
    const csv = await GET(req("modelo=vendas-mes&formato=csv&de=2026-01-01&ate=2026-12-31"));
    expect(csv.headers.get("content-disposition")).toContain("total-de-vendas-por-mes-2026.csv");
    expect(await csv.text()).not.toContain("Cliente da outra");
    for (const id of ["vendas-mes", "servicos-detalhe", "produtos-detalhe", "cliente-servico", "produtos-vendedor", "cmv", "vendedores-situacao", "compras-fornecedor", "vencimento-grafico", "categorias-situacao", "centros-situacao", "relacao-lancamentos"]) {
      for (const f of ["pdf", "xlsx"]) expect((await GET(req(`modelo=${id}&formato=${f}`))).status, `${id} ${f}`).toBe(200);
      expect(renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ modelo: id }) })), id).toContain(modeloPorId(id)!.nome.replace(/&/g, "&amp;"));
    }
    sessao.atual = null;
    expect((await GET(req("modelo=vendas-mes"))).status).toBe(401);
    entrar();
  });

  it("a Relação de vendas detalhada: nota, negociação, bruto e desconto; o líquido é o valor da venda", async () => {
    const { relacaoVendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const antes = await relacaoVendasDaEmpresa("e1", {}, {}, AGORA);
    for (const l of antes.linhas as any[]) expect(Math.round((l.bruto - l.desconto) * 100), l.origem).toBe(Math.round(l.valor * 100));
    expect((antes.linhas as any[]).map((l) => l.negociacao)).toEqual(["Avulsa", "Avulsa", "Orçamento", "Avulsa", "Contrato", "Contrato"]);
  });

  it("as páginas e o Exportar: PDF, planilha e CSV; sem o Contas a receber, 403 e sem-permissão", async () => {
    entrar();
    const { default: PaginaClientes } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-clientes/page");
    const { default: PaginaVendedores } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-vendedores/page");
    const h = renderToStaticMarkup(await PaginaClientes({ searchParams: Promise.resolve({ de: "2026-01-01", ate: "2026-12-31" }) }));
    expect(h).toContain("data-relatorio-vendas-clientes=\"maiores\"");
    expect(h).toContain("Indústria Exemplo");
    expect(h).not.toContain("Cliente da outra");
    expect(renderToStaticMarkup(await PaginaClientes({ searchParams: Promise.resolve({ visao: "sem-comprar" }) }))).toContain("Nunca comprou");
    expect(renderToStaticMarkup(await PaginaVendedores({ searchParams: Promise.resolve({ de: "2026-01-01", ate: "2026-12-31" }) }))).toContain("Bruno Vendas");

    const { GET: getClientes } = await import("@/app/api/financeiro/relatorios/vendas-clientes/route");
    const { GET: getVendedores } = await import("@/app/api/financeiro/relatorios/vendas-vendedores/route");
    const req = (rota: string, q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/${rota}?${q}`);

    const csv = await getClientes(req("vendas-clientes", "formato=csv&de=2026-01-01&ate=2026-12-31"));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-disposition")).toContain("vendas-por-cliente-2026.csv");
    const texto = await csv.text();
    expect(texto).toContain("Indústria Exemplo");
    expect(texto).toMatch(/5\.?000,00/);
    expect(texto).not.toContain("Cliente da outra");
    const sem = await getClientes(req("vendas-clientes", "formato=csv&visao=sem-comprar&sem=90"));
    expect(sem.headers.get("content-disposition")).toContain("clientes-sem-comprar-90-dias.csv");
    expect(await sem.text()).toContain("Nunca comprou");
    const csvV = await getVendedores(req("vendas-vendedores", "formato=csv&mes=2026-06"));
    expect(csvV.headers.get("content-disposition")).toContain("vendas-por-vendedor-2026-06.csv");
    expect(await csvV.text()).toContain("Bruno Vendas");
    for (const f of ["pdf", "xlsx"]) {
      expect((await getClientes(req("vendas-clientes", `formato=${f}`))).status).toBe(200);
      expect((await getClientes(req("vendas-clientes", `formato=${f}&visao=sem-comprar`))).status).toBe(200);
      expect((await getVendedores(req("vendas-vendedores", `formato=${f}`))).status).toBe(200);
    }

    const { default: PaginaRelacao } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-relacao/page");
    const { default: PaginaItens } = await import("@/app/(dashboard)/financeiro/relatorios/vendas-itens/page");
    const hr = renderToStaticMarkup(await PaginaRelacao({ searchParams: Promise.resolve({}) }));
    expect(hr).toContain("data-relatorio-relacao-vendas");
    expect(hr).toContain("ORC-001");
    expect(hr).not.toContain("Cliente da outra");
    expect(renderToStaticMarkup(await PaginaItens({ searchParams: Promise.resolve({ tipo: "produto" }) }))).toContain("Filtro de ar");
    const { GET: getRelacao } = await import("@/app/api/financeiro/relatorios/vendas-relacao/route");
    const { GET: getItens } = await import("@/app/api/financeiro/relatorios/vendas-itens/route");
    const csvR = await getRelacao(req("vendas-relacao", "formato=csv&situacao=vencida&vendedor=uA"));
    expect(csvR.headers.get("content-disposition")).toContain("relacao-de-vendas-2026.csv");
    const tR = await csvR.text();
    expect(tR).toContain("FAT-2");
    expect(tR).not.toContain("Contrato 101");
    const csvS = await getItens(req("vendas-itens", "formato=csv&tipo=servico"));
    expect(csvS.headers.get("content-disposition")).toContain("servicos-prestados-2026.csv");
    expect(await csvS.text()).toContain("Manutenção preventiva");
    expect((await getItens(req("vendas-itens", "formato=csv&tipo=produto&mes=2026-06"))).headers.get("content-disposition")).toContain("produtos-vendidos-2026-06.csv");
    for (const f of ["pdf", "xlsx"]) {
      expect((await getRelacao(req("vendas-relacao", `formato=${f}`))).status).toBe(200);
      expect((await getItens(req("vendas-itens", `formato=${f}&tipo=produto`))).status).toBe(200);
    }

    // Só o Contas a pagar: as quatro fecham
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await getClientes(req("vendas-clientes", "formato=csv"))).status).toBe(403);
    expect((await getVendedores(req("vendas-vendedores", "formato=csv"))).status).toBe(403);
    await expect(PaginaClientes({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    await expect(PaginaVendedores({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    expect((await getRelacao(req("vendas-relacao", "formato=csv"))).status).toBe(403);
    expect((await getItens(req("vendas-itens", "formato=csv"))).status).toBe(403);
    await expect(PaginaRelacao({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    await expect(PaginaItens({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    sessao.atual = null;
    expect((await getRelacao(req("vendas-relacao", "formato=csv"))).status).toBe(401);
    expect((await getVendedores(req("vendas-vendedores", "formato=csv"))).status).toBe(401);
    entrar();
  });

  it("linha 730: o desconto fica nos itens a que pertence, no orçamento e na fatura com um contrato e uma OS", async () => {
    // O orçamento com R$ 200 de desconto só nos produtos e R$ 100 de deslocamento: 1.000 + (500 - 200) + 100
    await prisma.orcamento.create({ data: {
      id: "o730", empresaId: "e1", codigo: "ORC-730", tokenPublico: "tok-o730", nome: "Proposta", clienteId: "c2", criadoPorId: "uA", status: "APROVADO",
      descontoProdutos: 200, desconto: 200, totalGeral: 1400,
      servicos: { create: [{ servicoId: "s2", descricao: "Instalação", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }] },
      produtos: { create: [{ produtoId: "p1", descricao: "Filtro", quantidade: 2, valorUnitario: 250, valorTotal: 500 }] },
      despesas: { create: [{ descricao: "Deslocamento", quantidade: 1, valorUnitario: 100, valorTotal: 100 }] },
    } });
    await receber({ cliente: "c2", valor: 1400, comp: "2024-05-10", orcamentoId: "o730" });
    // A fatura do contrato com R$ 100 de desconto (1.000 - 100) e uma OS de 500, sem desconto
    await prisma.contrato.create({ data: {
      id: "k730", empresaId: "e1", clienteId: "c4", numero: "730", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2024-01-01"), valorMensal: 900, descontoTipo: "VALOR", desconto: 100,
      itens: { create: [{ servicoId: "s1", descricao: "Contrato 730 — mensalidade", quantidade: 1, valorUnitario: 1000 }] },
    } });
    await prisma.ordemServico.create({ data: { id: "os730", empresaId: "e1", clienteId: "c4", numero: "OS-730", descricao: "Limpeza", criadoPorId: "uA" } });
    await prisma.medicao.create({ data: {
      id: "m730", empresaId: "e1", clienteId: "c4", contratoId: "k730", numero: "FAT-730", tokenPublico: "tok-m730", mes: 6, ano: 2024, valorTotal: 1500, descontoValor: 100, valorLiquido: 1400,
      itens: { create: [
        { tipo: "SERVICO", servicoId: "s1", descricao: "Contrato 730 — mensalidade", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 },
        { tipo: "SERVICO", descricao: "Limpeza", ordemServicoId: "os730", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 1 },
      ] },
    } });
    await receber({ cliente: "c4", valor: 1400, comp: "2024-06-10", medicaoId: "m730" });

    const { itensVendidosDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const linhas = async (sp: Record<string, string>) => (await itensVendidosDaEmpresa("e1", sp, AGORA)).linhas.map((l) => [l.nome, l.valor]);
    expect(await linhas({ mes: "2024-05" })).toEqual([["Instalação de split", 1000], ["Despesa — Deslocamento", 100]]);
    expect(await linhas({ mes: "2024-05", tipo: "produto" })).toEqual([["Filtro de ar", 300]]);
    expect(await linhas({ mes: "2024-06" })).toEqual([["Manutenção preventiva", 900], ["Limpeza", 500]]);

    // O relatório pronto (e o personalizado, da mesma fonte): bruto, desconto e líquido de cada item
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const abrir = async (id: string, mes: string) => {
      const r: any = await relatorioMontado("e1", modeloPorId(id)!, { mes, colunas: "item,bruto,desconto,liquido" }, { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" }, AGORA);
      const cols = ["bruto", "desconto", "liquido"].map((c) => r.quadro.colunas.findIndex((x: any) => x.id === c));
      return r.quadro.linhas.map((l: any) => cols.map((c) => l.celulas[c]));
    };
    expect(await abrir("produtos-detalhe", "2024-05")).toEqual([[500, 200, 300]]);
    expect((await abrir("servicos-detalhe", "2024-05")).sort((a: number[], b: number[]) => b[2] - a[2])).toEqual([[1000, 0, 1000], [100, 0, 100]]);
    expect((await abrir("servicos-detalhe", "2024-06")).sort((a: number[], b: number[]) => b[2] - a[2])).toEqual([[1000, 100, 900], [500, 0, 500]]);
  });
});
