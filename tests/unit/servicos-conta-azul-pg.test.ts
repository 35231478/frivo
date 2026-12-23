/**
 * Serviços e Atualizar preço como no Conta Azul (lote 2), num PostgreSQL real (schema descartável), pelas rotas reais:
 *  - serviço com tipo (prestado, tomado ou os dois), valor de custo e centro de custo; o só tomado sai das vendas;
 *  - o valor de custo só para quem vê custo; centro de custo inativo ou de outra empresa é recusado;
 *  - a situação do serviço grava junto dos campos;
 *  - variações embaixo do principal na lista, e no Atualizar preço junto com ele;
 *  - preço por margem sobre a venda, arredondado, com o preço digitado por cima;
 *  - situação do estoque do kit: o saldo dos itens e quantos kits dá para montar.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/servicos-conta-azul-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_servicos_ca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (f: unknown) => f }));

const logar = (empresaId = "e1", perms?: Record<string, string[]>) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "ana@x.com", empresaId, role: perms ? "OPERADOR" : "ADMIN", permissoes: perms ? montarPermissoes(perms as any) : permissoesTotais(), tecnicoId: null } };
};
type Res = { status: number; json: any };
const ler = async (r: Response): Promise<Res> => ({ status: r.status, json: await r.json().catch(() => null) });
async function criar(corpo: unknown, entidade = "produtos") {
  const { POST } = await import("@/app/api/cadastros/[entidade]/route");
  return ler(await POST(new NextRequest(`http://localhost/api/cadastros/${entidade}`, { method: "POST", body: JSON.stringify(corpo) }), { params: Promise.resolve({ entidade }) } as any));
}
async function editar(id: string, corpo: unknown, entidade = "produtos") {
  const { PATCH } = await import("@/app/api/cadastros/[entidade]/[id]/route");
  return ler(await PATCH(new NextRequest(`http://localhost/x`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ entidade, id }) } as any));
}
async function excluir(id: string, entidade = "produtos") {
  const { POST } = await import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
  return ler(await POST(new NextRequest(`http://localhost/x`, { method: "POST", body: "{}" }), { params: Promise.resolve({ entidade, id }) } as any));
}
async function listar(q = "", entidade = "produtos") {
  const { GET } = await import("@/app/api/cadastros/[entidade]/route");
  return ler(await GET(new NextRequest(`http://localhost/api/cadastros/${entidade}?pagina=1&porPagina=50&${q}`), { params: Promise.resolve({ entidade }) } as any));
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Serviços e preços como no Conta Azul (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-e1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "u-e2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const reajustar = async (corpo: unknown) => {
    const { POST } = await import("@/app/api/produtos/reajustes-preco/route");
    return ler(await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(corpo) })));
  };

  it("serviço com tipo, custo e centro de custo; o só tomado não é oferecido na venda", async () => {
    logar();
    await prisma.centroCusto.createMany({ data: [
      { id: "cc1", empresaId: "e1", nome: "Obras" }, { id: "cc-inativo", empresaId: "e1", nome: "Antigo", ativo: false }, { id: "cc-fora", empresaId: "e2", nome: "De fora" },
    ] });
    const limpeza = await criar({ nome: "Limpeza", valorPadrao: "200,00", valorCusto: "80,50", centroCustoId: "cc1" }, "servicos");
    expect(limpeza.status, JSON.stringify(limpeza.json)).toBeLessThan(300);
    const guindaste = await criar({ nome: "Guindaste", tipo: "TOMADO", valorCusto: "900" }, "servicos");
    expect(guindaste.status, JSON.stringify(guindaste.json)).toBeLessThan(300);
    expect((await criar({ nome: "Duto", tipo: "AMBOS" }, "servicos")).status).toBeLessThan(300);
    expect(await prisma.servico.findUnique({ where: { id: limpeza.json.id } })).toMatchObject({ tipo: "PRESTADO", centroCustoId: "cc1" });
    expect((await criar({ nome: "Errado", tipo: "OUTRO" }, "servicos")).status).toBe(400);
    for (const centroCustoId of ["cc-inativo", "cc-fora"]) {
      const r = await criar({ nome: `Com ${centroCustoId}`, centroCustoId }, "servicos");
      expect(r.status).toBe(400);
      expect(r.json.campos?.centroCustoId).toBeTruthy();
    }
    const { dadosNovoOrcamento } = await import("@/lib/orcamentos/form-dados");
    const nomes = (await dadosNovoOrcamento("e1")).catalogoServicos.map((x: any) => x.nome);
    expect(nomes).toContain("Limpeza"); expect(nomes).toContain("Duto"); expect(nomes).not.toContain("Guindaste");
  });

  it("o valor de custo do serviço só para quem vê custo; a situação grava junto dos campos", async () => {
    logar();
    expect(Number((await listar("q=Limpeza", "servicos")).json.itens[0].valorCusto)).toBe(80.5);
    const id = (await prisma.servico.findFirst({ where: { nome: "Limpeza" } })).id;
    logar("e1", { configuracoes: ["visualizar"] });
    expect((await listar("q=Limpeza", "servicos")).json.itens[0]).not.toHaveProperty("valorCusto");
    logar();
    const r = await editar(id, { valorPadrao: "210,00", ativo: false }, "servicos");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const s = await prisma.servico.findUnique({ where: { id } });
    expect([Number(s.valorPadrao), s.ativo]).toEqual([210, false]);
  });

  it("o centro de custo usado por produto ou serviço não é excluído", async () => {
    logar();
    const r = await excluir("cc1", "centros-custo");
    expect(r.status).toBe(409);
    expect(await prisma.centroCusto.count({ where: { id: "cc1" } })).toBe(1);
  });

  it("variações embaixo do principal: sem pesquisa, só o principal; a seta e a pesquisa as trazem", async () => {
    logar();
    const pai = await criar({ nome: "Suporte", formato: "COM_VARIACAO", valorPadrao: "85,00", variacoes: { atributos: [{ nome: "Tamanho", valores: ["400", "500"] }], variacoes: [] } });
    expect(pai.status, JSON.stringify(pai.json)).toBeLessThan(300);
    const nomes = (r: Res) => r.json.itens.map((i: any) => i.nome);
    const raiz = await listar("ativo=sim");
    expect(nomes(raiz)).toEqual(["Suporte"]);
    expect(raiz.json.total).toBe(1);
    expect(nomes(await listar(`ativo=sim&filhosDe=${pai.json.id}`))).toHaveLength(2);
    expect(nomes(await listar("ativo=sim&q=400"))).toHaveLength(1);
    // A variação inativa de um produto ativo aparece sozinha entre as inativas
    const uma = await prisma.produto.findFirst({ where: { produtoPaiId: pai.json.id } });
    await prisma.produto.update({ where: { id: uma.id }, data: { ativo: false } });
    expect(nomes(await listar("ativo=nao"))).toEqual([uma.nome]);
    await prisma.produto.update({ where: { id: uma.id }, data: { ativo: true } });
    // Outra empresa não abre as variações desta
    logar("e2");
    expect(nomes(await listar(`filhosDe=${pai.json.id}`))).toEqual([]);
    logar();
    const previa = await reajustar({ ids: [pai.json.id], tipo: "PERCENTUAL", valor: 10, previa: true });
    expect(previa.json.mudam).toHaveLength(3);
    expect(previa.json.naoEncontrados).toBe(0);
  });

  it("margem sobre a venda, arredondada, com preço digitado por cima; sem ver custo, recusa e não mostra o custo", async () => {
    logar();
    const a = (await criar({ nome: "Filtro", quantidadeInicial: "10", custoInicial: "70,00", valorPadrao: "90,00" })).json.id;
    const b = (await criar({ nome: "Fita", valorPadrao: "9,00" })).json.id;
    const corpo = { ids: [a, b], tipo: "MARGEM", valor: 30, arredondar: "NOVENTA" };
    const previa = await reajustar({ ...corpo, previa: true });
    expect(previa.json.mudam).toMatchObject([{ produtoId: a, antes: 90, depois: 100.9, custo: 70 }]);
    expect(previa.json.ficam).toMatchObject([{ produtoId: b, motivo: "Sem custo médio: digite o preço." }]);
    logar("e1", { configuracoes: ["visualizar", "gerenciar"] });
    expect((await reajustar({ ...corpo, previa: true })).status).toBe(403);
    expect((await reajustar({ ids: [a], tipo: "INDIVIDUAL", valor: 0, previa: true })).json.ficam[0]).not.toHaveProperty("custo");
    logar();
    const feito = await reajustar({ ...corpo, precos: { [b]: 12.34 } });
    expect(feito.status, JSON.stringify(feito.json)).toBe(201);
    const preco = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).valorPadrao);
    expect([await preco(a), await preco(b)]).toEqual([100.9, 12.34]);
  });

  it("situação do estoque do kit: quantos dá para montar e o item que limita", async () => {
    logar();
    const tubo = (await criar({ nome: "Tubo do kit", unidade: "m", quantidadeInicial: "0,9" })).json.id;
    const cabo = (await criar({ nome: "Cabo do kit", unidade: "m", quantidadeInicial: "50" })).json.id;
    const mao = (await criar({ nome: "Sob encomenda", controlaEstoque: false })).json.id;
    const kit = await criar({ nome: "Kit pequeno", formato: "KIT", itensKit: JSON.stringify([{ produtoId: tubo, quantidade: "0,3" }, { produtoId: cabo, quantidade: "4" }, { produtoId: mao, quantidade: "1" }]) });
    expect(kit.status, JSON.stringify(kit.json)).toBeLessThan(300);
    const { GET } = await import("@/app/api/produtos/[id]/situacao-kit/route");
    const ver = async (id: string) => ler(await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) }));
    const s = await ver(kit.json.id);
    expect(s.json.kits).toBe(3);
    expect(s.json.itens.map((i: any) => [i.produtoId, i.saldo, i.kits])).toEqual([[tubo, 0.9, 3], [cabo, 50, 12], [mao, null, null]]);
    expect((await ver(tubo)).status).toBe(404);
    logar("e2");
    expect((await ver(kit.json.id)).status).toBe(404);
    logar("e1", { configuracoes: ["visualizar"] });
    expect((await ver(kit.json.id)).status).toBe(403);
  });
});
