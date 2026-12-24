/**
 * Lote 3 do padrão Conta Azul (linhas 484 a 570), com o Prisma real num PostgreSQL descartável:
 *  - Marcas: nome único sem diferença de maiúsculas, escolha e filtro no produto, excluir só sem uso, marca de outra empresa;
 *  - Tabelas de preços: faixas com a contagem, filtro Tipo, arredondamento da regra no preço do cliente, "todas do filtro";
 *  - Replicar impostos: leva os dados fiscais, deixa a discriminação e recusa quem não tem a permissão fiscal.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/marcas-tabelas-conta-azul-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_marcas_tabelas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await carregar();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const api = (entidade: string) => (metodo: string, corpo?: unknown, id?: string, qs = "") => id
  ? chamar(() => import("@/app/api/cadastros/[entidade]/[id]/route"), metodo, { entidade, id }, corpo)
  : chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade }, corpo, `http://localhost/api/cadastros/${entidade}${qs}`);
const marcas = api("marcas");
const produtos = api("produtos");
const tabelas = api("tabelas-preco");
const replicar = (id: string, ids: string[]) => chamar(() => import("@/app/api/servicos/[id]/replicar-impostos/route"), "POST", { id }, { ids });

describe.skipIf(!URL_PG)("Marcas, Tabelas de preços e Replicar impostos (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/cadastros/[entidade]/route"), import("@/app/api/cadastros/[entidade]/[id]/route")]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    logar();
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("marca: nome repetido recusado mesmo com outra caixa; escolhida e filtrada no produto; em uso não se exclui", async () => {
    const m = await marcas("POST", { nome: "Fria" });
    expect(m.status).toBe(201);
    expect((await marcas("POST", { nome: "FRIA" })).status).toBe(409);
    const livre = await marcas("POST", { nome: "Sem uso" });
    const p = await produtos("POST", { nome: "Compressor 9k", marcaId: m.json.id });
    expect(p.status).toBe(201);
    await produtos("POST", { nome: "Parafuso" });
    const nomes = (r: any) => r.json.map((x: any) => x.nome);
    expect(nomes(await produtos("GET", undefined, undefined, `?marca=${m.json.id}`))).toEqual(["Compressor 9k"]);
    expect(nomes(await produtos("GET", undefined, undefined, "?marca=sem"))).toEqual(["Parafuso"]);
    expect((await produtos("GET", undefined, undefined, `?marca=${m.json.id}`)).json[0].marca).toMatchObject({ nome: "Fria" });
    const excluir = (id: string) => chamar(() => import("@/app/api/cadastros/[entidade]/[id]/excluir/route"), "POST", { entidade: "marcas", id });
    expect((await excluir(m.json.id)).status).toBe(409);
    expect((await excluir(livre.json.id)).status).toBe(200);
    // A marca de outra empresa não entra
    const alheia = await prisma.marca.create({ data: { empresaId: "e2", nome: "Alheia" } });
    const r = await produtos("PATCH", { marcaId: alheia.id }, p.json.id);
    expect(r.status).toBe(400);
    expect(r.json.campos).toHaveProperty("marcaId");
    expect(nomes(await marcas("GET", undefined, undefined, "?ativo=todos"))).toEqual(["Fria"]);
  });

  it("tabelas: a faixa conta cada situação e filtra; Tipo olha as linhas e a regra", async () => {
    const dia = (n: number) => new Date(Date.now() + n * 86_400_000);
    const s1 = await prisma.servico.create({ data: { empresaId: "e1", nome: "Limpeza", valorPadrao: 100 } });
    const pr = await prisma.produto.create({ data: { empresaId: "e1", codigo: 90, nome: "Filtro", valorPadrao: 41.3 } });
    const nova = (id: string, d: object) => prisma.tabelaPreco.create({ data: { id, empresaId: "e1", nome: id, ...d } });
    await nova("ativa-servico", { itens: { create: [{ servicoId: s1.id, tipoPreco: "VALOR_FIXO", valorFixo: 90, valorFinal: 90 }] } });
    await nova("ativa-regra", { regraPercentual: 10, regraAplicaEm: "TODOS" });
    await nova("agendada", { vigenciaInicio: dia(10), regraPercentual: 5, regraAplicaEm: "PRODUTOS" });
    await nova("rascunho", { rascunho: true });
    await nova("vencida", { vigenciaFim: dia(-10) });
    await nova("inativa", { ativo: false });
    await prisma.tabelaPreco.create({ data: { empresaId: "e2", nome: "de outra" } });
    const lista = async (qs: string) => { const r = await tabelas("GET", undefined, undefined, `?pagina=1${qs}`); return { nomes: r.json.itens.map((t: any) => t.nome), contagens: r.json.contagens, total: r.json.total }; };
    const todas = await lista("");
    expect(todas.contagens).toEqual({ todas: 6, ativas: 2, agendadas: 1, rascunhos: 1, vencidas: 1, inativas: 1 });
    expect(todas.total).toBe(6);
    expect((await lista("&aba=ativas")).nomes).toEqual(["ativa-regra", "ativa-servico"]);
    expect((await lista("&aba=vencidas")).nomes).toEqual(["vencida"]);
    expect((await lista("&aba=inativas")).nomes).toEqual(["inativa"]);
    expect((await lista("&tipo=servicos")).nomes).toEqual(["ativa-regra", "ativa-servico"]);
    expect((await lista("&tipo=produtos")).nomes).toEqual(["agendada", "ativa-regra"]);
    expect((await lista("&tipo=ambos")).nomes).toEqual(["ativa-regra"]);
    // "Selecionar todas do filtro" usa a mesma faixa
    const { idsCadastro } = await import("@/lib/cadastros/servidor");
    expect((await idsCadastro("tabelas-preco", { aba: "ativas" }, "e1", 50)).total).toBe(2);
    expect((await idsCadastro("tabelas-preco", {}, "e1", 50)).total).toBe(6);
    expect(pr.id).toBeTruthy();
  });

  it("arredondamento: grava com a regra, vale no preço do cliente e some quando a regra sai", async () => {
    const t = await tabelas("POST", { nome: "Com final", regraPercentual: 10, regraAplicaEm: "PRODUTOS", regraArredondamento: "NOVENTA" });
    expect(t.status).toBe(201);
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente fictício", tabelaPrecoId: t.json.id } });
    const doCliente = await chamar(() => import("@/app/api/clientes/[id]/tabela-preco/route"), "GET", { id: "c1" });
    const filtro = await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Filtro" } });
    // 41,30 + 10% = 45,43 → 45,90
    expect(doCliente.json.itens[filtro.id].valorFinal).toBe(45.9);
    expect((await tabelas("PATCH", { regraArredondamento: "OUTRO" }, t.json.id)).status).toBe(400);
    expect((await tabelas("PATCH", { regraPercentual: null }, t.json.id)).status).toBe(200);
    expect((await prisma.tabelaPreco.findUnique({ where: { id: t.json.id } })).regraArredondamento).toBeNull();
  });

  it("replicar impostos: leva os dados fiscais, mantém a discriminação e exige a permissão fiscal", async () => {
    const [de, para, fora] = await Promise.all([
      prisma.servico.create({ data: { empresaId: "e1", nome: "Origem", codigoLc116: "14.01", aliquotaISS: 3.5, issRetido: true, retIr: true, aliquotaIR: 1.5, discriminacaoPadrao: "Da origem" } }),
      prisma.servico.create({ data: { empresaId: "e1", nome: "Destino", discriminacaoPadrao: "Do destino", valorPadrao: 200 } }),
      prisma.servico.create({ data: { empresaId: "e2", nome: "De outra" } }),
    ]);
    const cidade = (servicoId: string, nome: string, aliquotaISS: number, mais = {}) => ({ empresaId: "e1", servicoId, uf: "GO", cidade: nome, chave: `GO|${nome.toLowerCase()}`, aliquotaISS, ...mais });
    await prisma.servicoMunicipio.createMany({ data: [
      cidade(de.id, "Anápolis", 2, { issRetido: true, retInss: true }), cidade(de.id, "Trindade", 3), cidade(para.id, "Trindade", 5), cidade(para.id, "Inhumas", 4),
    ] });
    logar(montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] } as any));
    expect((await replicar(de.id, [para.id])).status).toBe(403);
    expect(await prisma.servicoMunicipio.count({ where: { servicoId: para.id } })).toBe(2);
    logar();
    const r = await replicar(de.id, [para.id, fora.id, de.id]);
    expect(r).toEqual({ status: 200, json: { alterados: 1, falhas: [] } });
    const d = await prisma.servico.findUnique({ where: { id: para.id } });
    expect(d).toMatchObject({ codigoLc116: "14.01", issRetido: true, retIr: true, discriminacaoPadrao: "Do destino", nome: "Destino" });
    expect([Number(d.aliquotaISS), Number(d.aliquotaIR), Number(d.valorPadrao)]).toEqual([3.5, 1.5, 200]);
    expect((await prisma.servico.findUnique({ where: { id: fora.id } })).codigoLc116).toBeNull();
    // As cidades da origem vão junto; a que só o destino tem fica
    const cidades = await prisma.servicoMunicipio.findMany({ where: { servicoId: para.id }, orderBy: { cidade: "asc" } });
    expect(cidades.map((c: any) => [c.cidade, Number(c.aliquotaISS), c.issRetido, c.retInss])).toEqual([["Anápolis", 2, true, true], ["Inhumas", 4, false, null], ["Trindade", 3, false, null]]);
    expect((await replicar(de.id, [fora.id])).status).toBe(400);
    expect(await prisma.servicoMunicipio.count({ where: { servicoId: fora.id } })).toBe(0);
  });
});
