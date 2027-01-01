/**
 * Relatórios, item 2 (21/12) — Margem por OS, obra e contrato, Prisma real, PostgreSQL real. Os números conferidos
 * contra os registros gravados (as contas à mão no comentário de cada valor):
 *  - a receita da fatura vai às OS dos itens na proporção de cada item, com a retenção na fonte somada de volta; a
 *    conta do orçamento vai à OS que ele gerou; a obra e o contrato levam a conta inteira quando ela é deles;
 *  - o material pelo custo médio da hora da saída (com o estorno), as horas × o custo por hora, a despesa
 *    de campo aprovada (a de Material no material), a nota de compra fora do estoque e a conta a pagar da obra;
 *  - cancelada, pendente, da nota, de outro mês e de outra empresa ficam de fora; o mês a mês e o item escolhido;
 *  - o Exportar (PDF, planilha e CSV) sai pela rota com a permissão do Fluxo de caixa; sem ela, 403.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/margem-pg
 */
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_margem_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const AGORA = new Date("2026-12-21T15:00:00.000Z");
const MARCO = { mes: "2026-03" };

describe.skipIf(!URL_PG)("Margem por OS, obra e contrato (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);

  async function receber(p: { valor: number; dia: string; empresaId?: string; status?: string; extra?: Record<string, unknown> }) {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId: p.empresaId ?? "e1", clienteId: p.empresaId === "e2" ? "c9" : "c1", numero: `CR-${n}`, descricao: `Receita ${n}`, valor: p.valor,
      status: p.status ?? "A_RECEBER", dataCompetencia: dia(p.dia), dataVencimento: dia(p.dia), ...p.extra,
    } });
  }
  const saida = (refId: string, quantidade: number, data: string, empresaId = "e1") => prisma.movimentacaoEstoque.create({ data: {
    empresaId, produtoId: empresaId === "e1" ? "tubo" : "tubo2", tipo: "SAIDA", origem: "OS", refId, quantidade, saldoApos: 0, data: new Date(data),
  } });
  const despesa = (osId: string, valor: number, categoria: string, status: string, d: string) => {
    n += 1;
    return prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "rita", usuarioId: "uA", ordemServicoId: osId, categoria, valor, data: new Date(`${d}T00:00:00Z`), pagamento: "EMPRESA", status, clientId: `d${n}` } });
  };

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
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Shopping Exemplo Ltda", nomeFantasia: "Shopping Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "22.222.222/0001-22" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Fictícia" } });
    // Rita: PJ, R$ 4.400,00 por mês, 220 h → R$ 20,00 por hora
    await prisma.tecnico.create({ data: { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001", salario: 4400 } });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "rita", regime: "PJ", horasMes: 220 } });
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 10, nome: "Tubo de cobre (fictício)", unidade: "m" },
      { id: "tubo2", empresaId: "e2", codigo: 10, nome: "Tubo da outra", unidade: "m" },
    ] });
    // As compras do tubo: 100 a R$ 12,00 em janeiro e 50 a R$ 15,00 em 15/03; médio (1.200 + 750) ÷ 150 = R$ 13,00
    await prisma.movimentacaoEstoque.createMany({ data: [
      { empresaId: "e1", produtoId: "tubo", tipo: "ENTRADA", origem: "COMPRA", quantidade: 100, saldoApos: 100, custoUnitario: 12, data: new Date("2026-01-10T13:00:00Z") },
      { empresaId: "e1", produtoId: "tubo", tipo: "ENTRADA", origem: "COMPRA", quantidade: 50, saldoApos: 150, custoUnitario: 15, data: new Date("2026-03-15T13:00:00Z") },
    ] });

    // A obra, o contrato e as OS: OS-1 na obra; OS-2 do contrato; OS-3 do orçamento; OS-9 da outra empresa
    await prisma.projeto.create({ data: { id: "obra1", empresaId: "e1", numero: "OBR-001", titulo: "Retrofit da praça (fictício)", clienteId: "c1" } });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c2", numero: "CT-0007", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01"), valorMensal: 3000 } });
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", codigo: "ORC-0001", nome: "Troca do compressor", clienteId: "c2", criadoPorId: "uA", tokenPublico: "tok-orc1", status: "APROVADO", totalGeral: 2500 } });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Retrofit (fictício)" },
      { id: "os2", empresaId: "e1", numero: "OS-0002", clienteId: "c2", criadoPorId: "uA", descricao: "Preventiva (fictícia)", contratoId: "ct1" },
      { id: "os3", empresaId: "e1", numero: "OS-0003", clienteId: "c2", criadoPorId: "uA", descricao: "Compressor (fictício)", orcamentoOrigemId: "orc1" },
      { id: "os9", empresaId: "e2", numero: "OS-0001", clienteId: "c9", criadoPorId: "uB", descricao: "Da outra" },
    ] });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "obra1", ordemServicoId: "os1", origem: "VINCULADA" } });

    // RECEITA. Fatura MED-1 (sem contrato): OS-1 6.000 + OS-2 4.000, ISS retido 5% (500): a conta é de 9.500
    const { calcularRetencoes, camposDaMedicao } = await import("@/lib/financeiro/retencoes");
    const ret = { iss: 5 };
    const r = calcularRetencoes(10000, ret);
    expect(r.total).toBe(500);
    await prisma.medicao.create({ data: {
      id: "med1", empresaId: "e1", clienteId: "c1", numero: "MED-0001", tipo: "ADICIONAL", status: "APROVADA", valorTotal: 10000, valorLiquido: 10000, tokenPublico: "t-1",
      ...camposDaMedicao(ret), valorRetencoes: r.total,
      itens: { create: [
        { ordemServicoId: "os1", descricao: "OS-0001", quantidade: 1, valorUnitario: 6000, valorTotal: 6000 },
        { ordemServicoId: "os2", descricao: "OS-0002", quantidade: 1, valorUnitario: 4000, valorTotal: 4000 },
      ] },
    } });
    await receber({ valor: 9500, dia: "2026-03-10", extra: { medicaoId: "med1" } });
    // A mensalidade do contrato (fatura com o contrato, item sem OS): 3.000 em março
    await prisma.medicao.create({ data: {
      id: "med2", empresaId: "e1", clienteId: "c2", contratoId: "ct1", numero: "MED-0002", status: "APROVADA", valorTotal: 3000, valorLiquido: 3000, tokenPublico: "t-2",
      itens: { create: [{ descricao: "Mensalidade", quantidade: 1, valorUnitario: 3000, valorTotal: 3000 }] },
    } });
    await receber({ valor: 3000, dia: "2026-03-05", extra: { clienteId: "c2", medicaoId: "med2", contratoId: "ct1", refAno: 2026, refMes: 3 } });
    // O orçamento cobrado direto (sem fatura): 2.500 para a OS-3
    await receber({ valor: 2500, dia: "2026-03-20", extra: { clienteId: "c2", orcamentoId: "orc1" } });
    // A entrada da obra (a conta com a obra): 20.000 em fevereiro
    await receber({ valor: 20000, dia: "2026-02-20", extra: { projetoId: "obra1" } });
    // Fora: cancelada, outra empresa
    await receber({ valor: 7777, dia: "2026-03-11", status: "CANCELADO", extra: { orcamentoId: "orc1" } });
    await receber({ valor: 5555, dia: "2026-03-11", empresaId: "e2" });

    // CUSTOS. OS-1: 10 m em 05/03 (R$ 12) = 120, 4 m em 20/03 (médio R$ 13) = 52, estorno de 1 m em 21/03 = −13 → 159
    await saida("os1", -10, "2026-03-05T13:00:00Z");
    await saida("os1", -4, "2026-03-20T13:00:00Z");
    await saida("os1", 1, "2026-03-21T13:00:00Z");
    // OS-2: 2 m em fevereiro (R$ 12) = 24. A saída da outra empresa não entra
    await saida("os2", -2, "2026-02-10T13:00:00Z");
    await saida("os9", -50, "2026-03-05T13:00:00Z", "e2");
    // Horas: OS-1 08:00–17:00 (Brasília) com 1 h de pausa = 8 h × 20 = 160; OS-2 4 h × 20 = 80; a cancelada não
    const a1 = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os1", titulo: "Execução", status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2026-03-06T11:00:00Z"), concluidaEm: new Date("2026-03-06T20:00:00Z") } });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: a1.id, inicio: new Date("2026-03-06T15:00:00Z"), fim: new Date("2026-03-06T16:00:00Z"), motivo: "Almoço", clientId: "p1" } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os2", titulo: "Preventiva", status: "CONCLUIDA", tecnicoId: "rita", iniciadaEm: new Date("2026-03-09T11:00:00Z"), concluidaEm: new Date("2026-03-09T15:00:00Z") } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "os2", titulo: "Cancelada", status: "CANCELADA", tecnicoId: "rita", iniciadaEm: new Date("2026-03-10T11:00:00Z"), concluidaEm: new Date("2026-03-10T20:00:00Z") } });
    // Despesas de campo: combustível 85,40 (OS-1); material comprado em campo 40,00 (OS-2, vai ao material); pendente não
    await despesa("os1", 85.4, "COMBUSTIVEL", "APROVADA", "2026-03-06");
    await despesa("os2", 40, "MATERIAL", "APROVADA", "2026-03-09");
    await despesa("os1", 100, "PEDAGIO", "PENDENTE", "2026-03-06");
    // Obra: o frete da nota (sem produto, não passou pelo estoque) 300,00; o içamento (conta a pagar) 4.800,00; a conta
    // da nota com a obra gravada não entra (a nota já conta); a cancelada também não
    const nota = await prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: "35260300000000000000550010000000011000000011", numero: "1", serie: "1", dataEmissao: dia("2026-03-08"), valorTotal: 300,
      status: "LANCADA", xml: "<nfe/>", emitenteNome: "Distribuidora Fictícia", emitenteCnpj: "11111111000191",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "FRT", descricaoFornecedor: "FRETE", unidade: "vb", quantidade: 1, valorUnitario: 300, valorTotal: 300, projetoId: "obra1" }] },
    } });
    const cp = (valor: number, extra: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: `CP-${++n}`, fornecedor: "Distribuidora Fictícia", descricao: "Obra", valorTotal: valor, saldoRestante: valor, status: "PENDENTE",
      projetoId: "obra1", dataCompetencia: dia("2026-03-12"), dataVencimento: dia("2026-03-12"), ...extra,
    } });
    await cp(4800);
    await cp(300, { notaCompraId: nota.id });
    await cp(900, { status: "CANCELADO" });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const valores = (l: any) => [l.receita, l.material, l.maoDeObra, l.despesaCampo, l.terceiros, l.custo, l.lucro, l.margem];

  it("por OS: a fatura dividida pelos itens (com a retenção), o orçamento na OS dele e cada custo", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", MARCO, AGORA);
    expect(m.visao).toBe("os");
    expect(m.periodo.rotulo).toMatch(/março de 2026/i);
    expect(m.linhas.map((l: any) => [l.rotulo, l.detalhe, l.href])).toEqual([
      ["OS-0001", "Shopping Exemplo", "/ordens/os1"], ["OS-0002", "Hospital Exemplo", "/ordens/os2"], ["OS-0003", "Hospital Exemplo", "/ordens/os3"],
    ]);
    //                                    receita material  MO  campo terc. custo   lucro    margem
    expect(valores(m.linhas[0])).toEqual([6000, 159, 160, 85.4, 0, 404.4, 5595.6, 93.3]);
    expect(valores(m.linhas[1])).toEqual([4000, 40, 80, 0, 0, 120, 3880, 97]);
    expect(valores(m.linhas[2])).toEqual([2500, 0, 0, 0, 0, 0, 2500, 100]);
    expect(valores(m.total)).toEqual([12500, 199, 240, 85.4, 0, 524.4, 11975.6, 95.8]);
  });

  it("por obra: a conta da obra inteira, a parte das OS dela, a nota fora do estoque e os terceiros", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { ...MARCO, visao: "obra" }, AGORA);
    expect(m.linhas.map((l: any) => [l.rotulo, l.detalhe])).toEqual([["OBR-001 · Retrofit da praça (fictício)", "Shopping Exemplo"]]);
    // material 159 (estoque) + 300 (nota); terceiros 4.800 (só o içamento)
    expect(valores(m.linhas[0])).toEqual([6000, 459, 160, 85.4, 4800, 5504.4, 495.6, 8.3]);
    // No ano: + a entrada de fevereiro (20.000), mês a mês
    const ano = await margemDaEmpresa("e1", { visao: "obra" }, AGORA);
    expect(ano.periodo.rotulo).toBe("2026");
    expect(valores(ano.linhas[0])).toEqual([26000, 459, 160, 85.4, 4800, 5504.4, 20495.6, 78.8]);
    expect(ano.meses).toHaveLength(12);
    expect(ano.meses.filter((x: any) => x.receita || x.custo).map((x: any) => [x.rotulo, x.receita, x.custo, x.lucro, x.margem]))
      .toEqual([["fev/2026", 20000, 0, 20000, 100], ["mar/2026", 6000, 5504.4, 495.6, 8.3]]);
  });

  it("por contrato: a mensalidade inteira, a parte das OS do contrato e o custo delas; o item escolhido", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { ...MARCO, visao: "contrato" }, AGORA);
    expect(m.linhas.map((l: any) => [l.rotulo, l.detalhe, l.href])).toEqual([["CT-0007", "Hospital Exemplo", "/contratos/ct1"]]);
    expect(valores(m.linhas[0])).toEqual([7000, 40, 80, 0, 0, 120, 6880, 98.3]);
    // De janeiro a março: + os 2 m de fevereiro (24); o item escolhido mostra só o mês a mês dele
    const tri = await margemDaEmpresa("e1", { de: "2026-01-01", ate: "2026-03-31", visao: "contrato", item: "ct1" }, AGORA);
    expect(tri.item).toMatchObject({ id: "ct1", rotulo: "CT-0007" });
    expect(tri.meses.map((x: any) => [x.mes, x.receita, x.material, x.custo, x.lucro])).toEqual([
      ["2026-01", 0, 0, 0, 0], ["2026-02", 0, 24, 24, -24], ["2026-03", 7000, 40, 120, 6880],
    ]);
    expect(tri.meses[1].margem).toBeNull();
    // Item que não é da visão (ou de outra empresa) é ignorado
    const outro = await margemDaEmpresa("e1", { ...MARCO, visao: "contrato", item: "os1" }, AGORA);
    expect(outro.item).toBeNull();
  });

  it("por cliente: a conta inteira no cliente dela, com a mensalidade, e os custos das OS e das obras dele", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { ...MARCO, visao: "cliente" }, AGORA);
    expect(m.linhas.map((l: any) => [l.rotulo, l.href])).toEqual([["Shopping Exemplo", "/clientes/c1"], ["Hospital Exemplo", "/clientes/c2"]]);
    // Shopping: a fatura de 10.000 (9.500 + 500 retidos); a OS-1 (159 + 160 + 85,40) e a obra (300 da nota + 4.800)
    expect(valores(m.linhas[0])).toEqual([10000, 459, 160, 85.4, 4800, 5504.4, 4495.6, 45]);
    // Hospital: a mensalidade de 3.000 e o orçamento de 2.500; a OS-2 (40 + 80)
    expect(valores(m.linhas[1])).toEqual([5500, 40, 80, 0, 0, 120, 5380, 97.8]);
    // A receita de todos os clientes é a da DRE mais o retido
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const c = await competenciaDaEmpresa("e1", { de: "2026-03-01", ate: "2026-03-31" }, AGORA);
    expect(m.total.receita).toBe(c.todas.filter((l: any) => l.lista === "receber").reduce((s: number, l: any) => s + l.valor, 0) + 500);
  });

  it("por técnico: a OS dividida pelas horas; o total é o da visão por OS; sem Custo de pessoal, abre por OS", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { ...MARCO, visao: "tecnico" }, AGORA, undefined, true);
    expect(m.linhas.map((l: any) => [l.rotulo, l.href])).toEqual([["Rita Campos (fictícia)", "/colaboradores/rita"], ["Sem técnico", ""]]);
    expect(valores(m.linhas[0])).toEqual([10000, 199, 240, 85.4, 0, 524.4, 9475.6, 94.8]);
    expect(valores(m.linhas[1])).toEqual([2500, 0, 0, 0, 0, 0, 2500, 100]);
    const os = await margemDaEmpresa("e1", MARCO, AGORA);
    expect(m.total).toEqual(os.total);
    expect((await margemDaEmpresa("e1", { ...MARCO, visao: "tecnico" }, AGORA)).visao).toBe("os");
  });

  it("só a empresa: a outra não vê nada da primeira", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e2", MARCO, AGORA);
    // A OS da outra tem só a saída de estoque sem custo de compra (sem entrada): zero, fica fora
    expect(m.linhas).toEqual([]);
    expect(m.total.receita).toBe(0);
  });

  it("Exportar pela rota: PDF, planilha e CSV; sem a permissão do Fluxo de caixa, 403", async () => {
    // "Este ano" é o ano dos dados do teste (2026): com o relógio real, falharia a partir de janeiro
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    onTestFinished(() => { vi.useRealTimers(); });
    const { GET } = await import("@/app/api/financeiro/relatorios/margem/route");
    const url = (q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/margem?${q}`);
    const pdf = await GET(url("formato=pdf&mes=2026-03"));
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toContain("inline");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const xlsx = await GET(url("formato=xlsx&visao=obra&periodo=ano"));
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-disposition")).toContain("margem-por-obra-2026.xlsx");
    const { lerPlanilha } = await import("@/lib/folha/planilha");
    const texto = JSON.stringify(lerPlanilha(Buffer.from(await xlsx.arrayBuffer()), "x.xlsx"));
    expect(texto).toContain("OBR-001");
    expect(texto).toContain("20495.6");

    const csv = await GET(url("formato=csv&mes=2026-03"));
    const corpo = await csv.text();
    expect(corpo).toContain("OS-0001;Shopping Exemplo;6000,00;-159,00;-160,00;-85,40;0,00;-404,40;5595,60;93,3");
    expect(corpo).toContain("mar/2026;12500,00;-199,00;-240,00;-85,40;0,00;-524,40;11975,60;95,8");

    // Por técnico: com Custo de pessoal sai a visão; só com o Fluxo de caixa, a por OS, sem o custo de ninguém
    expect(await (await GET(url("formato=csv&mes=2026-03&visao=tecnico"))).text()).toContain("Rita Campos (fictícia);10000,00;-199,00;-240,00;-85,40;0,00;-524,40;9475,60;94,8");
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }), "USUARIO");
    const semCusto = await (await GET(url("formato=csv&mes=2026-03&visao=tecnico"))).text();
    expect([semCusto.includes("Rita"), semCusto.includes("OS-0001")]).toEqual([false, true]);

    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "USUARIO");
    expect((await GET(url("formato=pdf"))).status).toBe(403);
    logar();
  });
  it("a fatura dividida entre OS fecha em centavos com a conta: 100,00 em 3 itens iguais = 33,34 + 33,33 + 33,33", async () => {
    // Varredura 22/12: cada parte era arredondada sozinha (33,33 × 3 = 99,99), e o Por OS não batia com a conta e a DRE
    await prisma.medicao.create({ data: {
      id: "med3", empresaId: "e1", clienteId: "c1", numero: "MED-0003", tipo: "ADICIONAL", status: "APROVADA", valorTotal: 3, valorLiquido: 3, tokenPublico: "t-3",
      itens: { create: ["os1", "os2", "os3"].map((os) => ({ ordemServicoId: os, descricao: os, quantidade: 1, valorUnitario: 1, valorTotal: 1 })) },
    } });
    await receber({ valor: 100, dia: "2026-04-10", extra: { medicaoId: "med3" } });
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { mes: "2026-04" }, AGORA);
    expect(m.linhas.map((l: any) => l.receita).sort()).toEqual([33.33, 33.33, 33.34]);
    expect(m.total.receita).toBe(100);
  });

  it("o material de campo cobrado do contrato: a receita da fatura vai à OS do item (a linha não aponta para a OS)", async () => {
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: "os2", tipo: "PRODUTO", produtoId: "tubo", descricao: "Tubo", quantidade: 2, valorUnitario: 40, valorTotal: 80 } });
    await prisma.medicao.create({ data: {
      id: "med4", empresaId: "e1", clienteId: "c2", numero: "MED-0004", tipo: "ADICIONAL", avulsa: true, status: "APROVADA", valorTotal: 80, valorLiquido: 80, tokenPublico: "t-4",
      itens: { create: [{ osItemId: item.id, tipo: "PRODUTO", descricao: "Tubo", quantidade: 2, valorUnitario: 40, valorTotal: 80 }] },
    } });
    await receber({ valor: 80, dia: "2026-05-10", extra: { medicaoId: "med4" } });
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const porOs = await margemDaEmpresa("e1", { mes: "2026-05" }, AGORA);
    expect(porOs.linhas.map((l: any) => [l.id, l.receita])).toEqual([["os2", 80]]);
    const porContrato = await margemDaEmpresa("e1", { mes: "2026-05", visao: "contrato" }, AGORA);
    expect(porContrato.linhas.map((l: any) => [l.id, l.receita])).toEqual([["ct1", 80]]);
  });

  it("a conta da despesa de campo paga pela empresa não leva obra: com a obra gravada, não conta de novo em Terceiros", async () => {
    // Varredura 22/12: a despesa (85,40) já entra pela OS da obra; a conta dela com a obra somava mais 85,40
    const d = await prisma.despesaCampo.findFirst({ where: { empresaId: "e1", ordemServicoId: "os1", categoria: "COMBUSTIVEL" } });
    const conta = await prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: "CP-DESP", fornecedor: "Rita Campos (fictícia)", descricao: "Combustível OS-0001", valorTotal: 85.4, saldoRestante: 0, valorPago: 85.4,
      status: "PAGO_TOTAL", projetoId: "obra1", dataCompetencia: dia("2026-03-06"), dataVencimento: dia("2026-03-06"),
    } });
    await prisma.despesaCampo.update({ where: { id: d.id }, data: { contaPagarId: conta.id } });
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { ...MARCO, visao: "obra" }, AGORA);
    expect(valores(m.linhas[0])).toEqual([6000, 459, 160, 85.4, 4800, 5504.4, 495.6, 8.3]);
    // e a tela da conta não deixa gravar a obra nela
    const { obraParaGravar } = await import("@/lib/projetos/conta-obra-server");
    const comDespesa = await prisma.contaPagar.findUnique({ where: { id: conta.id }, include: { despesaCampo: { select: { id: true } } } });
    await expect(obraParaGravar("obra1", "e1", { ...comDespesa, projetoId: null })).rejects.toThrow(/despesa de campo/);
    await prisma.despesaCampo.update({ where: { id: d.id }, data: { contaPagarId: null } });
    await prisma.contaPagar.delete({ where: { id: conta.id } });
  });

  it("linha 730: o desconto do contrato não sai da OS cobrada na mesma fatura", async () => {
    await prisma.contrato.create({ data: {
      id: "ct730", empresaId: "e1", clienteId: "c1", numero: "730", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01"), valorMensal: 900, descontoTipo: "VALOR", desconto: 100,
      itens: { create: [{ descricao: "Contrato 730 — mensalidade", quantidade: 1, valorUnitario: 1000 }] },
    } });
    await prisma.medicao.create({ data: {
      id: "med730", empresaId: "e1", clienteId: "c1", contratoId: "ct730", numero: "MED-0730", status: "APROVADA", mes: 6, ano: 2026, valorTotal: 1500, descontoValor: 100, valorLiquido: 1400, tokenPublico: "t-730",
      itens: { create: [
        { descricao: "Contrato 730 — mensalidade", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 },
        { descricao: "Limpeza", ordemServicoId: "os1", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 1 },
      ] },
    } });
    await receber({ valor: 1400, dia: "2026-06-10", extra: { medicaoId: "med730" } });
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const m = await margemDaEmpresa("e1", { mes: "2026-06" }, AGORA);
    expect(m.linhas.map((l: any) => [l.id, l.receita])).toEqual([["os1", 500]]);
  });
});
