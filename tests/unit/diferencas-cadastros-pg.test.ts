/**
 * Cadastros como no Conta Azul (docs/varredura/diferencas-cadastros.csv), rotas reais num PostgreSQL real:
 *  - centro de custo: código opcional, na busca, sem repetir na empresa (outra empresa pode ter o mesmo);
 *  - produto: máximo nunca abaixo do mínimo, nem na edição parcial; a sugestão de compra completa até o máximo;
 *  - quantidades do produto: disponível, reservada e total; custo médio só para quem vê custo; outra empresa = 404;
 *  - tabela de preço: a regra é em reais OU em percentual, nunca as duas;
 *  - empresa: data de fundação; o CNPJ trava depois da nota autorizada em produção, e o resto continua salvando.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dif_cad_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const NOTA = { clienteId: "c1", origem: "AVULSA", grupo: "g", valorServicos: 100, discriminacao: "Serviço", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hospital Fictício" };
const criar = (entidade: string, corpo: unknown) => chamar("cadastros/[entidade]", "POST", { entidade }, corpo);
const editar = (entidade: string, id: string, corpo: unknown) => chamar("cadastros/[entidade]/[id]", "PATCH", { entidade, id }, corpo);

describe.skipIf(!URL_PG)("Diferenças dos cadastros (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", cnpj: "11.222.333/0001-81", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "11.444.777/0001-61", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11222333000181" } });
  }, 240_000);
  afterAll(async () => { if (!prisma) return; await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); });
  beforeEach(async () => { logar(); for (const m of ["centroCusto", "produto", "tabelaPreco", "notaFiscal"]) await prisma[m].deleteMany(); });

  it("o SQL é aditivo e roda duas vezes sem erro sobre o banco já pronto", async () => {
    const sql = ["2027-07-05_diferencas_cadastros.sql", "2027-07-13_empresa_vende.sql"].map((a) => readFileSync(path.join(RAIZ, "prisma/sql", a), "utf8")).join("\n").replace(/^--.*$/gm, "");
    expect(sql).not.toMatch(/\b(DROP|RENAME|DELETE|TRUNCATE|UPDATE|ALTER COLUMN)\b/i);
    for (let i = 0; i < 2; i++) for (const c of sql.split(";").map((x) => x.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(c);
  });

  it("centro de custo: código opcional, na busca e único por empresa", async () => {
    const a = await criar("centros-custo", { nome: "Frota", codigo: "10.A" });
    expect(a.status).toBe(201); expect(a.json.codigo).toBe("10.A");
    expect((await criar("centros-custo", { nome: "Sem código" })).json.codigo).toBeNull();
    expect((await criar("centros-custo", { nome: "Também sem" })).status).toBe(201);
    const rep = await criar("centros-custo", { nome: "Obras", codigo: "10.a" });
    expect(rep.status).toBe(409); expect(rep.json.campos).toHaveProperty("codigo"); expect(rep.json.erro).toContain("Frota");
    const b = await criar("centros-custo", { nome: "Obras", codigo: "20" });
    expect((await editar("centros-custo", b.json.id, { codigo: "10.A" })).status).toBe(409);
    expect((await editar("centros-custo", b.json.id, { codigo: "" })).json.codigo).toBeNull();
    const busca = await chamar("cadastros/[entidade]", "GET", { entidade: "centros-custo" }, undefined, "?ativo=todos&pagina=1&q=10.A");
    expect((busca.json.itens ?? busca.json).map((c: any) => c.nome)).toEqual(["Frota"]);
    logar(permissoesTotais(), "e2");
    expect((await criar("centros-custo", { nome: "Frota", codigo: "10.A" })).status).toBe(201);
  });

  it("produto: máximo abaixo do mínimo é recusado, também na edição parcial, e a compra completa até o máximo", async () => {
    const ruim = await criar("produtos", { nome: "Filtro", valorPadrao: 10, unidade: "UN", estoqueMinimo: 5, estoqueMaximo: 3 });
    expect(ruim.status).toBe(400); expect(ruim.json.campos).toHaveProperty("estoqueMaximo");
    const p = await criar("produtos", { nome: "Filtro", valorPadrao: 10, unidade: "UN", estoqueMinimo: 5, estoqueMaximo: 20 });
    expect(p.status).toBe(201);
    expect((await editar("produtos", p.json.id, { estoqueMinimo: 21 })).status).toBe(400);
    expect((await editar("produtos", p.json.id, { nome: "Filtro G4" })).status).toBe(200);
    await prisma.produto.update({ where: { id: p.json.id }, data: { saldo: 2 } });
    const { sugestoesDoEstoque } = await import("@/lib/compras/sugestao-compra-server");
    const ler = async () => JSON.stringify(await sugestoesDoEstoque("e1"));
    expect(await ler()).toContain("18");
    await editar("produtos", p.json.id, { estoqueMaximo: "" });
    expect(JSON.parse(await ler())[0]).not.toEqual(expect.objectContaining({ quantidade: 18 }));
  });

  it("quantidades do produto: só da empresa; custo só para quem vê custo", async () => {
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Gás", unidade: "KG", saldo: 7 } });
    const q = await chamar("produtos/[id]/quantidades", "GET", { id: "p1" });
    expect(q.json).toMatchObject({ disponivel: 7, reservado: 0, total: 7, unidade: "KG" }); expect(q.json).toHaveProperty("custoMedio");
    logar(montarPermissoes({ configuracoes: ["visualizar"] }));
    const sem = await chamar("produtos/[id]/quantidades", "GET", { id: "p1" });
    expect(sem.status).toBe(200); expect(sem.json).not.toHaveProperty("custoMedio");
    logar(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("produtos/[id]/quantidades", "GET", { id: "p1" })).status).toBe(403);
    logar(permissoesTotais(), "e2");
    expect((await chamar("produtos/[id]/quantidades", "GET", { id: "p1" })).status).toBe(404);
  });

  it("tabela de preço: reais ou percentual, nunca os dois, e o documento usa a regra em reais", async () => {
    const t = await criar("tabelas-preco", { nome: "Atacado", itens: [], regraValor: -10, regraPercentual: null, regraAplicaEm: "PRODUTOS" });
    expect(t.status).toBe(201);
    const ler = () => prisma.tabelaPreco.findUnique({ where: { id: t.json.id } });
    let g = await ler(); expect([Number(g.regraValor), g.regraPercentual, g.regraAplicaEm]).toEqual([-10, null, "PRODUTOS"]);
    await editar("tabelas-preco", t.json.id, { regraPercentual: 20, regraValor: null, regraAplicaEm: "TODOS" });
    g = await ler(); expect([g.regraValor, Number(g.regraPercentual), g.regraAplicaEm]).toEqual([null, 20, "TODOS"]);
    // Só o percentual no corpo também tira o valor em reais gravado
    await editar("tabelas-preco", t.json.id, { regraValor: 5 }); await editar("tabelas-preco", t.json.id, { regraPercentual: 7 });
    g = await ler(); expect([g.regraValor, Number(g.regraPercentual)]).toEqual([null, 7]);
  });

  it("empresa: data de fundação grava, futura é recusada, e o CNPJ trava com nota autorizada em produção", async () => {
    const put = (corpo: unknown) => chamar("empresa", "PUT", {}, corpo);
    expect((await put({ dataFundacao: "2010-05-20" })).status).toBe(200);
    expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).dataFundacao.toISOString().slice(0, 10)).toBe("2010-05-20");
    expect((await put({ vendeProduto: false, vendeServico: false })).status).toBe(400);
    expect((await put({ vendeProduto: false, vendeServico: true })).status).toBe(200);
    expect(await prisma.empresa.findUnique({ where: { id: "e1" }, select: { vendeProduto: true, vendeServico: true } })).toEqual({ vendeProduto: false, vendeServico: true });
    for (const ruim of ["2999-01-01", "2010-02-30"]) expect((await put({ dataFundacao: ruim })).status).toBe(400);
    const nota = (ambiente: string, status: string) => prisma.notaFiscal.create({ data: { empresaId: "e1", ambiente, status, ...NOTA } });
    await nota("HOMOLOGACAO", "CONCLUIDO"); await nota("PRODUCAO", "REJEITADO");
    expect((await put({ cnpj: "11.444.777/0002-42" })).status).toBe(200);
    await nota("PRODUCAO", "CONCLUIDO");
    const r = await put({ cnpj: "11.222.333/0001-81" });
    expect(r.status).toBe(409); expect(r.json.campos).toHaveProperty("cnpj");
    expect((await put({ cnpj: "11.444.777/0002-42", telefone: "1133334444" })).status).toBe(200);
  });
});
