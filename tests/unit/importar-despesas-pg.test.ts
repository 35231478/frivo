/**
 * Contas a pagar — Importar ▾ › Por planilha manualmente, com as rotas reais e o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`). O molde é tests/unit/importar-receitas-pg.test.ts:
 *  - a prévia não grava; a confirmação cria pelo MESMO caminho da Nova despesa (número CP- da mesma sequência, os
 *    mesmos campos, conta padrão, competência = vencimento quando vazia) e registra o lote;
 *  - a 2ª rodada não duplica; fornecedor, categoria e conta de OUTRA empresa = erro na linha;
 *  - a linha com data do pagamento entra paga como o "Informar pagamento" da linha;
 *  - desfazer cancela a despesa sem movimento (estornando o pagamento da importação); a com movimento fica;
 *  - sem Financeiro › Fluxo de caixa = 403.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/importar-despesas-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { corrigindoErros } from "../util/importacao-corrigida";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_importar_despesas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Zé", email: "ze@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const CNPJ_A = "11222333000181", CNPJ_X = "45723174000110";

type Planilha = (string | number | null)[][];
const csv = (linhas: Planilha, nome = "despesas.csv") => new File([gerarCsv(linhas.map((l) => l.map((c) => (c == null ? "" : String(c)))))], nome, { type: "text/csv" });
const CAB = ["fornecedor", "descricao", "valor", "vencimento", "data_de_competencia", "categoria", "centro_de_custo", "conta_de_pagamento", "forma_de_pagamento", "codigo_de_referencia", "observacao", "data_do_pagamento"];
const L = (o: Partial<Record<(typeof CAB)[number], string>> = {}) => {
  const b: Record<string, string> = { fornecedor: "11.222.333/0001-81", descricao: "Compra de gás refrigerante", valor: "687,14", vencimento: "10/01/2027", categoria: "Materiais aplicados", ...o };
  return CAB.map((k) => b[k] ?? "");
};

async function enviarPlanilha(arquivo: File, etapa: "previa" | "confirmar" = "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/importacao/despesas", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "despesas" }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const importar = corrigindoErros(enviarPlanilha);
async function previaDesfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/route");
  const res: Response = await mod.GET(new Request(`http://localhost/api/importacao/lotes/${id}`), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function desfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  const res: Response = await mod.POST(new Request(`http://localhost/api/importacao/lotes/${id}/desfazer`, { method: "POST" }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
/** A Nova despesa (o formulário) e o "Informar pagamento" da linha, pelas rotas reais */
async function novaDespesa(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/contas-pagar/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/contas-pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function informarPagamento(id: string, corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/contas-pagar/[id]/pagamentos/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/contas-pagar/${id}/pagamentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const errosDe = (r: any) => Object.fromEntries((r.json.analise ? r.json.analise.linhas.filter((l: any) => l.status === "erro") : r.json.erros ?? []).map((e: any) => [e.linha, e.erros.join(" | ")]));
const foraDe = (r: any) => Object.fromEntries((r.json.analise ? r.json.analise.linhas.filter((l: any) => l.status === "fora") : r.json.fora ?? []).map((e: any) => [e.linha, e.erros.join(" | ")]));
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe.skipIf(!URL_PG)("Contas a pagar — importar despesas por planilha (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  const contas = () => prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all([
      import("@/app/api/importacao/[entidade]/route"), import("@/app/api/importacao/lotes/[id]/route"), import("@/app/api/importacao/lotes/[id]/desfazer/route"),
      import("@/app/api/contas-pagar/route"), import("@/app/api/contas-pagar/[id]/pagamentos/route"),
    ]);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "pagamentoContaPagar", "contaPagarEvento", "contaPagar", "numeracao", "contaBancaria", "centroCusto", "categoriaFinanceira", "fornecedor", "empresaModulo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    esquecerModulos();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Ana", email: "ana@x.com", senha: "x" }] });
    // Dados fictícios: dois fornecedores da empresa e um da OUTRA (o CNPJ_X só existe lá)
    await prisma.fornecedor.createMany({ data: [
      { id: "fA", empresaId: "e1", nome: "Clima Rio (fictícia)", documento: CNPJ_A },
      { id: "fB", empresaId: "e1", nome: "Posto Beta (fictício)" },
      { id: "fX", empresaId: "e2", nome: "Fornecedor da outra", documento: CNPJ_X },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catM", empresaId: "e1", nome: "Materiais aplicados", tipo: "DESPESA" },
      { id: "catR", empresaId: "e1", nome: "Receitas de Serviços", tipo: "RECEITA" },
      { id: "catX", empresaId: "e2", nome: "Despesa da outra", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "cc1", empresaId: "e1", nome: "Obras" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbP", empresaId: "e1", nome: "Banco Fictício", padrao: true },
      { id: "cbC", empresaId: "e1", nome: "Caixa" },
      { id: "cbX", empresaId: "e2", nome: "Conta da outra" },
    ] });
    logar();
  });

  it("prévia não grava; a confirmação cria como a Nova despesa (mesma sequência, mesmos campos, conta padrão) e registra o lote", async () => {
    const nova = await novaDespesa({ fornecedorId: "fA", descricao: "Visita avulsa", valorTotal: 300, dataVencimento: "2027-01-05", dataCompetencia: "2027-01-05", categoriaId: "catM" });
    expect(nova.status).toBe(201);

    const planilha = csv([CAB, L({ forma_de_pagamento: "pix", codigo_de_referencia: "NF 98477", observacao: "Parcela 2/3" }), L({ fornecedor: "posto beta (FICTÍCIO)", descricao: "Combustível", valor: "5000", vencimento: "2027-02-15", data_de_competencia: "01/01/2027", centro_de_custo: "obras", conta_de_pagamento: "Caixa" }), L({ fornecedor: "", descricao: "Tarifa bancária", valor: "12,50" })]);
    const pv = await importar(planilha, "previa");
    expect(pv.status).toBe(200);
    expect(pv.json.analise.resumo).toMatchObject({ total: 3, criar: 3, erros: 0 });
    expect(await prisma.contaPagar.count()).toBe(1);

    const r = await importar(planilha);
    expect(r.json).toMatchObject({ criados: 3, atualizados: 0, comErro: 0 });
    const [n, a, b, t] = await contas();
    const seq = (x: any) => Number(x.numero.replace(/\D/g, ""));
    expect([seq(a), seq(b), seq(t)]).toEqual([seq(n) + 1, seq(n) + 2, seq(n) + 3]);
    expect(a).toMatchObject({
      fornecedorId: "fA", fornecedor: "Clima Rio (fictícia)", fornecedorCnpj: CNPJ_A, descricao: "Compra de gás refrigerante", status: "PENDENTE",
      categoriaId: "catM", contaBancariaId: "cbP", formaPagamento: "PIX", codigoReferencia: "NF 98477", observacao: "Parcela 2/3", criadoPorId: "u1",
    });
    expect([Number(a.valorTotal), Number(a.saldoRestante), Number(a.valorPago)]).toEqual([687.14, 687.14, 0]);
    expect([dia(a.dataVencimento), dia(a.dataCompetencia)]).toEqual(["2027-01-10", "2027-01-10"]);
    expect(b).toMatchObject({ fornecedorId: "fB", centroCustoId: "cc1", contaBancariaId: "cbC" });
    expect([dia(b.dataVencimento), dia(b.dataCompetencia)]).toEqual(["2027-02-15", "2027-01-01"]);
    expect(t).toMatchObject({ fornecedorId: null, fornecedor: "", descricao: "Tarifa bancária" });
    // Os mesmos campos que a Nova despesa grava
    const campos = (x: any) => Object.keys(x).filter((k) => x[k] !== null).sort();
    expect(campos(a).filter((k) => !["formaPagamento", "codigoReferencia", "observacao"].includes(k))).toEqual(campos(n));
    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "despesas" }, include: { itens: true } });
    expect(lote).toMatchObject({ arquivo: "despesas.csv", criados: 3 });
    expect(lote.itens.map((i: any) => `${i.entidade}:${i.acao}`)).toEqual(["despesas:CRIADO", "despesas:CRIADO", "despesas:CRIADO"]);

    // A 2ª rodada não duplica
    const pv2 = await importar(planilha, "previa");
    expect(pv2.json.analise.resumo).toMatchObject({ criar: 0, erros: 0, fora: 3 });
    expect(foraDe(pv2)[2]).toMatch(/^Já lançada: CP-.* \(mesmo fornecedor, código de referência e vencimento\)/);
  });

  it("fornecedor, categoria e conta de OUTRA empresa = erro na linha; a categoria de receita também", async () => {
    const r = await importar(csv([CAB, L({ fornecedor: CNPJ_X }), L({ categoria: "Despesa da outra" }), L({ conta_de_pagamento: "Conta da outra" }), L({ categoria: "Receitas de Serviços" }), L({ descricao: "Esta entra" })]));
    expect(r.json).toMatchObject({ criados: 1, comErro: 4 });
    const e = errosDe(r);
    expect(e[2]).toBe("fornecedor: nenhum fornecedor com o CNPJ 45.723.174/0001-10 nesta empresa. Cadastre o fornecedor antes (ou deixe vazio).");
    expect(e[3]).toMatch(/^categoria “Despesa da outra” não existe/);
    expect(e[4]).toMatch(/^conta_de_pagamento “Conta da outra” não existe/);
    expect(e[5]).toBe("categoria: “Receitas de Serviços” é uma categoria de receita.");
    expect(await prisma.contaPagar.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("paga pela planilha = o mesmo que o 'Informar pagamento' da linha", async () => {
    const nova = await novaDespesa({ fornecedorId: "fB", descricao: "Comparação", valorTotal: 687.14, dataVencimento: "2027-01-10", categoriaId: "catM" });
    expect((await informarPagamento(nova.json.id, { valor: 687.14, dataPagamento: "2026-12-05", formaPagamento: "PIX" })).status).toBe(201);
    const r = await importar(csv([CAB, L({ data_do_pagamento: "05/12/2026", forma_de_pagamento: "PIX" })]));
    expect(r.json).toMatchObject({ criados: 1, comErro: 0 });
    expect(r.json.observacoes.join(" ")).toMatch(/1 despesa entrou paga/);
    const linha = await prisma.contaPagar.findUnique({ where: { id: nova.json.id }, include: { pagamentos: true } });
    const imp = await prisma.contaPagar.findFirst({ where: { fornecedorId: "fA" }, include: { pagamentos: true } });
    const resumo = (c: any) => ({
      status: c.status, valorPago: Number(c.valorPago), saldoRestante: Number(c.saldoRestante), dataPagamento: dia(c.dataPagamento),
      pagamentos: c.pagamentos.map((x: any) => ({ valor: Number(x.valor), data: dia(x.dataPagamento), contaBancariaId: x.contaBancariaId, banco: x.banco, formaPagamento: x.formaPagamento, usuarioId: x.usuarioId })),
    });
    expect(resumo(imp)).toEqual(resumo(linha));
    expect(resumo(imp)).toMatchObject({ status: "PAGO_TOTAL", valorPago: 687.14, saldoRestante: 0, dataPagamento: "2026-12-05" });
    expect(imp.pagamentos[0].observacao).toBe("Pagamento importado por planilha");
  });

  it("desfazer: cancela a sem movimento (estornando o pagamento da importação); a com movimento fica; desfeita, importa de novo", async () => {
    const r = await importar(csv([CAB, L({ descricao: "Parada" }), L({ descricao: "Paga na planilha", data_do_pagamento: "05/12/2026" }), L({ descricao: "Paga depois" }), L({ descricao: "Agendada" })]));
    expect(r.json.criados).toBe(4);
    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "despesas" } });
    const por = (d: string) => prisma.contaPagar.findFirst({ where: { descricao: d }, include: { pagamentos: true } });
    expect((await informarPagamento((await por("Paga depois")).id, { valor: 100, dataPagamento: "2026-12-15" })).status).toBe(201);
    await prisma.contaPagar.updateMany({ where: { descricao: "Agendada" }, data: { agendadoEm: new Date() } });

    const p = (await previaDesfazer(lote.id)).json;
    expect(p.apagar.map((x: any) => x.rotulo.replace(/^CP-\d+ — /, "")).sort()).toEqual(["Paga na planilha — Clima Rio (fictícia)", "Parada — Clima Rio (fictícia)"]);
    expect(p.ficam.find((f: any) => /Paga depois/.test(f.rotulo)).motivos.join(" ")).toMatch(/pagamentos depois da importação: 1/);
    expect(p.ficam.find((f: any) => /Agendada/.test(f.rotulo)).motivos.join(" ")).toMatch(/pagamento agendado/);
    expect(p.nota).toMatch(/Conta lançada não se apaga/);

    expect((await desfazer(lote.id)).json).toMatchObject({ apagados: 2 });
    expect(await por("Parada")).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Importação desfeita (Implantação › Importações)" });
    const paga = await por("Paga na planilha");
    expect(paga.status).toBe("CANCELADO");
    expect(paga.pagamentos[0].estornadoEm).not.toBeNull();
    expect((await prisma.contaPagarEvento.findMany({ where: { contaPagarId: paga.id } })).map((e: any) => e.tipo)).toEqual(["CANCELADA"]);
    expect((await por("Paga depois")).status).toBe("PAGO_PARCIAL");
    expect((await por("Agendada")).status).toBe("PENDENTE");

    const pv = await importar(csv([CAB, L({ descricao: "Parada" })]), "previa");
    expect(pv.json.analise.resumo).toMatchObject({ criar: 1, erros: 0 });
  });

  it("a despesa importada em atraso, que só foi marcada como vencida, continua podendo ser desfeita; a editada na tela fica", async () => {
    const r = await importar(csv([CAB, L({ descricao: "Vencida", vencimento: "10/11/2026" }), L({ descricao: "Editada", vencimento: "10/11/2026" })]));
    expect(r.json.criados).toBe(2);
    await prisma.$executeRaw`UPDATE importacao_lotes SET criado_em = criado_em - interval '1 day'`;
    // Abrir Contas a pagar (ou o Painel) marca as vencidas
    await prisma.contaPagar.updateMany({ where: { empresaId: "e1", status: "PENDENTE" }, data: { status: "VENCIDO" } });
    const editada = await prisma.contaPagar.findFirst({ where: { descricao: "Editada" } });
    await prisma.contaPagarEvento.create({ data: { empresaId: "e1", contaPagarId: editada.id, tipo: "EDITADA", detalhe: "Valor", usuarioId: "u1" } });

    const lote = await prisma.importacaoLote.findFirst({ where: { entidade: "despesas" } });
    const p = (await previaDesfazer(lote.id)).json;
    expect(p.apagar.map((x: any) => x.rotulo)).toEqual([expect.stringMatching(/Vencida/)]);
    expect(p.ficam.map((x: any) => x.rotulo)).toEqual([expect.stringMatching(/Editada/)]);
    expect((await desfazer(lote.id)).json).toMatchObject({ apagados: 1 });
    expect((await prisma.contaPagar.findFirst({ where: { descricao: "Vencida" } })).status).toBe("CANCELADO");
  });

  it("permissão: sem Financeiro › Fluxo de caixa = 403; módulo Financeiro desligado não importa", async () => {
    logar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    const planilha = csv([CAB, L()]);
    expect((await importar(planilha, "previa")).status).toBe(403);
    expect((await importar(planilha)).status).toBe(403);
    logar();
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "financeiro", ativo: false } });
    esquecerModulos();
    expect((await importar(planilha)).status).toBe(403);
    expect(await prisma.contaPagar.count()).toBe(0);
  });
});
