/**
 * D-52 — trazer do orçamento de origem os itens das planilhas da obra, com rotas, Prisma e PostgreSQL reais. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-planilha-orcamento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_planilha_orc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Gabriela (fictícia)" : "Beto (fictício)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const sp = (s: string) => s.replace(/ /g, " ");

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]",
  planilha: "projetos/[id]/planilhas/[planilha]", importar: "projetos/[id]/planilhas/[planilha]/importar",
  exportar: "projetos/[id]/planilhas/[planilha]/exportar", orcamento: "projetos/[id]/planilhas/[planilha]/orcamento",
} as const;
type Op = { id?: string; etapaId?: string; planilha?: string; corpo?: unknown; form?: FormData; busca?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.busca ?? ""}`, op.form
    ? { method: metodo, body: op.form }
    : { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", planilha: op.planilha ?? "contrato" }) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, headers: res.headers, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("json") ? null : Buffer.from(await res.arrayBuffer()) };
}
const item = (descricao: string, quantidade: number | string, valorUnitario: number | string, extra: Record<string, unknown> = {}) => ({ descricao, quantidade, valorUnitario, ...extra });

describe.skipIf(!URL_PG)("D-52 — trazer do orçamento (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const novaObra = async (titulo = "Sede (fictícia)", valorFechado: number | null = 480000) =>
    (await chamar("projetos", "POST", { corpo: { titulo, clienteId: "c1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado } })).json.id as string;
  const ler = async (id = obra) => (await chamar("planilha", "GET", { id })).json;
  const salvar = (capitulos: unknown[], base: string | null, id = obra) => chamar("planilha", "PUT", { id, corpo: { base, capitulos } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "45723174000110" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.projeto.deleteMany({}); await prisma.numeracao.deleteMany({}); await prisma.orcamento.deleteMany({}); await prisma.produto.deleteMany({}); await prisma.servico.deleteMany({});
    como();
    await prisma.produto.createMany({ data: [
      { id: "p1", empresaId: "e1", codigo: 10, nome: "Evaporadora VRF (fictícia)", unidade: "un" }, { id: "p2", empresaId: "e1", codigo: 11, nome: "Tubo de cobre", unidade: "m" },
    ] });
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "VRF (fictício)", clienteId: "c1", criadoPorId: "uA", vendedorId: "uA", status: "APROVADO", tokenPublico: "t1", totalGeral: 129600,
      servicos: { create: [{ id: "s1", descricao: "Instalação de evaporadora", quantidade: 24, valorUnitario: 200, valorTotal: 5760, ordem: 1 }] },
      produtos: { create: [{ descricao: "Evaporadora VRF (fictícia)", produtoId: "p1", quantidade: 24, valorUnitario: 5200, valorTotal: 124800, ordem: 1 }] },
      despesas: { create: [{ descricao: "Frete", quantidade: 1, valorUnitario: 40, valorTotal: 40 }] },
      materiais: { create: [{ orcamentoServicoId: "s1", produtoId: "p2", descricao: "Tubo de cobre", unidade: "m", quantidade: 120, valorVendaUnit: 38, custoUnit: 21, comportamento: "INCLUSO_NO_SERVICO" }] },
    } });
    obra = await novaObra("VRF (fictício)", 129600);
    await prisma.projeto.update({ where: { id: obra }, data: { orcamentoId: "o1" } });
  });
  const orc = (planilha = "contrato", id = obra) => chamar("orcamento", "GET", { id, planilha });

  it("contrato: os três grupos com o total; salvos na grade, a planilha fecha e a obra diz o orçamento de origem", async () => {
    const r = await orc();
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ codigo: "ORC-1", total: 130600, totalOrcamento: 129600 });
    expect(r.json.grupos.map((g: any) => [g.nome, g.itens.map((i: any) => [i.codigo, i.descricao, i.unidade, i.quantidade, i.valorUnitario])])).toEqual([
      ["Serviços", [[null, "Instalação de evaporadora", null, 24, 240]]], // com o ajuste de materiais
      ["Produtos", [["10", "Evaporadora VRF (fictícia)", "un", 24, 5200]]],
      ["Despesas", [[null, "Frete", null, 1, 40]]],
    ]);
    const s = await salvar(r.json.grupos, null);
    expect(s.json, JSON.stringify(s.json)).toMatchObject({ total: 130600, mudou: true });
    expect((await ler()).orcamento).toEqual({ id: "o1", codigo: "ORC-1" });
  });

  it("custo: o produto e o material do serviço, ligados ao catálogo; grava na planilha de custo", async () => {
    const r = await orc("custo");
    expect(r.json.grupos.map((g: any) => [g.nome, g.grupo, g.itens.map((i: any) => [i.descricao, i.quantidade, i.produtoId])])).toEqual([
      ["Produtos", "MATERIAL", [["Evaporadora VRF (fictícia)", 24, "p1"], ["Tubo de cobre", 120, "p2"]]], ["Despesas", "INDIRETOS", [["Frete", 1, null]]],
    ]);
    expect(r.json.grupos[0].itens[1].valorUnitario).toBe(21);
    const s = await chamar("planilha", "PUT", { id: obra, planilha: "custo", corpo: { base: null, capitulos: r.json.grupos } });
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    expect(await prisma.projetoItem.count({ where: { projetoId: obra, planilha: "CUSTO", produtoId: { in: ["p1", "p2"] } } })).toBe(2);
  });

  it("por pavimento (D-67): capítulos por andar com a mesma soma; no custo, o material gravado na etapa do andar", async () => {
    await prisma.orcamentoServico.update({ where: { id: "s1" }, data: { pavimento: "1º pavimento", ambiente: "Recepção" } });
    await prisma.orcamentoProduto.updateMany({ where: { orcamentoId: "o1" }, data: { pavimento: "Térreo", ordem: 0 } });
    await prisma.orcamentoProduto.create({ data: { orcamentoId: "o1", descricao: "Evaporadora VRF (fictícia)", produtoId: "p1", quantidade: 2, valorUnitario: 5200, valorTotal: 10400, ordem: 2, pavimento: "1º pavimento" } });
    const [t, a1] = await Promise.all([["Térreo: infraestrutura", 1], ["1º andar: infraestrutura", 2]].map(([nome, ordem]) => prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, nome, ordem } })));
    const c = await orc();
    // Como na proposta: dentro do pavimento, o item sem ambiente vem antes
    expect(c.json.grupos.map((g: any) => [g.nome, g.itens.map((i: any) => i.quantidade)])).toEqual([["Térreo", [24]], ["1º pavimento", [2, 24]], ["Despesas", [1]]]);
    expect(c.json.total).toBe(5760 + 124800 + 10400 + 40);
    expect((await salvar(c.json.grupos, null)).json).toMatchObject({ total: c.json.total });
    const r = await orc("custo");
    expect(r.json.grupos.map((g: any) => [g.nome, g.itens.map((i: any) => [i.descricao, i.quantidade, i.etapaId])])).toEqual([
      ["Térreo", [["Evaporadora VRF (fictícia)", 24, t.id]]], ["1º pavimento", [["Evaporadora VRF (fictícia)", 2, a1.id], ["Tubo de cobre", 120, a1.id]]], ["Despesas", [["Frete", 1, null]]],
    ]);
    const s = await chamar("planilha", "PUT", { id: obra, planilha: "custo", corpo: { base: null, capitulos: r.json.grupos } });
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    expect(await prisma.projetoItem.count({ where: { projetoId: obra, planilha: "CUSTO", etapaId: a1.id } })).toBe(2);
  });

  it("acesso: sem Orçamentos › Visualizar, sem o botão e 404; só os próprios; sem Editar, 403; outra empresa, 404", async () => {
    so({ projetos: ["visualizar", "editar"] });
    expect((await ler()).orcamento).toBeNull();
    expect((await orc()).status).toBe(404);
    so({ projetos: ["visualizar", "editar"], orcamentos: ["visualizar", "verSoProprios"] });
    expect((await orc()).status).toBe(200);
    await prisma.orcamento.update({ where: { id: "o1" }, data: { vendedorId: null } });
    expect((await orc()).status).toBe(404);
    so({ projetos: ["visualizar"], orcamentos: ["visualizar"] });
    expect((await orc()).status).toBe(403);
    so({ projetos: ["visualizar", "editar"], orcamentos: ["visualizar"] });
    expect((await orc("custo")).status).toBe(403); // sem Ver custo e margem
    como(permissoesTotais(), "e2");
    expect((await orc()).status).toBe(404);
  });
});
