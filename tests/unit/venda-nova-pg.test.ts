/**
 * NOVA VENDA (23/12) — rotas reais, Prisma real, PostgreSQL real (schema descartável via `prisma db push`):
 *  - criar com data, classificação, conta, 2 vencimentos e observações; aprovar gera a cobrança com tudo isso (as
 *    parcelas com os vencimentos e valores escolhidos, a categoria, o centro, a conta, a forma, a competência);
 *  - à vista: a conta sai no vencimento escolhido; orçamento comum: a cobrança de sempre (dia de faturamento);
 *  - editar mantém o que não veio e limpa o que veio nulo; a soma acompanha o total do servidor;
 *  - categoria, centro, conta ou vendedor de outra empresa: recusados, e nada é gravado; outro vendedor pede a permissão;
 *  - venda recorrente: o contrato nasce com a classificação;
 *  - o SQL de produção roda duas vezes no banco sem erro.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/venda-nova-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_venda_nova_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const BASE = {
  nome: "Venda de filtros", clienteId: "c1", tipo: "COMUM", ordensServicoIds: [], produtos: [], issAliquota: 0,
  servicos: [{ servicoId: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, unidade: "UN" }],
};
const criar = (d: object = {}) => chamar("orcamentos", "POST", {}, { ...BASE, ...d });
const aprovar = (id: string) => chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id }, { nome: "Hospital", canal: "OUTRO" });
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Nova venda (PostgreSQL real)", () => {
  let prisma: any;
  const orc = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id } });
  const contas = (orcamentoId: string) => prisma.contaReceber.findMany({
    where: { excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, OR: [{ medicao: { itens: { some: { orcamentoId } } } }, { orcamentoId }, { lancamento: { medicao: { itens: { some: { orcamentoId } } } } }] },
    orderBy: { dataVencimento: "asc" },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (let i = 0; i < 2; i++) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-05_orcamento_venda.sql")], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 0, faturarEsperaConferencia: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uV", empresaId: "e1", nome: "Vera", email: "v@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação", codigo: "INST01" } });
    for (const e of ["e1", "e2"]) {
      await prisma.categoriaFinanceira.create({ data: { id: `cat-${e}`, empresaId: e, nome: "Vendas", tipo: "RECEITA" } });
      await prisma.centroCusto.create({ data: { id: `cc-${e}`, empresaId: e, nome: "Loja" } });
      await prisma.contaBancaria.create({ data: { id: `cb-${e}`, empresaId: e, nome: "Banco" } });
    }
    logar();
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const CLASSIFICACAO = { categoriaId: "cat-e1", centroCustoId: "cc-e1", contaBancariaId: "cb-e1" };

  it("aprovar gera a cobrança com os vencimentos, os valores e a classificação da venda", async () => {
    const r = await criar({ dataVenda: "2026-12-20", ...CLASSIFICACAO, formaPagamento: "PIX", observacaoPagamento: "Pagar na entrega", observacaoNota: "Pedido 77",
      parcelasPlano: [{ vencimento: "2027-01-05", valor: 300 }, { vencimento: "2027-03-15", valor: 700 }] });
    expect(r.status).toBe(201);
    const o = await orc(r.json.id);
    expect(o).toMatchObject({ ...CLASSIFICACAO, parcelas: 2, observacaoNota: "Pedido 77", vendedorId: "uA" });
    expect(dia(o.dataVenda)).toBe("2026-12-20");
    expect((await aprovar(o.id)).status).toBe(200);
    const cs = await contas(o.id);
    expect(cs.map((c: any) => [dia(c.dataVencimento), Number(c.valor)])).toEqual([["2027-01-05", 300], ["2027-03-15", 700]]);
    for (const c of cs) {
      expect(c).toMatchObject({ ...CLASSIFICACAO, formaPagamento: "PIX" });
      expect(dia(c.dataCompetencia)).toBe("2026-12-20");
    }
    const lancamento = await prisma.contaReceber.findUniqueOrThrow({ where: { id: cs[0].lancamentoId } });
    expect(lancamento.observacao).toBe("Pagar na entrega");
  });

  it("à vista: a conta sai no vencimento escolhido; orçamento comum: no dia de faturamento, sem classificação", async () => {
    const v = await criar({ dataVenda: "2026-12-20", parcelasPlano: [{ vencimento: "2026-12-28", valor: 1000 }] });
    await aprovar(v.json.id);
    expect((await contas(v.json.id)).map((c: any) => [dia(c.dataVencimento), Number(c.valor)])).toEqual([["2026-12-28", 1000]]);
    const o = await criar({ formaPagamento: "PIX" });
    await aprovar(o.json.id);
    const [c, ...resto] = await contas(o.json.id);
    expect(resto).toEqual([]);
    expect(c.dataVencimento.getUTCDate()).toBe(10);
    expect(c).toMatchObject({ categoriaId: null, centroCustoId: null, contaBancariaId: null, formaPagamento: null });
  });

  it("à vista sem vencimento escolhido, cliente sem dia de faturamento: vence no dia da aprovação ou no da venda; a forma com prazo segue nos 30 dias", async () => {
    await prisma.cliente.create({ data: { id: "c-sem-dia", empresaId: "e1", nome: "Padaria", cpfCnpj: "11444777000161" } });
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const vencimentos = async (d: object) => { const o = await criar({ clienteId: "c-sem-dia", ...d }); await aprovar(o.json.id); return (await contas(o.json.id)).map((c: any) => dia(c.dataVencimento)); };
    expect(await vencimentos({ formaPagamento: "PIX" })).toEqual([hoje]);
    expect(await vencimentos({ dataVenda: "2026-12-20" })).toEqual(["2026-12-20"]);
    const [prazo] = await vencimentos({ formaPagamento: "Faturado 30 dias" });
    expect(prazo! > hoje).toBe(true);
    const tres = await vencimentos({ parcelas: 3 });
    expect(tres).toHaveLength(3);
    expect(tres[0]! > hoje).toBe(true);
  });

  it("venda com data em mês fechado: a cobrança não nasce (nem a fatura), com o motivo; reaberto o mês, fatura", async () => {
    const v = await criar({ dataVenda: "2026-10-20", parcelasPlano: [{ vencimento: "2026-12-28", valor: 1000 }] });
    const marcar = (acao: string, criadoEm: string) => prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-10", acao, usuarioNome: "Ana", criadoEm: new Date(criadoEm) } });
    await marcar("FECHAR", "2026-11-05T12:00:00Z");
    expect((await aprovar(v.json.id)).status).toBe(200);
    expect(await contas(v.json.id)).toEqual([]);
    expect(await prisma.medicao.count({ where: { itens: { some: { orcamentoId: v.json.id } } } })).toBe(0);
    const r = await chamar("orcamentos/[id]/faturar", "POST", { id: v.json.id }, {});
    expect([r.status, r.json.erro]).toEqual([expect.any(Number), "Outubro de 2026 está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês."]);
    expect(r.status).toBeLessThan(500);
    await marcar("REABRIR", "2026-11-06T12:00:00Z");
    expect((await chamar("orcamentos/[id]/faturar", "POST", { id: v.json.id }, {})).status).toBeLessThan(300);
    expect((await contas(v.json.id)).map((c: any) => dia(c.dataCompetencia))).toEqual(["2026-10-20"]);
  });

  it("editar: o que não veio fica, o nulo limpa, e as parcelas acompanham o total", async () => {
    const r = await criar({ dataVenda: "2026-12-20", ...CLASSIFICACAO, parcelasPlano: [{ vencimento: "2027-01-05", valor: 500 }, { vencimento: "2027-02-05", valor: 500 }] });
    const id = r.json.id;
    expect((await chamar("orcamentos/[id]", "PUT", { id }, { ...BASE })).status).toBe(200);
    expect(await orc(id)).toMatchObject({ ...CLASSIFICACAO, parcelas: 2 });
    const maior = { ...BASE, servicos: [{ ...BASE.servicos[0], valorUnitario: 2000, valorTotal: 2000 }], parcelasPlano: [{ vencimento: "2027-01-05", valor: 500 }, { vencimento: "2027-02-05", valor: 500 }], centroCustoId: null };
    expect((await chamar("orcamentos/[id]", "PUT", { id }, maior)).status).toBe(200);
    const o = await orc(id);
    expect(o.centroCustoId).toBeNull();
    expect(o.categoriaId).toBe("cat-e1");
    expect(o.parcelasPlano).toEqual([{ vencimento: "2027-01-05", valor: 1000 }, { vencimento: "2027-02-05", valor: 1000 }]);
  });

  it("de outra empresa: recusado e nada gravado; outro vendedor pede a permissão", async () => {
    const antes = await prisma.orcamento.count();
    for (const d of [{ categoriaId: "cat-e2" }, { centroCustoId: "cc-e2" }, { contaBancariaId: "cb-e2" }, { vendedorId: "uB" }]) {
      const r = await criar(d);
      expect(r.status, JSON.stringify(d)).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
    }
    const p = permissoesTotais() as any;
    p.orcamentos.trocarVendedor = false;
    logar(p);
    expect((await criar({ vendedorId: "uV" })).status).toBe(403);
    logar();
    expect(await prisma.orcamento.count()).toBe(antes);
    const ok = await criar({ vendedorId: "uV" });
    expect(await orc(ok.json.id)).toMatchObject({ vendedorId: "uV", criadoPorId: "uA" });
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: ok.json.id, tipo: "VENDEDOR" } })).toBe(1);
  });

  it("venda recorrente: o contrato nasce com a classificação e as observações", async () => {
    const r = await criar({ tipo: "PROPOSTA_CONTRATO", valorMensal: 500, vigenciaMeses: 18, frequenciaContrato: "MENSAL", dataInicioContrato: "2027-01-01", diaFaturamento: 5,
      ...CLASSIFICACAO, formaPagamento: "Boleto", observacaoNota: "Contrato mensal", observacaoPagamento: "Boleto por e-mail" });
    expect(r.status).toBe(201);
    await aprovar(r.json.id);
    const g = await chamar("orcamentos/[id]/gerar-contrato", "POST", { id: r.json.id }, {});
    expect(g.status).toBeLessThan(300);
    const ct = await prisma.contrato.findFirstOrThrow({ where: { origemOrcamentoId: r.json.id } });
    expect(ct).toMatchObject({ ...CLASSIFICACAO, formaPagamento: "BOLETO", observacaoNota: "Contrato mensal", observacoesPagamento: "Boleto por e-mail" });
  });

  it("venda recorrente: o nome, a descrição dos serviços e as observações internas chegam ao contrato, cada um no seu campo", async () => {
    const gerar = async (d: object) => {
      const r = await criar({ tipo: "PROPOSTA_CONTRATO", valorMensal: 500, vigenciaMeses: 12, frequenciaContrato: "MENSAL", dataInicioContrato: "2027-01-01", diaFaturamento: 5, ...d });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      await aprovar(r.json.id);
      expect((await chamar("orcamentos/[id]/gerar-contrato", "POST", { id: r.json.id }, {})).status).toBeLessThan(300);
      return prisma.contrato.findFirstOrThrow({ where: { origemOrcamentoId: r.json.id } });
    };
    expect(await gerar({ nome: "Manutenção com PMOC", descricao: "Visita mensal em 3 splits.", observacao: "Acesso só com o síndico." }))
      .toMatchObject({ nome: "Manutenção com PMOC", descricaoServicos: "Visita mensal em 3 splits.", observacoes: "Acesso só com o síndico." });
    // Maior que o campo do contrato: fica inteira nas observações, e o contrato continua podendo ser editado
    const longa = "Visita mensal. ".repeat(80).trim();
    const c = await gerar({ nome: "Manutenção preventiva e corretiva do edifício Mirante do Vale", descricao: longa, observacao: null });
    expect([c.descricaoServicos, c.observacoes]).toEqual([null, longa]);
    expect(c.nome.length).toBeLessThanOrEqual(50);
  });

  it("venda recorrente: os itens que somam o valor da cobrança vão para o contrato; o pedido de compra do cliente não é desligado", async () => {
    await prisma.cliente.update({ where: { id: "c1" }, data: { exigePcAntesNf: true } });
    await prisma.servico.create({ data: { id: "sPrev", empresaId: "e1", nome: "Preventiva", codigo: "PREV01", categoria: "Manutenção" } });
    const servicos = [{ ...BASE.servicos[0], catalogoId: "sPrev", descricao: "Preventiva mensal" }];
    const gerar = async (d: object) => {
      const r = await criar({ tipo: "PROPOSTA_CONTRATO", vigenciaMeses: 12, frequenciaContrato: "MENSAL", dataInicioContrato: "2027-01-01", diaFaturamento: 5, servicos, ...d });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      await aprovar(r.json.id);
      expect((await chamar("orcamentos/[id]/gerar-contrato", "POST", { id: r.json.id }, {})).status).toBeLessThan(300);
      return prisma.contrato.findFirstOrThrow({ where: { origemOrcamentoId: r.json.id }, include: { itens: true } });
    };
    const igual = await gerar({ valorMensal: 1000 });
    expect([igual.servicoId, Number(igual.valorMensal)]).toEqual(["sPrev", 1000]);
    expect(igual.itens.map((i: any) => [i.servicoId, i.descricao, Number(i.quantidade), Number(i.valorUnitario)])).toEqual([["sPrev", "Preventiva mensal", 1, 1000]]);
    // Com desconto: os itens inteiros, com o serviço da nota, e o desconto no contrato
    const comDesconto = await gerar({ valorMensal: 900, descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL" });
    expect([comDesconto.servicoId, Number(comDesconto.valorMensal), comDesconto.descontoTipo, Number(comDesconto.desconto)]).toEqual(["sPrev", 900, "VALOR", 100]);
    expect(comDesconto.itens.map((i: any) => [i.servicoId, Number(i.valorUnitario)])).toEqual([["sPrev", 1000]]);
    const outro = await gerar({ valorMensal: 500 });
    expect(outro.itens.map((i: any) => [i.servicoId, Number(i.valorUnitario)])).toEqual([[null, 500]]);
    expect((await prisma.cliente.findUniqueOrThrow({ where: { id: "c1" } })).exigePcAntesNf).toBe(true);
    await prisma.cliente.update({ where: { id: "c1" }, data: { exigePcAntesNf: false } });
  });

  it("coluna Nota fiscal da lista: NFS-e da fatura e NF-e do orçamento; cancelada e de outra empresa não contam", async () => {
    const { notasDosOrcamentos } = await import("@/lib/orcamentos/notas-lista-server");
    const a = (await criar()).json.id, b = (await criar()).json.id;
    await aprovar(a);
    const medicaoId = (await prisma.medicaoItem.findFirstOrThrow({ where: { orcamentoId: a } })).medicaoId;
    const nfse = { empresaId: "e1", clienteId: "c1", origem: "AVULSA", ambiente: "PRODUCAO", grupo: "x", valorServicos: 1000, discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hospital", medicaoId };
    await prisma.notaFiscal.create({ data: { ...nfse, status: "CONCLUIDO", numero: "259" } });
    await prisma.notaFiscal.create({ data: { ...nfse, status: "CANCELADO", numero: "258", grupo: "y" } });
    const nfe = { empresaId: "e1", clienteId: "c1", origem: "ORCAMENTO", naturezaNome: "Venda", serie: 1, destCpfCnpj: "11222333000181", destNome: "Hospital", destIndicadorIe: 9, destUf: "SP", valorProdutos: 100, valorTotal: 100, status: "CONCLUIDO" };
    await prisma.notaFiscalProduto.create({ data: { ...nfe, numero: 7, orcamentoId: b } });
    const m = await notasDosOrcamentos("e1", [a, b]);
    expect(m.get(a)).toEqual([{ rotulo: "NFS-e 259", teste: false }]);
    expect(m.get(b)).toEqual([{ rotulo: "NF-e 7", teste: true }]);
    expect((await notasDosOrcamentos("e2", [a, b])).size).toBe(0);
  });
});
