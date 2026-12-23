/**
 * ORÇAMENTOS 18c: as despesas do orçamento pelas rotas reais, com o Prisma real num PostgreSQL real:
 *  - incluir, alterar e remover refazem o total das despesas e o total geral (sem desconto e sem ISS);
 *  - salvar o formulário do orçamento e editar uma linha não perdem as despesas nem tiram do total;
 *  - travas: só no rascunho, com Orçamentos › Editar, na empresa da sessão; dados ruins são recusados;
 *  - a fatura do orçamento aprovado leva as despesas ("Despesa — ...") e fecha no total geral.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/orcamento-despesas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_desp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes } };
};
const sem = (...pares: [string, string][]) => {
  const p = permissoesTotais() as any;
  for (const [m, a] of pares) p[m] = { ...p[m], [a]: false };
  return p as Permissoes;
};

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

// serviços 1000 − 10% = 900 + ISS 5% = 945; produtos 200 − 20 = 180 → 1125 sem despesas
const ORC = {
  nome: "Instalação (fictícia)", clienteId: "c1", tipo: "COMUM", ordensServicoIds: [],
  servicos: [{ descricao: "Instalação de split", quantidade: 2, valorUnitario: 500 }],
  produtos: [{ descricao: "Suporte de parede", quantidade: 4, valorUnitario: 50 }],
  descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 20, tipoDescontoProdutos: "VALOR",
};

describe.skipIf(!URL_PG)("Orçamento 18c: despesas (PostgreSQL real)", () => {
  let prisma: any;
  let orcId = "";
  let despId = "";
  const totais = async () => {
    const o = await prisma.orcamento.findUnique({ where: { id: orcId }, select: { totalDespesas: true, totalGeral: true } });
    return [Number(o.totalDespesas), Number(o.totalGeral)];
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["orcamentos", "orcamentos/[id]", "orcamentos/[id]/despesas", "orcamentos/[id]/despesas/[despesaId]", "orcamentos/[id]/linhas/[linhaId]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@ficticio.test", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@ficticio.test", senha: "x" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste (fictício)", cpfCnpj: "11222333000181" } });
    logar();
    const r = await chamar("orcamentos", "POST", ORC);
    expect(r.status).toBe(201);
    orcId = r.json.id;
    expect(await totais()).toEqual([0, 1125]);
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("incluir: grava a despesa e soma no total geral, sem desconto e sem ISS", async () => {
    let r = await chamar("orcamentos/[id]/despesas", "POST", { descricao: " Deslocamento ", quantidade: 2, valorUnitario: 75.5 }, { id: orcId });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ ok: true, totalDespesas: 151, totalGeral: 1276, despesa: { descricao: "Deslocamento", quantidade: 2, valorUnitario: 75.5, valorTotal: 151, observacao: null } });
    despId = r.json.despesa.id;
    r = await chamar("orcamentos/[id]/despesas", "POST", { descricao: "Pedágio", quantidade: 1, valorUnitario: 24, observacao: "ida e volta" }, { id: orcId });
    expect(r.json.totalGeral).toBe(1300);
    expect(await totais()).toEqual([175, 1300]);
    const ordens = (await prisma.orcamentoDespesa.findMany({ where: { orcamentoId: orcId }, orderBy: { ordem: "asc" } })).map((d: any) => [d.descricao, d.ordem]);
    expect(ordens).toEqual([["Deslocamento", 0], ["Pedágio", 1]]);
  });

  it("alterar: só o que veio; o total da despesa e o geral acompanham", async () => {
    const r = await chamar("orcamentos/[id]/despesas/[despesaId]", "PATCH", { quantidade: 3 }, { id: orcId, despesaId: despId });
    expect(r.status).toBe(200);
    expect(r.json.despesa).toMatchObject({ descricao: "Deslocamento", quantidade: 3, valorUnitario: 75.5, valorTotal: 226.5 });
    expect(await totais()).toEqual([250.5, 1375.5]);
    expect((await chamar("orcamentos/[id]/despesas/[despesaId]", "PATCH", {}, { id: orcId, despesaId: despId })).status).toBe(400);
    // Cada mudança fica no histórico, com o antes e o depois
    const ev = await prisma.orcamentoEvento.findMany({ where: { orcamentoId: orcId, tipo: "CAMPOS" }, orderBy: { criadoEm: "asc" } });
    expect(ev.map((e: any) => e.detalhe.replace(/\u00a0/g, " "))).toEqual([
      "Despesa\t\tDeslocamento · 2 × R$ 75,50",
      "Despesa\t\tPedágio · 1 × R$ 24,00",
      "Despesa: Deslocamento\t2 × R$ 75,50\t3 × R$ 75,50",
    ]);
  });

  it("salvar o formulário e editar uma linha não perdem as despesas nem as tiram do total", async () => {
    let r = await chamar("orcamentos/[id]", "PUT", { ...ORC, servicos: [{ descricao: "Instalação de split", quantidade: 3, valorUnitario: 500 }] }, { id: orcId });
    expect(r.status).toBe(200);
    // serviços 1500 − 10% = 1350 + 5% = 1417,50; produtos 180; despesas 250,50
    expect(await totais()).toEqual([250.5, 1848]);
    expect(await prisma.orcamentoDespesa.count({ where: { orcamentoId: orcId } })).toBe(2);
    const prod = await prisma.orcamentoProduto.findFirst({ where: { orcamentoId: orcId } });
    r = await chamar("orcamentos/[id]/linhas/[linhaId]", "PATCH", { quantidade: 2 }, { id: orcId, linhaId: prod.id });
    expect(r.status).toBe(200);
    // produtos 100 − 20 = 80
    expect(r.json.totalGeral).toBe(1748);
    expect(await totais()).toEqual([250.5, 1748]);
  });

  it("travas: dados ruins, sem permissão, outra empresa, despesa de outro orçamento e fora do rascunho", async () => {
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "", quantidade: 1, valorUnitario: 1 }, { id: orcId })).json.erro).toBe("Informe a descrição da despesa.");
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 0, valorUnitario: 1 }, { id: orcId })).status).toBe(400);
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 1, valorUnitario: -5 }, { id: orcId })).status).toBe(400);
    logar(sem(["orcamentos", "editar"]));
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 1, valorUnitario: 1 }, { id: orcId })).status).toBe(403);
    logar(permissoesTotais(), "e2", "u2");
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 1, valorUnitario: 1 }, { id: orcId })).status).toBe(404);
    expect((await chamar("orcamentos/[id]/despesas/[despesaId]", "DELETE", undefined, { id: orcId, despesaId: despId })).status).toBe(404);
    logar();
    expect((await chamar("orcamentos/[id]/despesas/[despesaId]", "DELETE", undefined, { id: orcId, despesaId: "nao-existe" })).status).toBe(404);
    await prisma.orcamento.update({ where: { id: orcId }, data: { status: "ENVIADO" } });
    const r = await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 1, valorUnitario: 1 }, { id: orcId });
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/enviado/i);
    await prisma.orcamento.update({ where: { id: orcId }, data: { status: "RASCUNHO" } });
    expect(await totais()).toEqual([250.5, 1748]);
  });

  it("remover: tira a despesa e o valor dela do total", async () => {
    const r = await chamar("orcamentos/[id]/despesas/[despesaId]", "DELETE", undefined, { id: orcId, despesaId: despId });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ despesa: null, totalDespesas: 24, totalGeral: 1521.5 });
    expect(await totais()).toEqual([24, 1521.5]);
  });

  it("a fatura do orçamento aprovado leva a despesa e fecha no total geral", async () => {
    await prisma.orcamento.update({ where: { id: orcId }, data: { status: "APROVADO", assinadoEm: new Date() } });
    const { faturarOrcamento } = await import("@/lib/faturamento/faturar-server");
    const r = await faturarOrcamento({ empresaId: "e1", usuarioId: "u1", orcamentoId: orcId });
    expect(r.tipo).toBe("criada");
    const m = await prisma.medicao.findFirst({ where: { empresaId: "e1" }, include: { itens: { orderBy: { ordem: "asc" } } } });
    expect(m.itens.at(-1)).toMatchObject({ tipo: "SERVICO", descricao: "Despesa — Pedágio", orcamentoId: orcId });
    expect(Number(m.itens.at(-1).valorTotal)).toBe(24);
    expect(Number(m.valorLiquido)).toBe(1521.5);
    // aprovado: a despesa não muda mais
    expect((await chamar("orcamentos/[id]/despesas", "POST", { descricao: "X", quantidade: 1, valorUnitario: 1 }, { id: orcId })).status).toBe(400);
  });
});
