/**
 * CONVERSÃO DE UNIDADE DE MEDIDA e 3 CASAS na compra (padrão do Conta Azul), nas rotas de verdade, com PostgreSQL real:
 * 2 rolos a R$ 100,00 (1 rolo = 15 m) entram como 30 m; a conta a pagar, a tela e o documento do fornecedor ficam em rolo;
 * recebimento em partes, nota, cotação, repetição, falta do estoque, edição e devolução seguem a mesma conta. Sem o SQL,
 * a compra de sempre, a exclusão e a devolução funcionam.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { somarDias } from "@/lib/financeiro/parcelas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_medida_compra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const HOJE = chaveHojeBR(), ONTEM = somarDias(HOJE, -1);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), id = "uAdm", empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, empresaNome: "Clima", role: "OPERADOR", permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const VENC = somarDias(HOJE, 20);
const ROLO = { produtoId: "p1", descricao: "Tubo de cobre", quantidade: 2, unidade: "rolo", valorEstimado: 100, fatorConversao: 15 };
const corpo = (total: number, itens: unknown[], extra: Record<string, unknown> = {}) => ({
  tipoCompra: "PRODUTO", movimento: "COMPRA", fornecedorId: "f1", dataCompra: ONTEM, prazoNecessario: VENC, dataRecebimento: ONTEM, horaRecebimento: "10:30",
  categoriaId: "catD", contaBancariaId: "cb1", motivo: "Reposição", itens, parcelas: [{ vencimento: VENC, valor: total }], ...extra,
});

describe.skipIf(!URL_PG)("Conversão de unidade e 3 casas na compra (PostgreSQL real)", () => {
  let prisma: any;
  const saldo = async (id = "p1") => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const entrada = async () => { const m = await prisma.movimentacaoEstoque.findFirst({ where: { tipo: "ENTRADA" }, orderBy: { criadoEm: "desc" } }); return [Number(m.quantidade), Number(m.custoUnitario)]; };
  const contas = async () => (await prisma.contaPagar.findMany({ where: { empresaId: "e1", status: { not: "CANCELADO" } }, orderBy: { criadoEm: "asc" } })).map((c: any) => Number(c.valorTotal));
  const ver = async (id: string) => (await chamar("pedidos-compra/[id]", "GET", undefined, { id })).json;
  const nova = async (total: number, itens: unknown[], extra: Record<string, unknown> = {}) => {
    const r = await chamar("pedidos-compra", "POST", corpo(total, itens, extra)); expect(r.status, JSON.stringify(r.json)).toBe(201); return ver(r.json.id);
  };
  const receber = (p: any, itens: unknown[], total: number) => chamar("pedidos-compra/[id]/recebimentos", "POST", { itens, planoParcelas: [{ vencimento: VENC, valor: total }], categoriaId: "catD" }, { id: p.id });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@ct.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uAdm", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" }, { id: "uOutra", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Frigelar" }, { id: "f2", empresaId: "e2", nome: "De outra" }] });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catD", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" }, { id: "catR", empresaId: "e1", nome: "Vendas", tipo: "RECEITA" }] });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Operação" } });
    await prisma.contaBancaria.createMany({ data: [{ id: "cb1", empresaId: "e1", nome: "Padrão", padrao: true }, { id: "cb2", empresaId: "e1", nome: "Banco 2" }] });
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(async () => {
    logar();
    await prisma.contaPagar.deleteMany({ where: { empresaId: "e1" } });
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.pedidoCompraInterno.deleteMany({ where: { empresaId: "e1" } });
    await prisma.pedidoCompraRecorrencia.deleteMany({});
    await prisma.notaCompra.deleteMany({});
    await prisma.produto.deleteMany({ where: { empresaId: "e1" } });
    await prisma.produto.createMany({ data: [{ id: "p1", empresaId: "e1", nome: "Tubo de cobre", unidade: "m" }, { id: "p2", empresaId: "e1", nome: "Fluido R32", unidade: "kg" }] });
  });

  it("Compra: 2 rolos de 15 m entram como 30 m a R$ 6,6667 e a conta a pagar é de R$ 200,00", async () => {
    const p = await nova(200, [ROLO]);
    expect(p.status).toBe("CONCLUIDO");
    expect(await saldo()).toBe(30);
    expect(await entrada()).toEqual([30, 6.6667]);
    expect(await contas()).toEqual([200]);
    expect(p.itens[0]).toMatchObject({ quantidade: 30, unidade: "m", recebido: 30, medida: { quantidade: 2, unidade: "rolo", fator: 15, valor: 100 } });
    expect(p.compra.total).toBe(200);
    expect(p.compra.resumo.total).toBe(200);
  });

  it("3 casas: 1,235 kg entra 1,235 no estoque; a 4ª casa é recusada", async () => {
    const p = await nova(123.5, [{ produtoId: "p2", descricao: "Fluido", quantidade: 1.235, unidade: "kg", valorEstimado: 100 }]);
    expect(p.status).toBe("CONCLUIDO");
    expect(await saldo("p2")).toBe(1.235);
    expect(p.itens[0]).toMatchObject({ quantidade: 1.235, recebido: 1.235, medida: null });
    expect(await contas()).toEqual([123.5]);
    const r = await chamar("pedidos-compra", "POST", corpo(100, [{ produtoId: "p2", descricao: "Fluido", quantidade: 1.2345, unidade: "kg", valorEstimado: 100 }]));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("No máximo 3 casas decimais.");
  });

  it("fator que não fecha em 4 casas (1 caixa = 300 un a R$ 1.000,00): o total fica R$ 1.000,00 na compra e na devolução", async () => {
    const p = await nova(1000, [{ ...ROLO, quantidade: 1, unidade: "caixa", valorEstimado: 1000, fatorConversao: 300 }]);
    expect(p.compra.total).toBe(1000);
    expect(p.compra.resumo.total).toBe(1000);
    const lista = await (await import("@/lib/compras/lista-server")).carregarCompras({ ...sessao.atual.user } as any, { q: "1000,00", periodo: "todos" } as any);
    expect(JSON.stringify(lista)).toContain(p.numero);
    const rec = p.recebimentos[0];
    const r = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { itens: [{ itemId: rec.itens[0].id, quantidade: 300 }], motivo: "veio errado" }, { id: p.id, recebimentoId: rec.id });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    expect(r.json.valorDevolvido).toBe(1000);
    expect(await saldo()).toBe(0);
  });

  it("Pedido recebido em partes: 1 rolo de 2, depois o outro; a situação vai de Parcial a Concluído", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    expect(await saldo()).toBe(0);
    const item = p.itens[0].id;
    const a = await receber(p, [{ pedidoItemId: item, quantidade: 15, valorUnitario: 100 / 15 }], 100);
    expect(a.status, JSON.stringify(a.json)).toBeLessThan(300);
    expect([(await ver(p.id)).status, await saldo()]).toEqual(["PARCIAL", 15]);
    const b = await chamar("pedidos-compra/[id]/recebimentos", "POST", { itens: [{ pedidoItemId: item, quantidade: 15, valorUnitario: 100 / 15 }], planoParcelas: [{ vencimento: VENC, valor: 100 }], categoriaId: "catD", confirmarRepetida: true }, { id: p.id });
    expect(b.status, JSON.stringify(b.json)).toBeLessThan(300);
    expect([(await ver(p.id)).status, await saldo(), await contas()]).toEqual(["CONCLUIDO", 30, [100, 100]]);
  });

  it("recebido com sobra avisada: o pedido sobe sem perder a conversão", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    const r = await receber(p, [{ pedidoItemId: p.itens[0].id, quantidade: 45, valorUnitario: 100 / 15, aMais: 15 }], 300);
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const d = await ver(p.id);
    expect(d.status).toBe("CONCLUIDO");
    expect(d.itens[0]).toMatchObject({ quantidade: 45, medida: { quantidade: 3, unidade: "rolo", fator: 15, valor: 100 } });
  });

  it("editar: troca a conversão e o histórico mostra; salvar sem mudar não relança; voltar para metro tira a medida", async () => {
    let p = await nova(200, [ROLO]);
    const item = { ...ROLO, id: p.itens[0].id };
    const movs = () => prisma.movimentacaoEstoque.count();
    const antes = await movs();
    let r = await chamar("pedidos-compra/[id]", "PUT", { ...corpo(200, [item]), codigoReferencia: "R1", versao: p.versao }, { id: p.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await movs()).toBe(antes);
    r = await chamar("pedidos-compra/[id]", "PUT", { ...corpo(200, [{ ...item, fatorConversao: 10 }]), versao: r.json.versao }, { id: p.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.mudancas.join()).toContain("2 rolo (1 rolo = 15 m) → 2 rolo (1 rolo = 10 m)");
    expect(await saldo()).toBe(20);
    r = await chamar("pedidos-compra/[id]", "PUT", { ...corpo(200, [{ ...item, quantidade: 25, unidade: "m", valorEstimado: 8, fatorConversao: null }]), versao: r.json.versao }, { id: p.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await saldo()).toBe(25);
    expect(await prisma.compraItemMedida.count()).toBe(0);
  });

  it("sem conversão (ou na unidade do produto), o item grava como sempre, sem linha nova", async () => {
    // Sem a conversão, o pedido grava em rolo e a compra não entra como 2 m: pede a conversão ou a NF
    const p = await nova(200, [{ ...ROLO, fatorConversao: null }], { movimento: "PEDIDO" });
    expect(p.itens[0]).toMatchObject({ quantidade: 2, unidade: "rolo" });
    const r = await chamar("pedidos-compra", "POST", corpo(200, [{ ...ROLO, fatorConversao: null }]));
    expect([r.status, r.json.erro]).toEqual([400, "Tubo de cobre: pedido em rolo e estoque em m. Informe a conversão no item do pedido, ou receba pela NF, que converte a unidade."]);
    expect([await saldo(), await contas(), await prisma.pedidoCompraInterno.count()]).toEqual([0, [], 1]); // a recusada não deixa compra gravada
    await nova(60, [{ ...ROLO, unidade: "m", quantidade: 6, valorEstimado: 10, fatorConversao: 15 }]);
    expect(await prisma.compraItemMedida.count()).toBe(0);
  });

  it("o fornecedor cota por rolo: a cotação escolhida vira R$ 120,00 por rolo", async () => {
    const p = await nova(0, [{ ...ROLO, valorEstimado: null }], { movimento: "COTACAO", parcelas: [] });
    const { cotacoesDoPedido, escolherCotacao } = await import("@/lib/compras/cotacao-server");
    const c = await prisma.cotacaoCompra.create({ data: { empresaId: "e1", pedidoId: p.id, fornecedorId: "f1", situacao: "RESPONDIDA", respondidaEm: new Date(), criadoPorId: "uAdm", precos: { create: { empresaId: "e1", pedidoItemId: p.itens[0].id, valorUnitario: 120, disponivel: true } } } });
    const t = await cotacoesDoPedido("e1", p.id);
    expect(t.itens[0]).toMatchObject({ quantidade: 2, unidade: "rolo" });
    expect(t.cotacoes[0].total).toBe(240);
    await escolherCotacao("e1", "uAdm", p.id, c.id);
    const d = await ver(p.id);
    expect(d.itens[0].medida).toMatchObject({ quantidade: 2, valor: 120 });
    expect(d.compra.total).toBe(240);
  });

  it("a nota em metro atende o pedido em rolo", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    await prisma.notaCompra.create({ data: { id: "n1", empresaId: "e1", chaveAcesso: "1".repeat(44), numero: "10", serie: "1", emitenteNome: "Frigelar", emitenteCnpj: "1", xml: "<x/>", fornecedorId: "f1", dataEmissao: new Date(), valorTotal: 200, status: "LANCADA",
      itens: { create: { numeroItem: 1, codigoFornecedor: "x", descricaoFornecedor: "TUBO", unidade: "RL", quantidade: 2, fatorConversao: 15, valorUnitario: 100, valorTotal: 200, produtoId: "p1" } } } as any });
    const { vincularNota } = await import("@/lib/compras/conciliacao-server");
    const v = await prisma.$transaction((tx: any) => vincularNota(tx, { empresaId: "e1", usuarioId: "uAdm", notaId: "n1", pedidoId: p.id }));
    expect(v.status).toBe("CONCLUIDO");
    expect((await ver(p.id)).itens[0]).toMatchObject({ recebido: 30, quantidade: 30 });
  });

  it("repetir a compra: o pedido gerado leva a conversão, e a regra salva de novo não a perde", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO", repetir: { frequencia: "MENSAL", intervalo: 1, proximaEm: VENC, fimEm: null } });
    const { gerarAgora, listarRecorrencias } = await import("@/lib/compras/recorrencia-server");
    const [regra] = await listarRecorrencias("e1");
    expect(regra.itens[0].medida).toMatchObject({ quantidade: 2, unidade: "rolo", fator: 15, valor: 100 });
    const g = await gerarAgora("e1", "uAdm", regra.id, true);
    const d = await ver(g.id);
    expect(d.itens[0]).toMatchObject({ quantidade: 30, medida: { quantidade: 2, unidade: "rolo" } });
    expect(d.compra.total).toBe(200);
    expect(p.id).not.toBe(g.id);
  });

  it("o que está a caminho do estoque conta em metro, e a lista mostra como foi comprado", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    const { aCaminhoDoEstoque } = await import("@/lib/compras/sugestao-compra-server");
    expect((await aCaminhoDoEstoque("e1", ["p1"])).get("p1")).toBe(30);
    const l = await (await import("@/lib/compras/lista-server")).carregarCompras({ ...sessao.atual.user } as any, { periodo: "todos" } as any);
    expect(JSON.stringify(l)).toContain("Tubo de cobre (2 rolo)");
    expect(p.numero).toBeTruthy();
  });

  it("quem não vê valores não recebe o preço do rolo", async () => {
    const { pedidoSemValores } = await import("@/lib/compras/pedido");
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    expect(JSON.stringify(pedidoSemValores(p).itens)).not.toContain("100");
  });

  it("outro caminho mudou só o item: a medida antiga não vale mais", async () => {
    const p = await nova(200, [ROLO], { movimento: "PEDIDO" });
    await prisma.pedidoCompraItem.update({ where: { id: p.itens[0].id }, data: { quantidade: 50 } });
    expect((await ver(p.id)).itens[0]).toMatchObject({ quantidade: 50, medida: null });
  });

  it("sem o SQL aplicado: a compra de sempre, devolver e cancelar funcionam; só a conversão é recusada, com a saída", async () => {
    await prisma.$executeRawUnsafe(`ALTER TABLE "compra_item_medidas" RENAME TO "compra_item_medidas_guardada"`);
    vi.resetModules();
    try {
      const r = await chamar("pedidos-compra", "POST", corpo(200, [ROLO]));
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.json)).toContain("Informe a quantidade e o valor em m.");
      const ok = await chamar("pedidos-compra", "POST", corpo(60, [{ ...ROLO, unidade: "m", quantidade: 6, valorEstimado: 10, fatorConversao: null }]));
      expect(ok.status, JSON.stringify(ok.json)).toBe(201);
      const p = await ver(ok.json.id);
      const c = await chamar("pedidos-compra/[id]", "PUT", { ...corpo(60, [{ ...ROLO, id: p.itens[0].id, unidade: "m", quantidade: 5, valorEstimado: 12, fatorConversao: null }]), versao: p.versao }, { id: p.id });
      expect(c.status, JSON.stringify(c.json)).toBe(200);
      expect(await saldo()).toBe(5);
      const rec = (await ver(p.id)).recebimentos[0];
      const dv = await chamar("pedidos-compra/[id]/recebimentos/[recebimentoId]/devolver", "POST", { itens: [{ itemId: rec.itens[0].id, quantidade: 5 }], motivo: "veio errado" }, { id: p.id, recebimentoId: rec.id });
      expect(dv.status, JSON.stringify(dv.json)).toBeLessThan(300);
      const { excluirRegistro } = await import("@/lib/exclusao/servidor");
      expect(await excluirRegistro("pedido-compra", p.id, { ...sessao.atual.user })).toEqual({ ok: true });
      expect(await saldo()).toBe(0);
    } finally { await prisma.$executeRawUnsafe(`ALTER TABLE "compra_item_medidas_guardada" RENAME TO "compra_item_medidas"`); }
  });
});
