/**
 * LANÇAR A FOLHA NO FINANCEIRO — a prova de fevereiro, PostgreSQL real e rotas reais ("agora" é 05/03/2026).
 *
 * O banco do ensaio da virada não está no repositório. Este fevereiro fictício tem os totais publicados em
 * docs/roteiro-da-virada.md: folha de R$ 82.325,19, salários lançados à mão de R$ 46.880,00 e DRE de −R$ 16.516,74.
 *
 * A folha à mão (14 colaboradores CLT; remuneração = base 46.880,00 + hora extra 1.442,50 = 48.322,50):
 *   INSS 20% 9.664,50 + RAT 2% 966,46 + terceiros 5,8% 2.802,72 = guia de 13.433,68   (cada colaborador no centavo)
 *   FGTS 8% 3.865,80          provisões: 13º 4.025,26 + férias 5.368,63 = 9.393,89 (só informação)
 *   VT 11 × 220,00 = 2.420,00  VA 14 × 330,00 = 4.620,00   plano 7 × 253,00 + 253,12 = 2.024,12
 *   desconto de VT (6% da base, até o VT) 1.754,80 → salários 48.322,50 − 1.754,80 = 46.567,70
 *   contas 46.567,70 + 3.865,80 + 13.433,68 + 2.420,00 + 4.620,00 + 2.024,12 = 72.931,30; + 9.393,89 = 82.325,19
 * A DRE: −16.516,74 + 46.880,00 (sai o que foi lançado à mão) − 72.931,30 (entra a folha) = −42.568,04
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_folha_fin_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

type Quem = "ana" | "semFolha" | "semDespesa" | "outra";
const logar = (id: Quem = "ana") => {
  const permissoes = permissoesTotais();
  if (id === "semFolha") permissoes.financeiro.folha = false;
  if (id === "semDespesa") permissoes.financeiro.fluxoCaixa = false;
  sessao.atual = { user: { id, name: id === "ana" ? "Ana" : id, email: `${id}@x.com`, empresaId: id === "outra" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, id?: string, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](
    new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FEV = "2026-02";
const BASES = [7200, 5400, 4600, 4100, 3600, 3200, 3100, 2900, 2700, 2500, 2380, 1900, 1800, 1500];
const HE: Record<number, number> = { 2: 312.5, 3: 284.75, 4: 198.9, 5: 402.1, 8: 156, 10: 88.25 };
const soma = (xs: number[]) => xs.reduce((s, x) => s + Math.round(x * 100), 0) / 100;

describe.skipIf(!URL_PG)("folha no financeiro (PostgreSQL real)", () => {
  let prisma: any;
  const previa = async (mes = FEV) => (await chamar("folha/financeiro", "GET", undefined, undefined, `?competencia=${mes}`)).json;
  const pedir = (l: any, extra = {}) => ({ chave: l.chave, descricao: l.descricao, valor: l.valor, vencimento: l.vencimento, competencia: l.competencia, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, fornecedorId: l.fornecedorId, valorFolha: l.valorFolha, vale: l.vale, ...extra });
  const lancar = (linhas: unknown[], competencia = FEV) => chamar("folha/financeiro", "POST", { competencia, linhas });
  const dreDeFevereiro = async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const linhas: any[] = (await dreDaEmpresa("e1", "competencia", { ano: "2026" })).linhas;
    return linhas.find((l) => l.id === "RESULTADO_LIQUIDO").valores[1];
  };
  const porCategoria = async () => {
    const { movimentosDoAno } = await import("@/lib/financeiro/dre-server");
    const ms = (await movimentosDoAno("e1", "competencia", 2026, new Date())).filter((m) => m.tipo === "SAIDA" && m.dia.startsWith(FEV));
    const nomes = new Map((await prisma.categoriaFinanceira.findMany({ where: { empresaId: "e1" } })).map((c: any) => [c.id, c.nome]));
    const r: Record<string, number> = {};
    for (const m of ms) { const n = String(nomes.get(m.categoriaId)); r[n] = soma([r[n] ?? 0, m.valor]); }
    return r;
  };
  const vivas = () => prisma.contaPagar.count({ where: { empresaId: "e1", status: { not: "CANCELADO" }, folhaItem: { isNot: null } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-05T15:00:00.000Z"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: ["ana", "semFolha", "semDespesa", "outra"].map((id) => ({ id, empresaId: id === "outra" ? "e2" : "e1", nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", padrao: true } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, "e1");
    for (const [i, base] of BASES.entries()) {
      const id = `t${String(i).padStart(2, "0")}`;
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome: `Colaborador ${String(i + 1).padStart(2, "0")}`, cpf: String(i).padStart(11, "0"), telefone: "62999990000", salario: base,
        folha: { create: { empresaId: "e1", regime: "CLT", valeTransporte: i >= 3 ? 220 : null, valeAlimentacao: 330, planoSaude: i < 7 ? 253 : i === 7 ? 253.12 : null } } } });
      if (HE[i]) await prisma.folhaLancamento.create({ data: { empresaId: "e1", colaboradorId: id, competencia: FEV, tipo: "HORA_EXTRA", data: new Date("2026-02-15T00:00:00Z"), valor: HE[i], criadoPorNome: "Ana", criadoEm: new Date() } });
    }
    const cat = async (nome: string) => (await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome, grupo: false } })).id;
    logar();
    // O resto do fevereiro do ensaio: contratos 51.866,61 e o que falta para a DRE dar −16.516,74 com os salários à mão
    const receita = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", tipo: "RECEITA", grupo: false, grupoPai: { codigo: "3.01" } } });
    for (const valor of [51866.61, 98450]) {
      const r = await chamar("contas-receber", "POST", { clienteId: "c1", descricao: "Receitas de fevereiro", valor, dataVencimento: "2026-02-20", categoriaId: receita.id });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
    }
    const [aluguel, combustivel, salarios] = [await cat("Aluguel"), await cat("Combustíveis"), await cat("Salários")];
    for (const [descricao, valorTotal, categoriaId] of [["Outras despesas de fevereiro", 118535.75, aluguel], ["Reembolso dos técnicos", 1417.6, combustivel]]) {
      expect((await chamar("contas-pagar", "POST", { descricao, valorTotal, dataVencimento: "2026-02-20", dataCompetencia: "2026-02-20", categoriaId })).status).toBe(201);
    }
    for (const [i, base] of BASES.entries()) {
      expect((await chamar("contas-pagar", "POST", { tecnicoId: `t${String(i).padStart(2, "0")}`, descricao: "Salário", valorTotal: base, dataVencimento: "2026-03-06", dataCompetencia: "2026-02-28", categoriaId: salarios })).status).toBe(201);
    }
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("antes: a DRE de fevereiro é −16.516,74 só com os salários à mão; a prévia do mês aberto é a mesma do fechado", async () => {
    expect(await dreDeFevereiro()).toBe(-16516.74);
    expect((await porCategoria())["Salários"]).toBe(46880);
    const aberta = await previa();
    expect(aberta.fechada).toBe(false);
    expect((await lancar([])).json.erro).toBe("Marque ao menos uma conta para gerar.");
    expect((await previa()).fechada).toBe(false);
    const f = await chamar("folha/fechar-mes", "POST", { competencia: FEV });
    expect([f.status, f.json.total]).toEqual([200, 82325.19]);
    expect((await previa()).previa).toEqual(aberta.previa);
    expect(await dreDeFevereiro()).toBe(-16516.74);
  });

  it("a prévia: 72.931,30 em contas + 9.393,89 de provisão = 82.325,19; com o salário à mão, só a diferença, desmarcada", async () => {
    const { previa: p } = await previa();
    expect(p.totais).toEqual({ custo: 82325.19, contas: 72931.3, informacao: 9393.89, diferenca: 0 });
    expect(p.informacoes.map((i: any) => i.valor)).toEqual([4025.26, 5368.63]);
    const v = Object.fromEntries(p.linhas.map((l: any) => [l.chave, l.valorFolha]));
    expect({ FGTS: v.FGTS, INSS: v.INSS, VT: v.VT, VA: v.VA, PLANO: v.PLANO }).toEqual({ FGTS: 3865.8, INSS: 13433.68, VT: 2420, VA: 4620, PLANO: 2024.12 });
    expect(soma(p.linhas.filter((l: any) => l.item === "SALARIO").map((l: any) => l.valorFolha))).toBe(46567.7);
    // 4.600,00 + 312,50 de hora extra, sem VT: falta 312,50 do que foi lançado à mão. 7.200,00 já está inteiro
    expect(["t02", "t00"].map((t) => p.linhas.find((l: any) => l.chave === `SALARIO:${t}`)).map((l) => [l.valor, l.manuais.length])).toEqual([[312.5, 1], [0, 1]]);
  });

  it("férias e adiantamento lançados no mês aparecem na linha da pessoa, com a categoria lida do banco", async () => {
    const ids: string[] = [];
    for (const [tecnicoId, nome, valorTotal] of [["t05", "Férias", 2500], ["t06", "Adiantamento Salarial", 100]] as const) {
      const categoria = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome, grupo: false } });
      const r = await chamar("contas-pagar", "POST", { tecnicoId, descricao: nome, valorTotal, dataVencimento: "2026-02-10", dataCompetencia: "2026-02-10", categoriaId: categoria.id });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      ids.push((await prisma.contaPagar.findFirst({ where: { empresaId: "e1", tecnicoId, categoriaId: categoria.id } })).id);
    }
    const { previa: p } = await previa();
    const linha = (t: string) => p.linhas.find((l: any) => l.chave === `SALARIO:${t}`);
    expect(linha("t05").ferias).toMatchObject([{ id: ids[0], valor: 2500 }]);
    expect(linha("t05").manuais).toHaveLength(1);
    expect(linha("t06").manuais.map((m: any) => m.valor).sort((a: number, b: number) => a - b)[0]).toBe(100);
    expect(linha("t06").ferias).toBeUndefined();
    await prisma.contaPagar.deleteMany({ where: { id: { in: ids } } });
  });

  it("depois: canceladas as contas à mão e lançada a folha, a DRE de fevereiro é −42.568,04, com cada item na categoria dele", async () => {
    for (const c of await prisma.contaPagar.findMany({ where: { empresaId: "e1", tecnicoId: { not: null } } })) expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Entra pela folha" }, c.id)).status).toBe(200);
    const { previa: p } = await previa();
    const r = await lancar(p.linhas.map((l: any) => pedir(l)));
    expect([r.status, r.json.contas?.length, r.json.total], JSON.stringify(r.json)).toEqual([201, 19, 72931.3]);
    expect(await dreDeFevereiro()).toBe(-42568.04);
    expect(await porCategoria()).toEqual({
      Aluguel: 118535.75, "Combustíveis": 1417.6, "Salários": 45125.2, "Hora Extra": 1442.5, "FGTS e Multa de FGTS": 3865.8,
      "INSS sobre Salários - GPS": 13433.68, "Vale-Transporte": 2420, "Vale-Alimentação": 4620, "Plano de Saúde Colaboradores": 2024.12,
    });
    const c = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "SALARIO:t02" } } }, include: { rateios: true } });
    expect([c.fornecedor, c.tecnicoId, Number(c.valorTotal), c.dataVencimento.toISOString().slice(0, 10), c.dataCompetencia.toISOString().slice(0, 10), c.contaBancariaId, c.criadoPorId, c.rateios.map((x: any) => Number(x.valor))])
      .toEqual(["Colaborador 03", "t02", 4912.5, "2026-03-06", "2026-02-28", "cb1", "ana", [4600, 312.5]]);
  });

  it("lançar duas vezes o mesmo mês é impossível: de novo, por uma chave só e em duas abas ao mesmo tempo", async () => {
    const { previa: p } = await previa();
    expect(p.linhas.every((l: any) => l.lancada)).toBe(true);
    const r = await lancar(p.linhas.map((l: any) => pedir(l, { valor: l.valorFolha })));
    expect([r.status, r.json.erro]).toEqual([409, expect.stringMatching(/já gerada na conta CP-/)]);
    expect(await vivas()).toBe(19);
    // Um item cancelado libera só ele; duas abas ao mesmo tempo lançam uma conta
    const vt = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "VT" } } } });
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Refazer" }, vt.id)).status).toBe(200);
    const linha = pedir((await previa()).previa.linhas.find((l: any) => l.chave === "VT"));
    const rs = await Promise.all([lancar([linha]), lancar([linha]), lancar([linha])]);
    expect(rs.map((x) => x.status).sort()).toEqual([201, 409, 409]);
    // A conta antiga não reabre: o vale-transporte ficaria em dobro
    const antiga = await chamar("contas-pagar/[id]/reabrir", "POST", undefined, vt.id);
    expect([antiga.status, antiga.json.erro]).toEqual([409, "A conta vem da folha. Gere de novo em Folha do mês."]);
    expect(await vivas()).toBe(19);
    expect(await dreDeFevereiro()).toBe(-42568.04);
  });

  it("uma linha recusada desfaz todas: categoria de outra empresa, chave que não é da folha, valor zero", async () => {
    await prisma.categoriaFinanceira.create({ data: { id: "catFora", empresaId: "e2", nome: "Fora", tipo: "DESPESA" } });
    const va = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "VA" } } } });
    await chamar("contas-pagar/[id]", "DELETE", { motivo: "Refazer" }, va.id);
    const linha = pedir((await previa()).previa.linhas.find((l: any) => l.chave === "VA"));
    const antes = await prisma.contaPagar.count();
    expect((await lancar([{ ...linha, categoriaId: "catFora" }])).status).toBe(400);
    expect((await lancar([linha, { ...linha, chave: "SALARIO:nao-existe" }])).status).toBe(409);
    expect((await lancar([{ ...linha, valor: 0 }])).status).toBe(400);
    expect((await lancar([linha, linha])).status).toBe(400);
    expect(await prisma.contaPagar.count()).toBe(antes);
    expect((await lancar([linha])).status).toBe(201);
  });

  it("sigilo e permissão: sem Folha, a pessoa vê o total sem nome nem valor individual e não abre a prévia", async () => {
    const { contasDeFolha } = await import("@/lib/financeiro/sigilo-folha-server");
    const daFolha = await contasDeFolha("e1");
    const itens = await prisma.folhaFinanceiroItem.findMany({ include: { contaPagar: true } });
    // FGTS numa categoria comum continua no sigilo; o benefício do conjunto, não
    const fgts = itens.find((i: any) => i.chave === "FGTS");
    await prisma.contaPagar.update({ where: { id: fgts.contaPagarId }, data: { categoriaId: null } });
    expect((await contasDeFolha("e1")).has(fgts.contaPagarId)).toBe(true);
    await prisma.contaPagar.update({ where: { id: fgts.contaPagarId }, data: { categoriaId: fgts.contaPagar.categoriaId } });
    expect(itens.filter((i: any) => daFolha.has(i.contaPagarId)).length).toBe(16);
    expect(itens.filter((i: any) => !daFolha.has(i.contaPagarId)).map((i: any) => i.chave).sort()).toEqual(["PLANO", "VA", "VT"]);
    logar("semFolha");
    expect((await chamar("folha/financeiro", "GET", undefined, undefined, `?competencia=${FEV}`)).status).toBe(403);
    expect((await chamar("contas-pagar/[id]", "GET", undefined, itens.find((i: any) => i.chave === "SALARIO:t00").contaPagarId)).status).toBe(403);
    const lista = await chamar("contas-pagar", "GET");
    expect(JSON.stringify(lista.json)).not.toContain("Colaborador 0");
    logar("semDespesa");
    expect((await lancar([pedir((await previa()).previa.linhas[0])])).status).toBe(403);
    expect((await chamar("folha/reabrir-mes", "POST", { competencia: FEV, cancelarAbertas: true })).status).toBe(403);
    logar("outra");
    expect((await previa()).fechada).toBe(false);
    expect((await chamar("folha/reabrir-mes", "POST", { competencia: FEV })).status).toBe(409);
    logar();
  });

  it("reabrir avisa o que foi lançado; a conta paga não é tocada; refeita a folha, a prévia mostra a diferença", async () => {
    const pago = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "SALARIO:t00" } } } });
    expect((await chamar("contas-pagar/[id]/pagamentos", "POST", { valor: 7200, dataPagamento: "2026-03-05", contaBancariaId: "cb1", formaPagamento: "PIX" }, pago.id)).status).toBeLessThan(300);
    const retrato = async () => JSON.stringify(await prisma.contaPagar.findUnique({ where: { id: pago.id }, include: { pagamentos: true, rateios: true } }));
    const antes = await retrato();
    const resumo = (await chamar("folha/financeiro", "GET", undefined, undefined, `?competencia=${FEV}&resumo=1`)).json;
    expect([resumo.abertas.length, resumo.pagas.map((c: any) => c.numero)]).toEqual([18, [pago.numero]]);
    const r = await chamar("folha/reabrir-mes", "POST", { competencia: FEV, cancelarAbertas: true });
    expect([r.status, r.json.canceladas.length, r.json.mantidas.length]).toEqual([200, 18, 1]);
    expect(await retrato()).toBe(antes);
    expect(await prisma.contaPagar.count({ where: { folhaItem: { isNot: null }, status: "CANCELADO", motivoCancelamento: "Folha de fevereiro de 2026 reaberta" } })).toBe(18);
    expect((await previa()).fechada).toBe(false);
    // O salário de quem já recebeu muda e a folha é fechada de novo: a paga fica com 7.200,00 e a prévia avisa
    await prisma.tecnico.update({ where: { id: "t00" }, data: { salario: 7500 } });
    await chamar("folha/fechar-mes", "POST", { competencia: FEV });
    const { previa: p } = await previa();
    const l = p.linhas.find((x: any) => x.chave === "SALARIO:t00");
    expect([l.lancada.numero, l.lancada.paga, l.valorAntes, l.valorFolha]).toEqual([pago.numero, true, 7200, 7500]);
    expect((await lancar(p.linhas.filter((x: any) => !x.lancada).map((x: any) => pedir(x)))).json.contas).toHaveLength(18);
    expect(await vivas()).toBe(19);
    expect(await retrato()).toBe(antes);
    const eventos = await prisma.empresaEvento.findMany({ where: { empresaId: "e1" } });
    expect(eventos.filter((e: any) => /folha de/.test(e.detalhe)).map((e: any) => e.usuarioId)).toEqual(expect.arrayContaining(["ana"]));
  });

  it("F7-1: regime corrigido e folha refeita: a conta da pessoa continua sendo a dela; quem saiu da folha continua à vista", async () => {
    const contas = await vivas();
    const deQuem = (p: any, id: string) => p.linhas.filter((l: any) => l.colaboradorId === id);
    const conta = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "SALARIO:t13" } }, status: { not: "CANCELADO" } } });
    await prisma.colaboradorFolha.update({ where: { colaboradorId: "t13" }, data: { regime: "AUTONOMO" } });
    await prisma.tecnico.update({ where: { id: "t12" }, data: { ativo: false } });
    await chamar("folha/fechar-mes", "POST", { competencia: FEV });
    const { previa: p } = await previa();
    expect(deQuem(p, "t13").map((l: any) => [l.item, l.lancada?.numero])).toEqual([["AUTONOMO", conta.numero]]);
    expect(deQuem(p, "t12").map((l: any) => [l.item, !!l.lancada, l.valorFolha, l.valorAntes > 0])).toEqual([["SALARIO", true, 0, true]]);
    expect(p.totais.diferenca).toBe(0);
    expect((await lancar([{ ...pedir(deQuem(p, "t13")[0]), valor: 1500 }])).status).toBe(409);
    expect(await vivas()).toBe(contas);
    // Volta como estava
    await prisma.colaboradorFolha.update({ where: { colaboradorId: "t13" }, data: { regime: "CLT" } });
    await prisma.tecnico.update({ where: { id: "t12" }, data: { ativo: true } });
    await chamar("folha/fechar-mes", "POST", { competencia: FEV });
  });

  it("mês fechado no financeiro: a folha não lança e não cancela; reaberto, lança", async () => {
    const plano = await prisma.contaPagar.findFirst({ where: { folhaItem: { is: { chave: "PLANO" } } } });
    await chamar("contas-pagar/[id]", "DELETE", { motivo: "Refazer" }, plano.id);
    expect((await chamar("contador/fechamento", "POST", { mes: FEV, acao: "FECHAR" })).status).toBe(200);
    const tela = await previa();
    expect(tela.mesFechado).toBe(true);
    const linha = pedir(tela.previa.linhas.find((l: any) => l.chave === "PLANO"));
    const r = await lancar([linha]);
    expect([r.status, r.json.codigo]).toEqual([409, "MES_FECHADO"]);
    expect((await chamar("folha/reabrir-mes", "POST", { competencia: FEV, cancelarAbertas: true })).json.codigo).toBe("MES_FECHADO");
    expect((await previa()).fechada).toBe(true);
    await chamar("contador/fechamento", "POST", { mes: FEV, acao: "REABRIR", motivo: "Plano" });
    expect((await lancar([linha])).status).toBe(201);
  });

  it("a configuração muda a prévia e não aceita cadastro de outra empresa", async () => {
    const { configDaFolha } = await import("@/lib/folha/financeiro-server");
    const { config } = await configDaFolha("e1");
    const salvar = (c: unknown) => chamar("folha/financeiro/configuracao", "PUT", c);
    expect((await salvar({ ...config, itens: { ...config.itens, VT: { ...config.itens.VT, categoriaId: "catFora" } } })).status).toBe(400);
    expect((await salvar({ ...config, itens: { ...config.itens, VT: { ...config.itens.VT, vencimento: { mes: "SEGUINTE", tipo: "UTIL", dia: 25 } } } })).status).toBe(400);
    const nova = { ...config, itens: { ...config.itens, INSS: { ...config.itens.INSS, conta: false }, FGTS: { ...config.itens.FGTS, vencimento: { mes: "SEGUINTE", tipo: "DIA", dia: 7 } } }, encargos: { "rat/sat": "OUTROS_ENCARGOS" } };
    expect((await salvar(nova)).status).toBe(200);
    await prisma.folhaLancamento.deleteMany({});
    await chamar("folha/fechar-mes", "POST", { competencia: "2026-01" });
    const { previa: p, configGravada } = await previa("2026-01");
    expect(configGravada).toBe(true);
    expect(p.linhas.find((l: any) => l.chave === "FGTS").vencimento).toBe("2026-02-06");
    expect(p.linhas.map((l: any) => l.chave).filter((c: string) => !c.includes(":"))).toEqual(["FGTS", "OUTROS_ENCARGOS", "VT", "VA", "PLANO"]);
    expect(p.informacoes.map((i: any) => i.nome)).toContain("INSS");
    expect(p.totais.diferenca).toBe(0);
  });
});
