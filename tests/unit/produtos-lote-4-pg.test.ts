/**
 * Produtos como no Conta Azul (lote 4), num PostgreSQL real (schema descartável), pelas rotas reais:
 *  - conversão de unidade na compra: grava com o produto, troca a lista inteira, recusa repetida, unidade do produto,
 *    quantidade zero e fornecedor de outra empresa; a busca da nota de compra devolve a lista;
 *  - tipo do item, pesos e dimensões gravam e voltam; código fora da tabela é recusado;
 *  - fotos: até 5 (também com envios ao mesmo tempo), só imagem, com descrição; outra empresa é 404;
 *  - impressão de etiquetas guardada: só com produtos da empresa; apaga quem guardou ou quem gerencia o cadastro.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { HTML, PNG } from "./arquivos-exemplo";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_produtos_ca4_${process.pid}`;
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

describe.skipIf(!URL_PG)("Produtos como no Conta Azul, lote 4 (PostgreSQL real)", () => {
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
    definirArmazenamento(null);
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const fornecedor = (id: string, empresaId: string) => prisma.fornecedor.create({ data: { id, empresaId, nome: `Fornecedor ${id}` } });
  async function foto(metodo: "GET" | "POST", id: string, arq?: { bytes: Uint8Array; nome: string; tipo: string }, descricao?: string) {
    const mod: any = await import("@/app/api/produtos/[id]/fotos/route");
    let body: FormData | undefined;
    if (arq) { body = new FormData(); body.append("arquivo", new File([new Uint8Array(arq.bytes)], arq.nome, { type: arq.tipo })); if (descricao) body.append("descricao", descricao); }
    return ler(await mod[metodo](new NextRequest("http://localhost/x", { method: metodo, body }), { params: Promise.resolve({ id }) }));
  }
  const umaFoto = async (metodo: "GET" | "PATCH" | "DELETE", id: string, fotoId: string, corpo?: unknown): Promise<Response> => {
    const mod: any = await import("@/app/api/produtos/[id]/fotos/[fotoId]/route");
    return mod[metodo](new NextRequest("http://localhost/x?inline=1", { method: metodo, ...(corpo ? { body: JSON.stringify(corpo) } : {}) }), { params: Promise.resolve({ id, fotoId }) });
  };
  const png = { bytes: PNG, nome: "frente.png", tipo: "image/png" };

  it("conversão na compra: grava com o produto, troca a lista e aparece na busca da nota", async () => {
    logar();
    await fornecedor("f1", "e1"); await fornecedor("f2", "e2");
    const p = await criar({ nome: "Filtro de ar", unidade: "un", conversoesCompra: JSON.stringify([{ fornecedorId: "f1", unidade: "cx", fator: "12" }, { fornecedorId: null, unidade: "cx", fator: 10 }]) });
    expect(p.status, JSON.stringify(p.json)).toBeLessThan(300);
    const { GET } = await import("@/app/api/compras/produtos/route");
    const busca = await ler(await GET(new NextRequest("http://localhost/api/compras/produtos?q=Filtro")));
    expect(busca.json.produtos[0].conversoes).toEqual(expect.arrayContaining([{ fornecedorId: "f1", unidade: "cx", fator: 12 }, { fornecedorId: null, unidade: "cx", fator: 10 }]));
    // Editar outro campo não mexe na lista; mandar a lista troca tudo
    expect((await editar(p.json.id, { nome: "Filtro de ar G4" })).status).toBe(200);
    expect(await prisma.produtoConversaoCompra.count({ where: { produtoId: p.json.id } })).toBe(2);
    expect((await editar(p.json.id, { conversoesCompra: [{ unidade: "pct", fator: 6 }] })).status).toBe(200);
    expect((await prisma.produtoConversaoCompra.findMany({ where: { produtoId: p.json.id } })).map((c: any) => [c.unidade, Number(c.fator), c.fornecedorId])).toEqual([["pct", 6, null]]);
  });

  it("conversão na compra: o que não faz sentido é recusado e nada é criado", async () => {
    logar();
    const antes = await prisma.produto.count();
    for (const [lista, texto] of [
      [[{ unidade: "un", fator: 2 }], /já é a do produto/], [[{ unidade: "cx", fator: 2 }, { unidade: "CX", fator: 3 }], /repetida/],
      [[{ unidade: "cx", fator: 0 }], /maior que zero/], [[{ unidade: "", fator: 3 }], /unidade da compra/], [[{ unidade: "cx", fator: 3, fornecedorId: "f2" }], /Fornecedor não encontrado/],
    ] as const) {
      const r = await criar({ nome: "Não entra", unidade: "un", conversoesCompra: lista });
      expect(r.status).toBe(400);
      expect(r.json.erro).toMatch(texto);
    }
    expect(await prisma.produto.count()).toBe(antes);
  });

  it("tipo do item, pesos e dimensões", async () => {
    logar();
    const p = await criar({ nome: "Condensadora", tipoItem: "00", profundidadeCm: "30,5", larguraCm: "80", alturaCm: "55", volumeM3: "0,1342", pesoLiquidoKg: "28,4", pesoBrutoKg: "31" });
    expect(p.status, JSON.stringify(p.json)).toBeLessThan(300);
    const g = await prisma.produto.findUnique({ where: { id: p.json.id } });
    expect([g.tipoItem, Number(g.profundidadeCm), Number(g.larguraCm), Number(g.alturaCm), Number(g.volumeM3), Number(g.pesoLiquidoKg), Number(g.pesoBrutoKg)]).toEqual(["00", 30.5, 80, 55, 0.1342, 28.4, 31]);
    expect((await editar(p.json.id, { tipoItem: "77" })).status).toBe(400);
    expect((await editar(p.json.id, { pesoBrutoKg: "-1" })).status).toBe(400);
    expect((await editar(p.json.id, { pesoBrutoKg: "" })).status).toBe(200);
    expect((await prisma.produto.findUnique({ where: { id: p.json.id } })).pesoBrutoKg).toBeNull();
  });

  it("fotos: no kit também, até 5, só imagem, com descrição; outra empresa não vê", async () => {
    logar();
    definirArmazenamento(armazenamentoEmMemoria() as any);
    const item = await criar({ nome: "Tubo de cobre" });
    const p = await criar({ nome: "Kit instalação", formato: "KIT", sku: "KIT-1", itensKit: [{ produtoId: item.json.id, quantidade: 3 }] });
    expect(p.status, JSON.stringify(p.json)).toBeLessThan(300);
    const id = p.json.id;
    const a = await foto("POST", id, png, "Frente");
    expect(a).toMatchObject({ status: 201, json: { nome: "frente.png", descricao: "Frente" } });
    expect((await prisma.produtoFoto.findUnique({ where: { id: a.json.id } })).chaveArquivo).toMatch(/^e1\/produto-foto\//);
    const img = await umaFoto("GET", id, a.json.id);
    expect(img.status).toBe(200);
    expect(Buffer.from(await img.arrayBuffer()).equals(Buffer.from(PNG))).toBe(true);
    expect((await foto("POST", id, { bytes: HTML, nome: "x.html", tipo: "text/html" })).status).toBe(400);
    expect((await umaFoto("PATCH", id, a.json.id, { descricao: "Vista frontal" })).status).toBe(200);
    // Seis envios ao mesmo tempo com uma foto já lá: entram quatro
    const lote = await Promise.all(Array.from({ length: 6 }, () => foto("POST", id, png)));
    expect(lote.filter((r) => r.status === 201)).toHaveLength(4);
    expect(lote.filter((r) => r.status === 409)).toHaveLength(2);
    expect((await foto("GET", id)).json[0]).toMatchObject({ descricao: "Vista frontal" });
    logar("e2");
    expect((await foto("GET", id)).status).toBe(404);
    expect((await umaFoto("GET", id, a.json.id)).status).toBe(404);
    expect((await umaFoto("DELETE", id, a.json.id)).status).toBe(404);
    logar("e1", { ordens: ["visualizar"] });
    expect((await foto("POST", id, png)).status).toBe(403);
    logar();
    expect((await umaFoto("DELETE", id, a.json.id)).status).toBe(200);
    expect(await prisma.produtoFoto.count({ where: { produtoId: id } })).toBe(4);
  });

  it("impressão de etiquetas guardada com nome", async () => {
    logar("e2");
    const deFora = await criar({ nome: "De fora" });
    logar();
    const p = await criar({ nome: "Capacitor" });
    const { POST } = await import("@/app/api/etiquetas-produto/route");
    const { DELETE } = await import("@/app/api/etiquetas-produto/[id]/route");
    const { MODELOS_ETIQUETA } = await import("@/lib/produtos/etiqueta");
    const config = { ids: [p.json.id, deFora.json.id], tamanho: "a4-14", dados: MODELOS_ETIQUETA[0].dados, porProduto: true, copias: 1, quantidades: { [p.json.id]: 7, [deFora.json.id]: 2 } };
    const mandar = async (corpo: unknown) => ler(await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(corpo) })));
    expect((await mandar({ nome: "  ", config })).json.erro).toBe("Informar o nome da impressão.");
    expect((await mandar({ nome: "Outra", config: { ...config, ids: [deFora.json.id] } })).status).toBe(404);
    const g = await mandar({ nome: "Prateleira A", config });
    expect(g.status, JSON.stringify(g.json)).toBe(201);
    expect((await prisma.etiquetaImpressao.findUnique({ where: { id: g.json.id } })).config).toMatchObject({ ids: [p.json.id], quantidades: { [p.json.id]: 7 } });
    const apagar = async () => (await DELETE(new NextRequest("http://localhost/x", { method: "DELETE" }), { params: Promise.resolve({ id: g.json.id }) })).status;
    logar("e2"); expect(await apagar()).toBe(404);
    logar("e1", { configuracoes: ["visualizar"] }); sessao.atual.user.id = "outro"; expect(await apagar()).toBe(403);
    logar(); expect(await apagar()).toBe(200);
  });
});
