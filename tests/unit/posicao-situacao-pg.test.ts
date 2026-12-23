/**
 * Frente E, itens 6 e 9 — Posição de contas por cliente/fornecedor, Situação dos contratos e Situação dos orçamentos,
 * Prisma real, PostgreSQL real. Os números conferidos contra os registros gravados (hoje = 21/12/2026):
 *  - posição: o vencido, o a vencer, o em aberto, o baixado (com juros), a perda e o maior atraso de cada cliente e
 *    fornecedor; a baixa parcial; o fornecedor do cadastro, o escrito na conta e o sem fornecedor; cancelada e outra
 *    empresa ficam fora; o mesmo em aberto da Relação de contas no mês; o período; a busca; a permissão de cada lado;
 *  - contratos: as cobranças pela previsão, pela fatura (medição) e pelas parcelas de uma fatura parcelada; a situação
 *    (vencido, em aberto, pago), o filtro e o período;
 *  - orçamentos: cada etapa (com o vencido derivado da validade e o visualizado), a taxa de aprovação, o período e o
 *    "Ver só os próprios";
 *  - as páginas e o Exportar (PDF, planilha, CSV); sem permissão, 403 e sem-permissão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/posicao-situacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_posicao_sit_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Posição de contas e situação dos contratos e orçamentos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

  async function receber(p: { cliente: string; valor: number; venc: string; status?: string; empresaId?: string; valorRecebido?: number; valorPerda?: number; contratoId?: string; medicaoId?: string; lancamentoId?: string }) {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId: p.empresaId ?? "e1", clienteId: p.cliente, numero: `CR-${n}`, descricao: `Cobrança ${n}`, valor: p.valor,
      status: p.status ?? "A_RECEBER", dataVencimento: dia(p.venc), dataCompetencia: dia(p.venc),
      valorRecebido: p.valorRecebido ?? 0, valorPerda: p.valorPerda ?? null,
      contratoId: p.contratoId ?? null, medicaoId: p.medicaoId ?? null, lancamentoId: p.lancamentoId ?? null,
    } });
  }
  const recebimento = (contaReceberId: string, valor: number, data: string, jurosMulta = 0) =>
    prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId, origem: "MANUAL", valor, jurosMulta, data: dia(data), contaBancariaId: "itau", formaPagamento: "PIX" } });
  async function pagar(p: { valor: number; venc: string; fornecedor?: string | null; fornecedorId?: string; status?: string; saldo?: number; valorPago?: number }) {
    n += 1;
    return prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: `CP-${n}`, fornecedor: p.fornecedor ?? "", fornecedorId: p.fornecedorId ?? null, descricao: `Despesa ${n}`,
      valorTotal: p.valor, saldoRestante: p.saldo ?? p.valor, valorPago: p.valorPago ?? 0, status: p.status ?? "PENDENTE",
      dataVencimento: dia(p.venc), dataCompetencia: dia(p.venc),
    } });
  }

  beforeAll(async () => {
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
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno Vendas", email: "bruno@x.com", senha: "x", role: "OPERADOR" },
      { id: "uZ", empresaId: "e2", nome: "Zé", email: "ze@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "22.222.222/0001-22" },
      { id: "c3", empresaId: "e1", nome: "Condomínio Exemplo", cpfCnpj: "44.444.444/0001-44" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "itau", empresaId: "e1", nome: "Banco Exemplo", banco: "341", agencia: "1", conta: "1" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Gases Exemplo" } });

    /* ── Posição: c1 e c2 ── */
    await receber({ cliente: "c1", valor: 1000, venc: "2026-11-10" }); // vencido, 41 dias
    await receber({ cliente: "c1", valor: 2000, venc: "2026-12-21" }); // vence hoje: a vencer
    const parcial = await receber({ cliente: "c1", valor: 3000, venc: "2026-10-05", valorRecebido: 1200 }); // 1.800 vencido
    await recebimento(parcial.id, 1200, "2026-10-06");
    await receber({ cliente: "c1", valor: 900, venc: "2025-12-01" }); // ano passado: 385 dias
    await receber({ cliente: "c1", valor: 9999, venc: "2026-11-10", status: "CANCELADO" });
    await receber({ cliente: "c9", valor: 5555, venc: "2026-11-10", empresaId: "e2" });
    await receber({ cliente: "c2", valor: 500, venc: "2026-12-30" });
    const pago = await receber({ cliente: "c2", valor: 800, venc: "2026-09-01", status: "RECEBIDO", valorRecebido: 800 });
    await recebimento(pago.id, 800, "2026-09-03", 20); // entrou 820
    await receber({ cliente: "c2", valor: 400, venc: "2026-08-01", status: "PERDA", valorPerda: 400 });

    /* ── Contratos (cliente c3) ── */
    await prisma.contrato.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c3", numero: "101", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: dia("2026-01-01") },
      { id: "k2", empresaId: "e1", clienteId: "c3", numero: "102", tipo: "INSTALACAO", status: "ENCERRADO", dataInicio: dia("2026-01-01") },
      { id: "k3", empresaId: "e1", clienteId: "c3", numero: "103", tipo: "MANUTENCAO_COMPLETA", status: "ATIVO", dataInicio: dia("2026-01-01") },
      { id: "k9", empresaId: "e2", clienteId: "c9", numero: "901", tipo: "INSTALACAO", status: "ATIVO", dataInicio: dia("2026-01-01") },
    ] });
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c3", contratoId: "k1", numero: "FAT-1", tokenPublico: "tok-m1" } });
    await receber({ cliente: "c3", valor: 1000, venc: "2026-11-10", medicaoId: "m1" }); // fatura do k1: vencida
    const j3 = await receber({ cliente: "c3", valor: 1000, venc: "2026-10-10", contratoId: "k1", status: "RECEBIDO", valorRecebido: 1000 });
    await recebimento(j3.id, 1000, "2026-10-10");
    await receber({ cliente: "c3", valor: 1000, venc: "2026-12-28", contratoId: "k1", status: "PREVISTO" }); // a faturar
    const lanc = await receber({ cliente: "c3", valor: 600, venc: "2026-11-05", contratoId: "k2", status: "PARCELADO" });
    const l1 = await receber({ cliente: "c3", valor: 300, venc: "2026-11-05", lancamentoId: lanc.id, status: "RECEBIDO", valorRecebido: 300 });
    await recebimento(l1.id, 300, "2026-11-05");
    await receber({ cliente: "c3", valor: 300, venc: "2027-01-05", lancamentoId: lanc.id });
    await receber({ cliente: "c3", valor: 500, venc: "2026-12-30", contratoId: "k3" });
    await receber({ cliente: "c9", valor: 777, venc: "2026-11-10", contratoId: "k9", empresaId: "e2" });

    /* ── Pagar ── */
    await pagar({ valor: 700, venc: "2026-12-01", fornecedor: "Distribuidora Fictícia" }); // vencido
    await pagar({ valor: 300, venc: "2027-01-10", fornecedor: "Distribuidora Fictícia" }); // a vencer
    const semForn = await pagar({ valor: 250, venc: "2026-12-10", status: "PAGO_TOTAL", saldo: 0, valorPago: 250 });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: semForn.id, valor: 250, dataPagamento: dia("2026-12-10"), contaBancariaId: "itau", formaPagamento: "PIX" } });
    const parcialP = await pagar({ valor: 1200, venc: "2026-11-15", fornecedorId: "f1", status: "PAGO_PARCIAL", saldo: 1000, valorPago: 200 });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: parcialP.id, valor: 200, dataPagamento: dia("2026-11-16"), contaBancariaId: "itau", formaPagamento: "PIX" } });
    await pagar({ valor: 8888, venc: "2026-12-01", fornecedor: "Distribuidora Fictícia", status: "CANCELADO" });

    /* ── Orçamentos ── */
    let k = 0;
    const orc = (p: { status: string; total: number; criado: string; validade?: string; visto?: boolean; vendedor?: string; empresaId?: string; cliente?: string }) => {
      k += 1;
      return prisma.orcamento.create({ data: {
        empresaId: p.empresaId ?? "e1", codigo: `ORC-${String(k).padStart(3, "0")}`, tokenPublico: `tok-orc-${k}`, nome: `Proposta ${k}`, clienteId: p.cliente ?? "c1",
        criadoPorId: p.empresaId === "e2" ? "uZ" : "uA", vendedorId: p.vendedor ?? "uA", status: p.status, totalGeral: p.total,
        criadoEm: new Date(`${p.criado}T13:00:00.000Z`), validadeEm: p.validade ? dia(p.validade) : null, visualizadoEm: p.visto ? new Date("2026-12-02T10:00:00Z") : null,
      } });
    };
    await orc({ status: "RASCUNHO", total: 100, criado: "2026-02-01" });
    await orc({ status: "ENVIADO", total: 1000, criado: "2026-03-01", validade: "2027-01-31" });
    await orc({ status: "ENVIADO", total: 2000, criado: "2026-04-01", validade: "2026-12-01" }); // vencido
    await orc({ status: "ENVIADO", total: 500, criado: "2026-05-01", visto: true }); // visualizado
    await orc({ status: "APROVADO", total: 3000, criado: "2026-06-01", vendedor: "uB" });
    await orc({ status: "CONVERTIDA", total: 4000, criado: "2026-07-01", vendedor: "uB" });
    await orc({ status: "REPROVADO", total: 1500, criado: "2026-08-01" });
    await orc({ status: "CANCELADO", total: 700, criado: "2026-09-01" });
    await orc({ status: "APROVADO", total: 9999, criado: "2025-06-01" }); // ano passado
    await orc({ status: "APROVADO", total: 5555, criado: "2026-06-01", empresaId: "e2", cliente: "c9" });
    entrar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const linha = (l: any) => [l.nome, l.contas, l.vencido, l.aVencer, l.emAberto, l.baixado, l.perda, l.maiorAtraso, l.proximo];

  it("posição dos clientes: vencido, a vencer, em aberto, recebido (com juros), perda e o maior atraso; todo o período", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const p = await posicaoDaEmpresa("e1", {}, ["receber", "pagar"], AGORA);
    expect(p.lado).toBe("receber");
    expect(p.periodo.tipo).toBe("todos");
    expect(p.linhas.map(linha)).toEqual([
      ["Indústria Exemplo", 4, 3700, 2000, 5700, 1200, 0, 385, "2026-12-21"],
      ["Condomínio Exemplo", 6, 1000, 1800, 2800, 1300, 0, 41, "2026-12-28"],
      ["Hotel Fictício", 3, 0, 500, 500, 820, 400, null, "2026-12-30"],
    ]);
    expect(p.total).toEqual({ contas: 13, emAbertoQtd: 9, vencido: 4700, aVencer: 4300, emAberto: 9000, baixado: 3320, perda: 400 });
  });

  it("posição: o período pelo vencimento, a busca sem acento e o mesmo em aberto da Relação no mês", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const ano = await posicaoDaEmpresa("e1", { periodo: "ano" }, ["receber"], AGORA);
    expect(ano.linhas.find((l) => l.nome === "Indústria Exemplo")).toMatchObject({ contas: 3, vencido: 2800, emAberto: 4800, maiorAtraso: 77 });
    const busca = await posicaoDaEmpresa("e1", { busca: "condominio" }, ["receber"], AGORA);
    expect(busca.linhas.map((l) => l.nome)).toEqual(["Condomínio Exemplo"]);
    expect(busca.total.emAberto).toBe(2800);

    const { parcelasDaRelacao } = await import("@/lib/financeiro/relacao-contas-server");
    const rel = await parcelasDaRelacao("e1", { mes: "2026-12", filtro: "vencimento", lados: ["receber"] } as any, AGORA);
    const dez = await posicaoDaEmpresa("e1", { mes: "2026-12" }, ["receber"], AGORA);
    expect(dez.total.emAberto).toBe(rel.reduce((s, x) => s + x.aberto, 0) / 100);
    expect(dez.total.emAberto).toBe(4000);
  });

  it("posição dos fornecedores: o do cadastro, o escrito na conta e o sem fornecedor; a baixa parcial", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const p = await posicaoDaEmpresa("e1", { lado: "pagar" }, ["receber", "pagar"], AGORA);
    expect(p.lado).toBe("pagar");
    expect(p.linhas.map(linha)).toEqual([
      ["Distribuidora Fictícia", 2, 700, 300, 1000, 0, 0, 20, "2027-01-10"],
      ["Gases Exemplo", 1, 1000, 0, 1000, 200, 0, 36, null],
      ["Sem fornecedor", 1, 0, 0, 0, 250, 0, null, null],
    ]);
    expect(p.total).toMatchObject({ contas: 4, vencido: 1700, aVencer: 300, emAberto: 2000, baixado: 450 });
    // Só o pagar: o lado da URL que a pessoa não vê cai no que ela vê
    expect((await posicaoDaEmpresa("e1", { lado: "receber" }, ["pagar"], AGORA)).lado).toBe("pagar");
  });

  it("situação dos contratos: previsão, fatura e parcelas; vencido, em aberto e pago; o filtro e o período", async () => {
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    const s = await situacaoContratosDaEmpresa("e1", {}, AGORA);
    expect(s.periodo.tipo).toBe("ano");
    expect(s.linhas.map((l) => [l.numero, l.situacao, l.cobrancas, l.aFaturar, l.aVencer, l.vencido, l.recebido, l.maiorAtraso, l.status, l.cliente])).toEqual([
      ["101", "vencido", 3, 1000, 0, 1000, 1000, 41, "ATIVO", "Condomínio Exemplo"],
      ["103", "aberto", 1, 0, 500, 0, 0, null, "ATIVO", "Condomínio Exemplo"],
      ["102", "pago", 1, 0, 0, 0, 300, null, "ENCERRADO", "Condomínio Exemplo"],
    ]);
    expect(s.porSituacao).toEqual({ vencido: { contratos: 1, valor: 1000 }, aberto: { contratos: 1, valor: 500 }, perda: { contratos: 0, valor: 0 }, pago: { contratos: 1, valor: 300 } });
    expect(s.total).toMatchObject({ cobrancas: 5, aFaturar: 1000, aVencer: 500, vencido: 1000, recebido: 1300 });

    const pagos = await situacaoContratosDaEmpresa("e1", { situacao: "pago" }, AGORA);
    expect(pagos.linhas.map((l) => l.numero)).toEqual(["102"]);
    expect(pagos.total.recebido).toBe(300);
    expect(pagos.porSituacao.vencido.contratos).toBe(1);
    // Todo o período: a 2ª parcela de 2027 deixa o 102 em aberto
    const todos = await situacaoContratosDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect(todos.linhas.map((l) => [l.numero, l.situacao, l.aVencer])).toEqual([["101", "vencido", 0], ["103", "aberto", 500], ["102", "aberto", 300]]);
  });

  it("situação dos contratos: a recorrência, o início, o último pagamento, o líquido e o em aberto de cada um", async () => {
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    const { liquidoDe, emAbertoDe } = await import("@/lib/financeiro/situacao-contratos");
    const s = await situacaoContratosDaEmpresa("e1", {}, AGORA);
    expect(s.linhas.map((l) => [l.numero, l.inicio, l.termino, l.ultimoPagamento, liquidoDe(l), emAbertoDe(l)])).toEqual([
      ["101", "2026-01-01", null, "2026-10-10", 3000, 2000], ["103", "2026-01-01", null, null, 500, 500], ["102", "2026-01-01", null, "2026-11-05", 300, 0],
    ]);
  });

  it("situação por categoria, por centro e o gráfico por vencimento somam as parcelas da Relação de contas, com o a pagar negativo", async () => {
    const { relatorioMontado } = await import("@/lib/relatorios/montado-server");
    const { modeloPorId } = await import("@/lib/relatorios/modelos");
    const { parcelasDaRelacao } = await import("@/lib/financeiro/relacao-contas-server");
    const quem = { id: "uA", permissoes: permissoesTotais(), role: "ADMIN" };
    const rel = await parcelasDaRelacao("e1", { mes: "2026-12", filtro: "vencimento", lados: ["receber", "pagar"] } as any, AGORA);
    const soma = (k: "aberto" | "baixado") => rel.reduce((t, x) => t + (x.lado === "pagar" ? -x[k] : x[k]), 0) / 100;
    for (const id of ["categorias-situacao", "centros-situacao"]) {
      const r = await relatorioMontado("e1", modeloPorId(id)!, { mes: "2026-12" }, quem, AGORA);
      const t = (c: string) => r.quadro.total![r.quadro.colunas.findIndex((x) => x.id === c)];
      expect([t("aberto"), t("baixado")], id).toEqual([soma("aberto"), soma("baixado")]);
    }
    const g = await relatorioMontado("e1", modeloPorId("vencimento-grafico")!, { mes: "2026-12" }, quem, AGORA);
    const t = (c: string) => g.quadro.total![g.quadro.colunas.findIndex((x) => x.id === c)];
    expect([t("receitas"), t("despesas"), t("resultado")]).toEqual([4000, 950, 3050]);
    expect(g.quadro.grafico!.pontos.length).toBe(g.quadro.linhas.length);
    // Quem só vê o receber não recebe o a pagar
    const so = await relatorioMontado("e1", modeloPorId("vencimento-grafico")!, { mes: "2026-12" }, { id: "uB", permissoes: montarPermissoes({ financeiro: ["contasReceber"] }), role: "OPERADOR" }, AGORA);
    expect(JSON.stringify(so.quadro)).not.toContain("Distribuidora");
    expect(so.quadro.total![so.quadro.colunas.findIndex((x) => x.id === "despesas")]).toBe(0);
  });

  it("situação dos orçamentos: cada etapa, a taxa de aprovação, o período e o Ver só os próprios", async () => {
    const { situacaoOrcamentosDaEmpresa } = await import("@/lib/financeiro/situacao-orcamentos-server");
    const s = await situacaoOrcamentosDaEmpresa("e1", { id: "uA", role: "ADMIN" }, {}, AGORA);
    expect(s.etapas.map((e) => [e.etapa, e.quantidade, e.valor, e.percentual])).toEqual([
      ["RASCUNHO", 1, 100, 12.5], ["ENVIADO", 1, 1000, 12.5], ["VISUALIZADO", 1, 500, 12.5], ["APROVADO", 1, 3000, 12.5],
      ["RECUSADO", 1, 1500, 12.5], ["EXPIRADO", 1, 2000, 12.5], ["CANCELADO", 1, 700, 12.5], ["CONVERTIDO", 1, 4000, 12.5],
    ]);
    expect(s.total).toEqual({ quantidade: 8, valor: 12800 });
    expect(s.aprovacao).toEqual({ quantidade: 50, valor: 66.7 });
    expect(s.orcamentos.map((o) => o.codigo)).toEqual(["ORC-008", "ORC-007", "ORC-006", "ORC-005", "ORC-004", "ORC-003", "ORC-002", "ORC-001"]);
    expect(s.orcamentos.find((o) => o.codigo === "ORC-005")).toMatchObject({ vendedor: "Bruno Vendas", cliente: "Indústria Exemplo", criadoEm: "2026-06-01" });

    const vencidos = await situacaoOrcamentosDaEmpresa("e1", { id: "uA", role: "ADMIN" }, { etapa: "EXPIRADO" }, AGORA);
    expect(vencidos.orcamentos.map((o) => [o.codigo, o.validade])).toEqual([["ORC-003", "2026-12-01"]]);
    expect(vencidos.total.quantidade).toBe(8);
    const todos = await situacaoOrcamentosDaEmpresa("e1", { id: "uA", role: "ADMIN" }, { periodo: "todos" }, AGORA);
    expect(todos.total).toEqual({ quantidade: 9, valor: 22799 });

    const proprios = montarPermissoes({ orcamentos: ["visualizar", "verSoProprios"] });
    const doBruno = await situacaoOrcamentosDaEmpresa("e1", { id: "uB", role: "OPERADOR", permissoes: proprios }, {}, AGORA);
    expect(doBruno.orcamentos.map((o) => o.codigo)).toEqual(["ORC-006", "ORC-005"]);
    expect(doBruno.aprovacao).toEqual({ quantidade: 100, valor: 100 });
  });

  it("as páginas e o Exportar: PDF, planilha e CSV; 403 e sem-permissão sem a permissão de cada um", async () => {
    entrar();
    const { default: PaginaPosicao } = await import("@/app/(dashboard)/financeiro/relatorios/posicao-contas/page");
    const { default: PaginaContratos } = await import("@/app/(dashboard)/financeiro/relatorios/situacao-contratos/page");
    const { default: PaginaOrcamentos } = await import("@/app/(dashboard)/financeiro/relatorios/situacao-orcamentos/page");
    const h = renderToStaticMarkup(await PaginaPosicao({ searchParams: Promise.resolve({}) }));
    expect(h).toContain("data-relatorio-posicao=\"receber\"");
    expect(h).toContain("Condomínio Exemplo");
    expect(renderToStaticMarkup(await PaginaContratos({ searchParams: Promise.resolve({ periodo: "todos" }) }))).toContain("Contrato 101");
    expect(renderToStaticMarkup(await PaginaOrcamentos({ searchParams: Promise.resolve({ periodo: "todos" }) }))).toContain("ORC-005");

    const { GET: getPosicao } = await import("@/app/api/financeiro/relatorios/posicao-contas/route");
    const { GET: getContratos } = await import("@/app/api/financeiro/relatorios/situacao-contratos/route");
    const { GET: getOrcamentos } = await import("@/app/api/financeiro/relatorios/situacao-orcamentos/route");
    const req = (rota: string, q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/${rota}?${q}`);

    const csv = await getPosicao(req("posicao-contas", "formato=csv&lado=pagar"));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-disposition")).toContain("posicao-fornecedores.csv");
    const texto = await csv.text();
    expect(texto).toContain("Gases Exemplo");
    expect(texto).toMatch(/1\.?000,00/);
    const csvC = await getContratos(req("situacao-contratos", "formato=csv&periodo=ano&ref=2026-01-01"));
    expect(csvC.headers.get("content-disposition")).toContain("situacao-contratos-2026.csv");
    expect(await csvC.text()).toContain("Contrato 101");
    const csvO = await getOrcamentos(req("situacao-orcamentos", "formato=csv&de=2026-01-01&ate=2026-12-31"));
    expect(csvO.headers.get("content-disposition")).toContain("situacao-orcamentos-2026.csv");
    expect(await csvO.text()).toContain("Taxa de aprovação");
    for (const f of ["pdf", "xlsx"]) {
      expect((await getPosicao(req("posicao-contas", `formato=${f}`))).status).toBe(200);
      expect((await getContratos(req("situacao-contratos", `formato=${f}`))).status).toBe(200);
      expect((await getOrcamentos(req("situacao-orcamentos", `formato=${f}`))).status).toBe(200);
    }

    // Só os Orçamentos: posição e contratos fecham; orçamentos abre
    entrar(montarPermissoes({ orcamentos: ["visualizar"] }));
    expect((await getPosicao(req("posicao-contas", "formato=csv"))).status).toBe(403);
    expect((await getContratos(req("situacao-contratos", "formato=csv"))).status).toBe(403);
    expect((await getOrcamentos(req("situacao-orcamentos", "formato=csv"))).status).toBe(200);
    await expect(PaginaPosicao({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    await expect(PaginaContratos({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    // Só o Contas a pagar: a posição só dos fornecedores; os contratos e os orçamentos fecham
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect(renderToStaticMarkup(await PaginaPosicao({ searchParams: Promise.resolve({ lado: "receber" }) }))).toContain("data-relatorio-posicao=\"pagar\"");
    expect((await getContratos(req("situacao-contratos", "formato=csv"))).status).toBe(403);
    expect((await getOrcamentos(req("situacao-orcamentos", "formato=csv"))).status).toBe(403);
    await expect(PaginaOrcamentos({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    entrar();
  });
});
