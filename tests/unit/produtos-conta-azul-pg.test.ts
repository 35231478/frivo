/**
 * Produtos como no Conta Azul (lote 1), num PostgreSQL real (schema descartável), pelas rotas reais:
 *  - Código (SKU) digitado: grava, não se repete (nem com o número à vista de outro produto) e é um por empresa;
 *  - quantidade e custo do primeiro dia viram entrada no estoque; sem Estoque › Gerenciar, recusa e nada é criado;
 *  - formato Com variação: o produto e as variações nascem juntos, cada uma com SKU, EAN, quantidade e valor;
 *  - formato Kit: um produto na mesma lista, com itens, valor por item e o kit dos serviços ligado; nome, situação e
 *    exclusão andam juntos; kit não entra em kit; kit criado antes aparece na lista;
 *  - na OS e na baixa, o kit vendido usa os itens.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/produtos-conta-azul-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_produtos_ca_${process.pid}`;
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
async function listar(q = "") {
  const { GET } = await import("@/app/api/cadastros/[entidade]/route");
  return ler(await GET(new NextRequest(`http://localhost/api/cadastros/produtos?pagina=1&porPagina=50&${q}`), { params: Promise.resolve({ entidade: "produtos" }) } as any));
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Produtos como no Conta Azul (PostgreSQL real)", () => {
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

  it("SKU: grava como digitado e não se repete na empresa; outra empresa usa o mesmo", async () => {
    logar();
    const a = await criar({ nome: "Gás R410A", sku: "  GAS-410 ", valorPadrao: "890,00", gtin: "7891234567895" });
    expect(a.status, JSON.stringify(a.json)).toBeLessThan(300);
    expect(await prisma.produto.findUnique({ where: { id: a.json.id } })).toMatchObject({ sku: "GAS-410", gtin: "7891234567895" });
    const b = await criar({ nome: "Outro gás", sku: "gas-410" });
    expect(b.status).toBe(409);
    expect(b.json.campos?.sku).toContain("Gás R410A");
    const semSku = await criar({ nome: "Capacitor" });
    const numero = (await prisma.produto.findUnique({ where: { id: semSku.json.id } })).codigo;
    expect((await criar({ nome: "Colisão", sku: String(numero) })).status).toBe(409);
    logar("e2");
    expect((await criar({ nome: "Gás da outra", sku: "GAS-410" })).status).toBeLessThan(300);
  });

  it("quantidade e custo já no cadastro: entrada lançada, saldo e custo médio na lista", async () => {
    logar();
    const r = await criar({ nome: "Tubo de cobre", unidade: "m", quantidadeInicial: "12,5", custoInicial: "30,00", valorPadrao: "55,00" });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const p = (await listar("q=Tubo")).json.itens[0];
    expect(Number(p.saldo)).toBe(12.5);
    expect(Number(p.custoMedio)).toBe(30);
    const movs = await prisma.movimentacaoEstoque.findMany({ where: { produtoId: r.json.id } });
    expect(movs).toHaveLength(1);
    expect(movs[0]).toMatchObject({ usuarioId: "u-e1" });
  });

  it("quantidade sem Estoque › Gerenciar: recusa e nada é criado", async () => {
    logar("e1", { configuracoes: ["visualizar", "gerenciar"] });
    const r = await criar({ nome: "Sem direito", quantidadeInicial: "3" });
    expect(r.status).toBe(403);
    expect(await prisma.produto.count({ where: { nome: "Sem direito" } })).toBe(0);
    logar();
  });

  it("Com variação: tudo nasce junto; erro numa variação não deixa nada pela metade", async () => {
    logar();
    const variacoes = (skuPreto: string) => JSON.stringify({ atributos: [{ nome: "Cor", valores: ["Branco", "Preto"] }], variacoes: [
      { chave: "cor=branco", sku: "SUP-B", valorPadrao: "45,00", quantidade: "4", custo: "20" }, { chave: "cor=preto", sku: skuPreto, gtin: null },
    ] });
    const ruim = await criar({ nome: "Suporte", formato: "COM_VARIACAO", variacoes: variacoes("sup-b") });
    expect(ruim.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.produto.count({ where: { nome: { startsWith: "Suporte" } } })).toBe(0);
    const ok = await criar({ nome: "Suporte", formato: "COM_VARIACAO", valorPadrao: "50,00", variacoes: variacoes("SUP-P") });
    expect(ok.status, JSON.stringify(ok.json)).toBeLessThan(300);
    const vs = await prisma.produto.findMany({ where: { produtoPaiId: ok.json.id }, orderBy: { sku: "asc" } });
    expect(vs.map((v: any) => [v.sku, Number(v.saldo)])).toEqual([["SUP-B", 4], ["SUP-P", 0]]);
    expect((await criar({ nome: "Sem atributo", formato: "COM_VARIACAO" })).status).toBe(400);
  });

  it("Kit: mora na lista, soma o custo dos itens e anda junto com o kit dos serviços", async () => {
    logar();
    const tubo = await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Tubo de cobre" } });
    const cap = await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Capacitor" } });
    expect((await criar({ nome: "Kit vazio", formato: "KIT" })).status).toBe(400);
    const r = await criar({ nome: "Kit instalação", sku: "KIT-1", formato: "KIT", valorPadrao: "200,00", itensKit: JSON.stringify([
      { produtoId: tubo.id, quantidade: 3, valorUnitario: 50 }, { produtoId: cap.id, quantidade: 1 },
    ]) });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const lista = (await listar("formato=KIT")).json.itens;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ sku: "KIT-1", controlaEstoque: false });
    expect(Number(lista[0].custoMedio)).toBe(90);
    expect(lista[0].kit.itens.map((i: any) => i.valorUnitario == null ? null : Number(i.valorUnitario))).toEqual([50, null]);
    // Kit dentro de kit: recusa
    expect((await criar({ nome: "Kit do kit", formato: "KIT", itensKit: [{ produtoId: r.json.id, quantidade: 1 }] })).status).toBe(400);
    // Renomear e inativar pelo produto leva o kit
    expect((await editar(r.json.id, { nome: "Kit instalação 9k" })).status).toBe(200);
    const kit = () => prisma.kitMaterial.findUnique({ where: { produtoId: r.json.id }, include: { itens: true } });
    expect((await kit()).nome).toBe("Kit instalação 9k");
    expect((await kit()).itens).toHaveLength(2);
    expect((await editar(r.json.id, { ativo: false })).status).toBe(200);
    expect((await kit()).ativo).toBe(false);
    expect((await editar(r.json.id, { ativo: true })).status).toBe(200);
    // Em uso num serviço: não exclui; sem uso, sai o par
    const s = await prisma.servico.create({ data: { empresaId: "e1", codigo: "INST1", nome: "Instalação", materiais: { create: [{ kitId: (await kit()).id, quantidade: 1, ordem: 0 }] } } });
    expect((await excluir(r.json.id)).status).toBeGreaterThanOrEqual(400);
    await prisma.servico.delete({ where: { id: s.id } });
    const del = await excluir(r.json.id);
    expect(del.status, JSON.stringify(del.json)).toBeLessThan(300);
    expect(await kit()).toBeNull();
  });

  it("kit criado antes desta tela ganha o produto dele ao abrir a lista", async () => {
    logar();
    const cap = await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Capacitor" } });
    await prisma.kitMaterial.create({ data: { empresaId: "e1", nome: "Kit antigo", ativo: false, itens: { create: [{ produtoId: cap.id, quantidade: 2, ordem: 0 }] } } });
    const l = (await listar("ativo=todos&formato=KIT")).json.itens;
    expect(l.map((p: any) => [p.nome, p.ativo])).toEqual([["Kit antigo", false]]);
    await listar("ativo=todos&formato=KIT");
    expect(await prisma.produto.count({ where: { nome: "Kit antigo" } })).toBe(1);
  });

  it("OS: vender o kit separa os itens dele, sem cobrar de novo", async () => {
    logar();
    const tubo = await prisma.produto.findFirst({ where: { empresaId: "e1", nome: "Tubo de cobre" } });
    const k = await criar({ nome: "Kit OS", formato: "KIT", valorPadrao: "120,00", itensKit: [{ produtoId: tubo.id, quantidade: 2 }] });
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Cliente", cpfCnpj: "11222333000181" } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-1", clienteId: c.id, responsavelId: "u-e1", criadoPorId: "u-e1", status: "ABERTA", descricao: "Teste" } });
    const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, tipo: "PRODUTO", produtoId: k.json.id, descricao: "Kit OS", quantidade: 3, valorUnitario: 120, valorTotal: 360, ordem: 0 } });
    const { materialDoProdutoAvulso } = await import("@/lib/os/materiais-server");
    await prisma.$transaction((tx: any) => materialDoProdutoAvulso(tx, item.id));
    const ms = await prisma.osMaterial.findMany({ where: { osItemId: item.id } });
    expect(ms.map((m: any) => [m.produtoId, Number(m.quantidade), Number(m.valorVendaUnit)])).toEqual([[tubo.id, 6, 0]]);
    await prisma.osItemOrcamento.update({ where: { id: item.id }, data: { quantidade: 1 } });
    await prisma.$transaction((tx: any) => materialDoProdutoAvulso(tx, item.id));
    expect((await prisma.osMaterial.findMany({ where: { osItemId: item.id } })).map((m: any) => Number(m.quantidade))).toEqual([2]);
  });
});
