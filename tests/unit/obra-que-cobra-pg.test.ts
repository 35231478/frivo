/**
 * O orçamento que virou obra: a mesma venda não é cobrada pelos dois lados (PostgreSQL real, rotas reais). Dados fictícios.
 *  - a obra já lançou contas: o "A faturar" desconta o que ela lançou, e o Faturar do orçamento, o da OS gerada e o
 *    Faturar o mês recusam; a obra que mede cobra desde o plano, mesmo sem conta;
 *  - o orçamento já faturado: o plano da obra só lança o que falta faturar;
 *  - conta cancelada e obra sem plano não mudam nada; a obra inativa ou cancelada com conta viva continua cobrando;
 *  - cancelar o orçamento, gerar contrato dele e a fatura única do cliente também conhecem a obra.
 *
 *   PG_TESTE_URL=postgresql://… npx vitest run tests/unit/obra-que-cobra-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_obra_cobra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: "uA", name: "Ana (fictícia)", email: "ana@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } })),
}));

async function chamar(rota: string, metodo: string, id: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const semNbsp = (s: string) => s.replace(/\u00a0/g, " ");

describe.skipIf(!URL_PG)("O orçamento que virou obra (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  let orc: string, obra: string, os: string;

  const faturarOrc = (corpo?: unknown) => chamar("orcamentos/[id]/faturar", "POST", orc, corpo);
  const plano = (p: string, valores: [string, number][]) => chamar("projetos/[id]/plano-recebimento", "PUT", obra, {
    plano: p, faturamento: "SERVICO", linhas: valores.map(([vencimento, valor], i) => ({ tipo: i ? "PARCELA" : "ENTRADA", vencimento, valor })),
  });
  const aFaturar = async () => (await import("@/lib/financeiro/a-faturar")).totalAFaturar("e1");
  const naFila = async () => (await import("@/lib/os/a-faturar-server")).idsAFaturar("e1", { id: "uA", role: "ADMIN", permissoes: permissoesTotais() } as any);
  const doMes = async () => {
    const { partesBR } = await import("@/lib/fuso");
    const p = partesBR(new Date());
    const r = await (await import("@/lib/faturamento/faturar-mes-server")).aFaturarDoMes("e1", { ano: p.ano, mes: p.mes + 1 });
    return JSON.stringify(r);
  };
  const contasVivas = () => prisma.contaReceber.aggregate({ where: { status: { not: "CANCELADO" }, excluidaEm: null, lancamentoId: null }, _sum: { valor: true } }).then((a: any) => Number(a._sum.valor ?? 0));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04252011000110", email: "e@x.exemplo" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false, conferenciaDesde: new Date("2026-01-01T00:00:00Z") } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.medicao.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.orcamento.deleteMany({});
    n++;
    orc = (await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-${n}`, nome: "Climatização da sede", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${n}`, totalGeral: 10000, totalServicos: 10000,
      servicos: { create: [{ descricao: "Instalação", quantidade: 1, valorUnitario: 10000, valorTotal: 10000, ordem: 0 }] },
    } })).id;
    os = (await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL", descricao: "Instalação", dataConclusao: new Date(), orcamentoOrigemId: orc,
      itensOrcamento: { create: [{ tipo: "SERVICO", descricao: "Instalação", quantidade: 1, valorUnitario: 10000, valorTotal: 10000, executado: true, ordem: 0 }] },
    } })).id;
    obra = (await prisma.projeto.create({ data: { empresaId: "e1", numero: `OBR-${n}`, titulo: "Sede", clienteId: "c1", criadoPorId: "uA", situacao: "APROVADO", valorFechado: 10000, orcamentoId: orc } })).id;
  });

  it("sem plano na obra, o orçamento continua como sempre: a faturar, na fila e fatura", async () => {
    expect(await aFaturar()).toEqual({ valor: 10000, quantidade: 1 });
    expect(await naFila()).toEqual([os]);
    expect((await faturarOrc()).status).toBeLessThan(300);
    expect(await contasVivas()).toBe(10000);
  });

  it("a obra já lançou tudo: nada a faturar; o orçamento, a OS e o Faturar o mês recusam", async () => {
    expect((await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000], ["2027-02-10", 6000]])).status).toBe(200);
    expect(await aFaturar()).toEqual({ valor: 0, quantidade: 0 });
    expect(await naFila()).toEqual([]);
    const r = await faturarOrc();
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(`Este orçamento é cobrado pela obra OBR-${n}: fature pelas medições ou pelo plano de recebimento dela.`);
    expect((await faturarOrc({ parcial: { tipo: "VALOR", valor: 100 } })).status).toBeGreaterThanOrEqual(400);
    expect((await chamar("ordens/[id]/faturar", "POST", os)).json.erro).toContain(`OBR-${n}`);
    expect(await doMes()).toContain(`cobrado pela obra OBR-${n}`);
    expect(await contasVivas()).toBe(10000);
  });

  it("a obra lançou uma parte: o A faturar mostra só o resto; a conta cancelada não desconta", async () => {
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000]]);
    expect(await aFaturar()).toEqual({ valor: 6000, quantidade: 1 });
    // Inativar a obra não tira a conta dela do Contas a Receber: o valor não pode contar duas vezes
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    expect(await aFaturar()).toEqual({ valor: 6000, quantidade: 1 });
    await prisma.contaReceber.updateMany({ where: { projetoId: obra }, data: { status: "CANCELADO" } });
    expect(await aFaturar()).toEqual({ valor: 10000, quantidade: 1 });
  });

  it("a conta da obra parcelada conta uma vez só", async () => {
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000]]);
    const mae = await prisma.contaReceber.findFirst({ where: { projetoId: obra } });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `P-${n}`, descricao: "Parcela", valor: 2000, status: "A_RECEBER", projetoId: obra, lancamentoId: mae.id } });
    expect(await aFaturar()).toEqual({ valor: 6000, quantidade: 1 });
  });

  it("a obra que mede cobra desde o plano, antes da primeira medição", async () => {
    expect((await plano("MEDICAO", [])).status).toBe(200);
    expect((await faturarOrc()).status).toBe(409);
    expect(await aFaturar()).toEqual({ valor: 10000, quantidade: 1 });
    // Obra cancelada sem conta: não cobra mais nada, o orçamento volta a faturar
    await prisma.projeto.update({ where: { id: obra }, data: { situacao: "CANCELADO" } });
    expect((await faturarOrc()).status).toBeLessThan(300);
  });

  it("o orçamento já faturado: o plano da obra recusa, por parcelas e por medição", async () => {
    await faturarOrc();
    const fatura = await prisma.medicao.findFirst({ where: { status: { not: "CANCELADA" } } });
    for (const r of [await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]]), await plano("MEDICAO", [])]) {
      expect(r.status).toBe(409);
      expect(semNbsp(r.json.erro)).toBe(`O orçamento ORC-${n} já foi faturado em R$ 10.000,00 (fatura ${fatura.numero.replace("MED-", "")}). Cancele a fatura para cobrar pela obra.`);
    }
    expect(await contasVivas()).toBe(10000);
    // Cancelada a fatura, a obra cobra
    await prisma.contaReceber.updateMany({ where: { medicaoId: fatura.id }, data: { status: "CANCELADO" } });
    await prisma.medicao.update({ where: { id: fatura.id }, data: { status: "CANCELADA" } });
    expect((await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]])).status).toBe(200);
  });

  it("faturado em parte: a obra lança só o resto", async () => {
    await faturarOrc({ parcial: { tipo: "VALOR", valor: 3000 } });
    expect(await contasVivas()).toBe(3000);
    const r = await plano("ENTRADA_PARCELAS", [["2027-01-10", 8000]]);
    expect(r.status).toBe(409);
    expect(semNbsp(r.json.erro)).toContain("O plano da obra pode lançar até R$ 7.000,00.");
    expect((await plano("ENTRADA_PARCELAS", [["2027-01-10", 7000]])).status).toBe(200);
    expect(await contasVivas()).toBe(10000);
    expect(await aFaturar()).toEqual({ valor: 0, quantidade: 0 });
  });

  it("o plano que já estava em dobro ainda pode diminuir e mudar datas", async () => {
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]]);
    const linha = await prisma.projetoParcela.findFirst({ where: { projetoId: obra } });
    // A situação de antes da correção: a fatura gravada ao lado do plano
    await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: `MED-X${n}`, tokenPublico: `med-${n}`, tipo: "ADICIONAL", avulsa: true, mes: 12, ano: 2026, descricao: "x", status: "PC_RECEBIDO", valorTotal: 10000, valorLiquido: 10000, itens: { create: [{ tipo: "SERVICO", descricao: "x", quantidade: 1, valorUnitario: 10000, valorTotal: 10000, ordem: 0, orcamentoId: orc }] } } });
    const mudar = (vencimento: string, valor: number) => chamar("projetos/[id]/plano-recebimento", "PUT", obra, { plano: "ENTRADA_PARCELAS", faturamento: "SERVICO", linhas: [{ id: linha.id, tipo: "ENTRADA", vencimento, valor }] });
    expect((await mudar("2027-03-10", 10000)).status).toBe(200);
    expect((await mudar("2027-03-10", 5000)).status).toBe(200);
    expect((await mudar("2027-03-10", 6000)).status).toBe(409);
  });

  it("a obra anterior, inativa, deixou contas: a nova obra do mesmo orçamento só lança o que falta", async () => {
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]]);
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    obra = (await prisma.projeto.create({ data: { empresaId: "e1", numero: `OBR-${n}B`, titulo: "Sede", clienteId: "c1", criadoPorId: "uA", situacao: "APROVADO", valorFechado: 10000, orcamentoId: orc } })).id;
    const r = await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]]);
    expect(r.status).toBe(409);
    expect(semNbsp(r.json.erro)).toBe(`O orçamento ORC-${n} já foi faturado em R$ 10.000,00 (contas da obra OBR-${n}). Cancele essas contas para cobrar pela obra.`);
    await prisma.contaReceber.updateMany({ data: { status: "CANCELADO" } });
    expect((await plano("ENTRADA_PARCELAS", [["2027-01-10", 10000]])).status).toBe(200);
  });

  it("o orçamento que a obra cobra não é cancelado, e o contrato gerado dele não nasce com a mensalidade", async () => {
    const mensalidade = async () => (await (await import("@/lib/contratos/do-orcamento-server")).orcamentoParaContrato("e1", orc, null)).valorMensal;
    expect(await mensalidade()).toBe(10000);
    await prisma.ordemServico.update({ where: { id: os }, data: { orcamentoOrigemId: null } });
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000]]);
    expect(await mensalidade()).toBeNull();
    const r = await chamar("orcamentos/[id]", "DELETE", orc);
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe(`Este orçamento é cobrado pela obra OBR-${n}. Cancele a obra e as contas dela antes de cancelar o orçamento.`);
    await prisma.contaReceber.updateMany({ data: { status: "CANCELADO" } });
    expect((await chamar("orcamentos/[id]", "DELETE", orc)).status).toBe(200);
  });

  it("cancelar e inativar a obra avisam das contas em aberto, que continuam no Financeiro", async () => {
    expect((await chamar("projetos/[id]/situacao", "GET", obra)).json).toEqual({ contas: 0 });
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000], ["2027-02-10", 6000]]);
    expect((await chamar("projetos/[id]/situacao", "GET", obra)).json).toEqual({ contas: 2 });
    expect((await chamar("projetos/[id]/impacto", "GET", obra)).json.avisos).toContain("2 contas a receber em aberto continuam no Financeiro. Cancele as contas lá se não vai cobrar.");
    expect((await chamar("projetos/[id]/situacao", "POST", obra, { situacao: "CANCELADO", motivo: "Cliente desistiu" })).status).toBe(200);
    expect(await contasVivas()).toBe(10000);
  });

  it("a fatura única do cliente leva só o orçamento que ninguém mais cobra", async () => {
    const { montarFatura } = await import("@/lib/faturamento/medicao-contrato-server");
    const cliente = await prisma.cliente.update({ where: { id: "c1" }, data: { tipoFaturamento: "FATURA_UNICA", agrupaAdicionais: true } });
    const contrato = await prisma.contrato.create({ data: { empresaId: "e1", numero: `CT-${n}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", valorMensal: 500, diaVencimento: 10, dataInicio: new Date("2026-01-01"), status: "ATIVO", faturamentoAdicionais: "CONSOLIDADO" } });
    const linhas = async () => {
      const { partesBR } = await import("@/lib/fuso");
      const p = partesBR(new Date());
      return (await montarFatura({ empresaId: "e1", cliente, contratos: [contrato], ano: p.ano, mes: p.mes + 1 } as any)).itens.map((i: any) => i.valorTotal);
    };
    // A OS fora do contrato: entra o orçamento
    expect(await linhas()).toEqual([500, 10000]);
    // A OS do contrato já entra com os mesmos serviços: o orçamento não repete
    await prisma.ordemServico.update({ where: { id: os }, data: { contratoId: contrato.id } });
    expect(await linhas()).toEqual([500, 10000]);
    await prisma.ordemServico.update({ where: { id: os }, data: { contratoId: null } });
    // A proposta de contrato assinada é cobrada pelo contrato
    await prisma.orcamento.update({ where: { id: orc }, data: { tipo: "PROPOSTA_CONTRATO" } });
    expect(await linhas()).toEqual([500]);
    await prisma.orcamento.update({ where: { id: orc }, data: { tipo: "COMUM" } });
    await plano("ENTRADA_PARCELAS", [["2027-01-10", 4000]]);
    expect(await linhas()).toEqual([500]);
    // Nem pela OS do contrato que veio desse orçamento
    await prisma.ordemServico.update({ where: { id: os }, data: { contratoId: contrato.id } });
    expect(await linhas()).toEqual([500]);
    await prisma.ordemServico.deleteMany({});
    await prisma.contrato.deleteMany({});
  });
});
