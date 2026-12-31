/**
 * FOLHA DO MÊS — vale, benefício em cartão ou direto, item fixo e Gerar contas a pagar, com PostgreSQL real e as rotas
 * reais. "Agora" é 02/12/2026: a folha de novembro ainda não foi gerada.
 *
 * Ana ganha 3.000,00 e tem VA de 400,00; Bia ganha 2.000,00 e tem VA de 300,00; Caio é sócio, só pró-labore de 5.000,00.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_folha_mes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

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
const NOV = "2026-11", DEZ = "2026-12";
const soma = (xs: number[]) => xs.reduce((s, x) => s + Math.round(x * 100), 0) / 100;

describe.skipIf(!URL_PG)("folha do mês (PostgreSQL real)", () => {
  let prisma: any;
  const cat: Record<string, string> = {};
  const linhas = async (mes = NOV): Promise<any[]> => (await chamar("folha/financeiro", "GET", undefined, undefined, `?competencia=${mes}`)).json.previa.linhas;
  const linha = async (chave: string, mes = NOV) => (await linhas(mes)).find((l) => l.chave === chave);
  const pedir = (l: any) => ({ chave: l.chave, descricao: l.descricao, valor: l.valor, vencimento: l.vencimento, competencia: l.competencia, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, fornecedorId: l.fornecedorId, valorFolha: l.valorFolha, vale: l.vale });
  const enviar = (ls: any[], mes = NOV) => chamar("folha/financeiro", "POST", { competencia: mes, linhas: ls.map(pedir) });
  const gerar = async (mes = NOV) => enviar((await linhas(mes)).filter((l) => !l.lancada && l.valor > 0), mes);
  const vale = (p: object = {}) => chamar("folha/vales", "POST", { colaboradorId: "a", valor: 500, data: "2026-11-10", contaBancariaId: "cb1", pago: false, competencia: NOV, meses: 1, ...p });
  const reabrir = (cancelarAbertas = true, mes = NOV) => chamar("folha/reabrir-mes", "POST", { competencia: mes, cancelarAbertas });
  const vivas = async (where = {}) => (await prisma.contaPagar.findMany({ where: { empresaId: "e1", status: { not: "CANCELADO" }, ...where }, orderBy: { numero: "asc" } })).map((c: any) => Number(c.valorTotal));
  const resultado = async (mes: string) => {
    const { movimentosDoAno } = await import("@/lib/financeiro/dre-server");
    const ms = (await movimentosDoAno("e1", "competencia", 2026, new Date())).filter((m) => m.tipo === "SAIDA" && m.dia.startsWith(mes));
    return { salarios: soma(ms.filter((m) => m.categoriaId === cat["Salários"]).map((m) => m.valor)), vales: soma(ms.filter((m) => m.categoriaId === cat["Adiantamento Salarial"]).map((m) => m.valor)) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Vento Norte", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: ["ana", "semFolha", "semDespesa", "outra"].map((id) => ({ id, empresaId: id === "outra" ? "e2" : "e1", nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", padrao: true } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, "e1");
    for (const c of await prisma.categoriaFinanceira.findMany({ where: { empresaId: "e1", grupo: false } })) cat[c.nome] = c.id;
    await prisma.modeloEncargos.create({ data: { empresaId: "e1", nome: "CLT", regime: "CLT", padrao: true, itens: [{ nome: "FGTS", percentual: 8 }] } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    logar();
    await prisma.contaPagar.deleteMany({}); await prisma.folhaFinanceiro.deleteMany({}); await prisma.folhaSnapshot.deleteMany({});
    await prisma.tecnico.deleteMany({}); await prisma.configuracao.deleteMany({});
    for (const [i, [id, nome, salario, va]] of ([["a", "Ana Prado", 3000, 400], ["b", "Bia Reis", 2000, 300], ["c", "Caio Neves", null, null]] as const).entries()) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: String(i).padStart(11, "0"), telefone: "62999990000", salario, folha: { create: { empresaId: "e1", regime: "CLT", valeAlimentacao: va } } } });
    }
    await prisma.folhaItemFixo.create({ data: { id: "pro", empresaId: "e1", colaboradorId: "c", nome: "Pró-labore", valor: 5000, categoriaId: cat["Pró-labore"], comEncargos: false, criadoPorNome: "Ana" } });
  });

  it("vale neste mês: conta em Adiantamento Salarial para a pessoa; a folha vem marcada e já descontada; salário e vale dão o salário", async () => {
    const r = await vale();
    expect([r.status, r.json.competencia], JSON.stringify(r.json)).toEqual([201, NOV]);
    const conta = await prisma.contaPagar.findUnique({ where: { id: r.json.conta.id } });
    expect([Number(conta.valorTotal), conta.status, conta.tecnicoId, conta.categoriaId, conta.fornecedor, conta.descricao]).toEqual([500, "PENDENTE", "a", cat["Adiantamento Salarial"], "Ana Prado", "Adiantamento de salário de 10/11/2026"]);
    const l = await linha("SALARIO:a");
    expect([l.valorFolha, l.vale, l.valor, l.manuais]).toEqual([3000, 500, 2500, []]);
    const g = await gerar();
    expect(g.status, JSON.stringify(g.json)).toBe(201);
    expect(await prisma.folhaSnapshot.count({ where: { competencia: NOV } })).toBe(3);
    expect(await vivas({ tecnicoId: "a" })).toEqual([500, 2500]);
    expect(await resultado(NOV)).toEqual({ salarios: 4500, vales: 500 });
    // Dezembro não desconta de novo
    expect((await linha("SALARIO:a", DEZ)).vale).toBe(0);
  });

  it("o vale vai para o centro de custo do salário na configuração da folha: salário e vale somam no mesmo centro", async () => {
    await prisma.centroCusto.createMany({ data: [{ id: "sede", empresaId: "e1", nome: "Sede" }, { id: "velho", empresaId: "e1", nome: "Antigo", ativo: false }], skipDuplicates: true });
    const { configDaFolha } = await import("@/lib/folha/financeiro-server");
    const comCentro = async (centroCustoId: string) => {
      const { config } = await configDaFolha("e1");
      const folhaFinanceiro = { ...config, itens: { ...config.itens, SALARIO: { ...config.itens.SALARIO, centroCustoId } } } as any;
      await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", folhaFinanceiro }, update: { folhaFinanceiro } });
    };
    const centroDo = async (r: any) => (await prisma.contaPagar.findUnique({ where: { id: r.json.conta.id } })).centroCustoId;
    expect(await centroDo(await vale())).toBeNull();
    await prisma.contaPagar.deleteMany({});
    await comCentro("sede");
    expect(await centroDo(await vale())).toBe("sede");
    await gerar();
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const d: any = await dreCentrosDaEmpresa("e1", { mes: NOV }, new Date());
    const linhaSalarios = d.linhas.flatMap((l: any) => (l.tipo === "resultado" ? [] : l.secao.grupos.flatMap((g: any) => g.categorias))).filter((c: any) => /Salários$|Adiantamento Salarial$/.test(c.nome ?? c.rotulo));
    const sede = d.colunas.findIndex((c: any) => c.id === "sede");
    // Ana 2.500,00 de salário + 500,00 de vale + Bia 2.000,00
    expect(soma(linhaSalarios.map((c: any) => Math.abs(c.valores[sede])))).toBe(5000);
    // Centro inativo não recebe conta nova
    await prisma.contaPagar.deleteMany({}); await prisma.folhaFinanceiro.deleteMany({});
    await comCentro("velho");
    expect(await centroDo(await vale())).toBeNull();
  });

  it("vale em 3 meses: cada folha desconta a parte dela, e o centavo fecha", async () => {
    await vale({ valor: 1000, meses: 3 });
    expect((await linha("SALARIO:a")).vale).toBe(333.33);
    await gerar();
    expect((await linha("SALARIO:a", DEZ)).vale).toBe(333.34);
    vi.setSystemTime(new Date("2027-01-20T15:00:00.000Z"));
    try {
      await gerar(DEZ);
      expect((await linha("SALARIO:a", "2027-01")).vale).toBe(333.33);
      await gerar("2027-01");
      expect(soma((await prisma.folhaValeDesconto.findMany()).map((d: any) => Number(d.valor)))).toBe(1000);
    } finally { vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z")); }
  });

  it("vale cancelado antes de gerar: o desconto sai; depois de gerar, pela conta, pelo lote e pelo valor, pede para reabrir o mês", async () => {
    const primeiro = await vale();
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, primeiro.json.conta.id)).status).toBe(200);
    expect((await linha("SALARIO:a")).valor).toBe(3000);
    const { json: { conta } } = await vale();
    await gerar();
    const motivo = "Adiantamento de salário já descontado na folha de novembro de 2026. Reabra o mês para cancelar.";
    const c = await chamar("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, conta.id);
    expect([c.status, c.json.erro]).toEqual([409, motivo]);
    const lote = await chamar("contas-pagar/lote", "POST", { acao: "cancelar", ids: [conta.id], motivo: "Engano" });
    expect([lote.json.feitas, lote.json.ignoradas?.map((i: any) => i.motivo)]).toEqual([[], [motivo]]);
    const menor = await chamar("contas-pagar/[id]", "PUT", { valorTotal: 300 }, conta.id);
    expect([menor.status, menor.json.erro]).toEqual([409, "Adiantamento de salário com R$ 500,00 já descontados na folha de novembro de 2026. Reabra o mês para baixar o valor.".replace("R$ ", "R$\u00a0")]);
    expect((await chamar("contas-pagar/[id]", "PUT", { tecnicoId: "b", fornecedorId: null }, conta.id)).status).toBe(409);
    expect((await reabrir()).status).toBe(200);
    expect(await prisma.folhaValeDesconto.count()).toBe(0);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, conta.id)).status).toBe(200);
    expect((await linha("SALARIO:a")).vale).toBe(0);
  });

  it("vale maior que o valor a pagar: sem conta de salário no mês, e o resto passa para o seguinte", async () => {
    await vale({ valor: 3500 });
    const l = await linha("SALARIO:a");
    expect([l.vale, l.valor, l.vales[0].devido]).toEqual([3000, 0, 3500]);
    expect((await gerar()).status).toBe(201);
    expect(await vivas({ tecnicoId: "a" })).toEqual([3500]);
    const dez = await linha("SALARIO:a", DEZ);
    expect([dez.vale, dez.valor]).toEqual([500, 2500]);
    expect((await gerar(DEZ)).status).toBe(201);
    expect(await vivas({ tecnicoId: "a" })).toEqual([3500, 2500]);
  });

  it("mês já gerado: o vale vai para o seguinte, com a competência dele", async () => {
    await gerar();
    const r = await vale({ data: "2026-11-28" });
    expect(r.json.competencia).toBe(DEZ);
    expect((await prisma.contaPagar.findUnique({ where: { id: r.json.conta.id } })).dataCompetencia.toISOString().slice(0, 10)).toBe("2026-12-01");
    const l = await linha("SALARIO:a");
    expect([l.valor, l.vale, l.valorAntes]).toEqual([3000, 0, null]);
    expect((await linha("SALARIO:a", DEZ)).vale).toBe(500);
    // Quem não teve a conta gerada no mês (Bia, cancelada) recebe o desconto nele
    const bia = await linha("SALARIO:b");
    await chamar("contas-pagar/[id]", "DELETE", { motivo: "Refazer" }, bia.lancada.id);
    expect((await vale({ colaboradorId: "b" })).json.competencia).toBe(NOV);
  });

  it("vale já pago: a conta nasce paga pela conta escolhida; com aprovação exigida, só em aberto; sem conta, recusa no campo", async () => {
    const { json: { conta } } = await vale({ pago: true });
    const c = await prisma.contaPagar.findUnique({ where: { id: conta.id }, include: { pagamentos: true } });
    expect([c.status, Number(c.pagamentos[0].valor), c.pagamentos[0].contaBancariaId]).toEqual(["PAGO_TOTAL", 500, "cb1"]);
    const sem = await vale({ pago: true, contaBancariaId: null });
    expect([sem.status, Object.keys(sem.json.campos)]).toEqual([400, ["contaBancariaId"]]);
    await prisma.configuracao.create({ data: { empresaId: "e1", pagarExigeAprovacao: true } });
    expect((await vale({ pago: true })).status).toBe(409);
    expect((await vale()).status).toBe(201);
  });

  it("dois cliques em Gerar: um fecha e cria tudo, o outro é recusado", async () => {
    await vale();
    const marcadas = (await linhas()).filter((l) => l.valor > 0);
    const rs = await Promise.all([enviar(marcadas), enviar(marcadas), enviar(marcadas)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await prisma.folhaFinanceiroItem.count()).toBe(marcadas.length);
    expect(await prisma.folhaSnapshot.count({ where: { competencia: NOV } })).toBe(3);
    expect(await prisma.folhaValeDesconto.count()).toBe(1);
  });

  it("tudo ou nada: a folha ou o vale mudou depois da prévia, nada é criado e o mês continua aberto", async () => {
    const vistas = (await linhas()).filter((l) => l.valor > 0);
    await vale();
    const r = await enviar(vistas);
    expect([r.status, r.json.erro]).toEqual([409, "A folha mudou depois da prévia. Atualize a tela."]);
    expect([await prisma.folhaSnapshot.count(), await prisma.folhaFinanceiroItem.count()]).toEqual([0, 0]);
    const futuro = await chamar("folha/financeiro", "POST", { competencia: "2027-01", linhas: vistas.map(pedir) });
    expect(futuro.status).toBe(400);
  });

  it("reabrir: a conta paga fica, com o vale dela; quem teve a conta cancelada volta a dever o vale", async () => {
    await vale(); await vale({ colaboradorId: "b", valor: 200 });
    await gerar();
    const ana = await linha("SALARIO:a");
    expect((await chamar("contas-pagar/[id]/pagamentos", "POST", { valor: 2500, dataPagamento: "2026-12-02", contaBancariaId: "cb1" }, ana.lancada.id)).status).toBeLessThan(300);
    const r = await reabrir();
    expect(r.json.mantidas.map((c: any) => c.numero)).toEqual([ana.lancada.numero]);
    expect((await prisma.folhaValeDesconto.findMany()).map((d: any) => d.colaboradorId)).toEqual(["a"]);
    const [a, b] = [await linha("SALARIO:a"), await linha("SALARIO:b")];
    expect([!!a.lancada, a.vale, !!b.lancada, b.vale, b.valor]).toEqual([true, 500, false, 200, 1800]);
    expect((await gerar()).status).toBe(201);
    expect(await vivas({ tecnicoId: "b" })).toEqual([200, 1800]);
  });

  it("benefício no cartão: uma conta com a operadora; direto na ficha ou só no mês: uma conta da pessoa, em sigilo", async () => {
    expect([(await linha("VA")).valor, (await linha("VA")).pessoas]).toEqual([700, 2]);
    const ficha = (await chamar("folha/colaboradores/[id]", "GET", undefined, "a")).json.folha;
    expect((await chamar("folha/colaboradores/[id]", "PUT", { ...ficha, beneficiosPagoEm: { VA: "DIRETO" } }, "a")).status).toBe(200);
    expect((await chamar("folha/ajustes", "PUT", { tipo: "PAGO_EM", colaboradorId: "b", competencia: NOV, referencia: "VA", pagoEm: "DIRETO" })).status).toBe(200);
    expect((await linhas()).filter((l) => l.item === "VA").map((l) => [l.chave, l.valor, l.favorecido])).toEqual([["VA:a", 400, "Ana Prado"], ["VA:b", 300, "Bia Reis"]]);
    // Bia só em novembro; em dezembro ela volta para o cartão
    expect((await linhas(DEZ)).filter((l) => l.item === "VA").map((l) => [l.chave, l.valor])).toEqual([["VA", 300], ["VA:a", 400]]);
    await gerar();
    const itens = await prisma.folhaFinanceiroItem.findMany({ where: { item: "VA" }, orderBy: { chave: "asc" }, include: { contaPagar: true } });
    expect(itens.map((i: any) => [i.sigilosa, i.contaPagar.tecnicoId, i.contaPagar.categoriaId])).toEqual([[true, "a", cat["Vale-Alimentação"]], [true, "b", cat["Vale-Alimentação"]]]);
    // Mês fechado: o ajuste não muda mais
    expect((await chamar("folha/ajustes", "PUT", { tipo: "PAGO_EM", colaboradorId: "b", competencia: NOV, referencia: "VA", pagoEm: null })).status).toBe(409);
  });

  it("benefício direto pelo padrão da empresa, com a exceção da ficha no cartão; mudar o padrão não mexe no mês gerado", async () => {
    const { configDaFolha } = await import("@/lib/folha/financeiro-server");
    const { config } = await configDaFolha("e1");
    const com = (pagoEm: string) => chamar("folha/financeiro/configuracao", "PUT", { ...config, itens: { ...config.itens, VA: { ...config.itens.VA, pagoEm } } });
    expect((await com("DIRETO")).status).toBe(200);
    const ficha = (await chamar("folha/colaboradores/[id]", "GET", undefined, "b")).json.folha;
    await chamar("folha/colaboradores/[id]", "PUT", { ...ficha, beneficiosPagoEm: { VA: "CARTAO" } }, "b");
    const va = async () => (await linhas()).filter((l) => l.item === "VA").map((l) => [l.chave, l.valorFolha]);
    expect(await va()).toEqual([["VA", 300], ["VA:a", 400]]);
    await gerar();
    await com("CARTAO");
    expect(await va()).toEqual([["VA", 300], ["VA:a", 400]]);
  });

  it("item fixo: pró-labore sem encargo e na categoria dele; assiduidade tirada só no mês; cada um na sua categoria", async () => {
    const ficha = (await chamar("folha/colaboradores/[id]", "GET", undefined, "a")).json.folha;
    const itensFixos = [{ nome: "Assiduidade", valor: "150,00", categoriaId: cat["Gratificações e Benefícios"], comEncargos: true }, { nome: "Pró-labore", valor: 100, categoriaId: null, comEncargos: true }];
    const salvo = await chamar("folha/colaboradores/[id]", "PUT", { ...ficha, itensFixos }, "a");
    expect(salvo.json.folha.itensFixos.map((i: any) => [i.nome, i.valor, i.comEncargos])).toEqual([["Assiduidade", 150, true], ["Pró-labore", 100, false]]);
    const de = async (chave: string) => (await linha(chave))?.valorFolha;
    // FGTS: 8% de 3.150,00 + 8% de 2.000,00; os pró-labores ficam fora
    expect([await de("SALARIO:a"), await de("SALARIO:c"), await de("FGTS")]).toEqual([3250, 5000, 412]);
    const assiduidade = salvo.json.folha.itensFixos[0].id;
    const fora = (valor: boolean) => chamar("folha/ajustes", "PUT", { tipo: "ITEM_FORA", colaboradorId: "a", competencia: NOV, referencia: assiduidade, fora: valor });
    expect((await fora(true)).status).toBe(200);
    expect([await de("SALARIO:a"), (await linha("SALARIO:a", DEZ)).valorFolha]).toEqual([3100, 3250]);
    await fora(false);
    await gerar();
    const conta = await prisma.contaPagar.findFirst({ where: { tecnicoId: "a", folhaItem: { is: { item: "SALARIO" } } }, include: { rateios: true } });
    expect(conta.rateios.map((r: any) => [r.categoriaId, Number(r.valor)]).sort()).toEqual([[cat["Salários"], 3100], [cat["Gratificações e Benefícios"], 150]].sort());
    expect((await prisma.contaPagar.findFirst({ where: { tecnicoId: "c" } })).categoriaId).toBe(cat["Pró-labore"]);
    // Tirar da ficha não muda o mês gerado
    await chamar("folha/colaboradores/[id]", "PUT", { ...ficha, itensFixos: [] }, "a");
    expect([await de("SALARIO:a"), (await linha("SALARIO:a", DEZ)).valorFolha]).toEqual([3250, 3000]);
  });

  it("permissão e empresa: sem a folha, 403 em tudo e a conta do vale não abre; sem Fluxo de caixa não lança; outra empresa não acha", async () => {
    const { json: { conta } } = await vale();
    logar("semFolha");
    expect([(await vale()).status, (await chamar("folha/vales", "GET", undefined, undefined, "?colaboradorId=a")).status, (await chamar("folha/ajustes", "PUT", {})).status]).toEqual([403, 403, 403]);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "x" }, conta.id)).status).toBeGreaterThanOrEqual(403);
    logar("semDespesa");
    expect([(await vale()).status, (await chamar("folha/vales", "GET", undefined, undefined, "?colaboradorId=a")).status]).toEqual([403, 200]);
    logar("outra");
    expect((await vale()).status).toBe(400);
    expect((await chamar("folha/vales", "GET", undefined, undefined, "?colaboradorId=a")).json.vales).toEqual([]);
    expect((await chamar("folha/ajustes", "PUT", { tipo: "ITEM_FORA", colaboradorId: "c", competencia: NOV, referencia: "pro", fora: true })).status).toBe(404);
  });

  it("aviso no sino: nos dias antes do salário, até gerar; só para quem tem a folha, sem nome nem valor", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { itemPendencia } = await import("@/lib/alertas/pendencias");
    const aviso = async (o: { folha?: boolean; empresaId?: string; agora?: Date } = {}) => {
      const permissoes = permissoesTotais();
      if (o.folha === false) permissoes.financeiro.folha = false;
      const d = await contarSino({ empresaId: o.empresaId ?? "e1", usuarioId: "ana", filtroTecnico: {}, agora: o.agora ?? new Date(), painel: true, escopo: escopoDoSino({ permissoes, role: "OPERADOR", restrito: false }) } as any);
      return { bruto: d.foraDoNumero.folhaAGerar, item: itemPendencia("folhaAGerar", d as any) };
    };
    // O 5º dia útil de dezembro cai no sábado, 05/12: o salário vence na sexta, 04/12. Aviso de fábrica: 3 dias antes
    expect((await aviso({ agora: new Date("2026-11-30T15:00:00.000Z") })).bruto).toBeUndefined();
    const perto = { agora: new Date("2026-12-01T15:00:00.000Z") };
    const a = await aviso(perto);
    expect(a.bruto).toEqual({ competencia: NOV, dias: 3 });
    expect(a.item).toMatchObject({ rotulo: "Folha do mês a gerar", valor: 1, href: "/financeiro/folha-do-mes?mes=2026-11", detalhe: "salário vence em 3 dias" });
    expect((await aviso({ ...perto, folha: false })).bruto).toBeUndefined();
    expect((await aviso({ ...perto, empresaId: "e2" })).bruto).toBeUndefined();
    await gerar();
    expect((await aviso(perto)).bruto).toBeUndefined();
  });
});
