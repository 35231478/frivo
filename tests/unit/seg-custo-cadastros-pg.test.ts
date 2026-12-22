/**
 * SEG-10 (docs/varredura/seguranca-18-12.md): o custo de compra só sai para quem pode ver custo — "Estoque ›
 * visualizar" ou "Orçamentos › Ver custo e margem" (a regra única de lib/estoque/custo-acesso, a mesma do catálogo da
 * OS). Antes, quem só lia o catálogo recebia:
 *  - o `custoReferencia` dos kits de material (GET /api/cadastros/kits-material, a lista paginada);
 *  - a `margemVenda` dos produtos (a lista, o registro e a resposta da gravação), que com o preço dá o custo.
 *
 * PostgreSQL real, as rotas de verdade. Quem pode continua recebendo tudo como antes.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-custo-cadastros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const como = (permissoes: Permissoes, role = "OPERADOR") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@exemplo.test", empresaId: "e1", role, permissoes, tecnicoId: null } };
};
/** Monta o catálogo (Configurações › gerenciar), mas não vê estoque nem custo do orçamento */
const SEM_CUSTO = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], orcamentos: ["visualizar", "criar"] });
const COM_ESTOQUE = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], estoque: ["visualizar"] });
const COM_VER_CUSTO = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], orcamentos: ["visualizar", "verCusto"] });

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await carregar();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const api = (entidade: string) => (metodo: string, corpo?: unknown, id?: string, qs = "") => id
  ? chamar(() => import("@/app/api/cadastros/[entidade]/[id]/route"), metodo, { entidade, id }, corpo)
  : chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade }, corpo, `http://localhost/api/cadastros/${entidade}${qs}`);
const kits = api("kits-material");
const produtos = api("produtos");
const produtosAntiga = (qs = "") => chamar(() => import("@/app/api/produtos/route"), "GET", {}, undefined, `http://localhost/api/produtos${qs}`);
const banco = bancoDeTeste("teste_seg_custo_cadastros");

describe.skipIf(!URL_PG)("SEG-10: custo de compra só para quem vê custo (PostgreSQL real)", () => {
  let prisma: any;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x" } });
    // preço 100 com margem de 40% sobre a venda = custo 60
    ids.gas = (await prisma.produto.create({ data: { empresaId: "e1", nome: "Gás R410A", unidade: "kg", valorPadrao: 100, margemVenda: 40 } })).id;
    await prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId: ids.gas, tipo: "ENTRADA", origem: "COMPRA", quantidade: 10, saldoApos: 10, custoUnitario: 60, data: new Date("2026-11-10") } });
    ids.kit = (await prisma.kitMaterial.create({ data: { empresaId: "e1", nome: "Kit instalação", ativo: true, itens: { create: [{ produtoId: ids.gas, quantidade: 2, ordem: 0 }] } } })).id;
  }, 180_000);
  afterAll(() => banco.descer());

  describe("sem permissão de custo", () => {
    it("a lista dos kits não traz o custo de referência (os itens continuam)", async () => {
      como(SEM_CUSTO);
      const r = await kits("GET", undefined, undefined, "?pagina=1&por=20");
      expect(r.status).toBe(200);
      const k = r.json.itens[0];
      expect(k.nome).toBe("Kit instalação");
      expect(k.itens).toHaveLength(1);
      expect(k).not.toHaveProperty("custoReferencia");
      // 2 kg × 60. Sem os ids e as datas, que são sorteados e podem ter "120" por acaso (o milésimo ".120Z")
      const semSorteio = JSON.stringify(r.json, (chave, v) => (/(^id|Id|Em)$/.test(chave) ? undefined : v));
      expect(semSorteio).toContain("Gás R410A");
      expect(semSorteio).not.toContain("120");
    });
    it("produtos: a lista (as duas rotas), a página, o registro e a resposta da gravação vêm sem a margem", async () => {
      como(SEM_CUSTO);
      const lista = await produtos("GET");
      expect(lista.json.find((p: any) => p.id === ids.gas)).not.toHaveProperty("margemVenda");
      const pagina = await produtos("GET", undefined, undefined, "?pagina=1&por=20");
      expect(pagina.json.itens[0]).not.toHaveProperty("margemVenda");
      expect((await produtosAntiga()).json.find((p: any) => p.id === ids.gas)).not.toHaveProperty("margemVenda");
      const um = await produtos("GET", undefined, ids.gas);
      expect(um.json.nome).toBe("Gás R410A");
      expect(um.json).not.toHaveProperty("margemVenda");
      const editado = await produtos("PATCH", { descricao: "Cilindro 11,3 kg" }, ids.gas);
      expect(editado.status).toBe(200);
      expect(editado.json).not.toHaveProperty("margemVenda");
      // e a gravação sem a margem não mexe nela
      expect(Number((await prisma.produto.findUnique({ where: { id: ids.gas } })).margemVenda)).toBe(40);
    });
    it("o papel TECNICO nunca vê, nem com permissão de estoque", async () => {
      como(COM_ESTOQUE, "TECNICO");
      expect((await kits("GET", undefined, undefined, "?pagina=1&por=20")).json.itens[0]).not.toHaveProperty("custoReferencia");
    });
  });

  describe("quem pode ver custo continua recebendo tudo", () => {
    it("Estoque › visualizar: o custo do kit e a margem do produto", async () => {
      como(COM_ESTOQUE);
      expect((await kits("GET", undefined, undefined, "?pagina=1&por=20")).json.itens[0].custoReferencia).toEqual({ total: 120, semCusto: [] });
      expect(Number((await produtos("GET", undefined, ids.gas)).json.margemVenda)).toBe(40);
    });
    it("Orçamentos › Ver custo e margem, e o administrador", async () => {
      como(COM_VER_CUSTO);
      expect(Number((await produtos("GET", undefined, undefined, "?pagina=1&por=20")).json.itens[0].margemVenda)).toBe(40);
      como(permissoesTotais(), "ADMIN");
      expect((await kits("GET", undefined, undefined, "?pagina=1&por=20")).json.itens[0].custoReferencia.total).toBe(120);
    });
  });
});
