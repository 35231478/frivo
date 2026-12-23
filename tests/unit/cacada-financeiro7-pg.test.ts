/**
 * CAÇADA DO FINANCEIRO, 7ª volta, PostgreSQL real. Cada caso reproduz o defeito achado e confere a correção.
 *  - F7-2: a compra que não gerou conta a pagar podia ser recebida e nunca devolvida;
 *  - F7-3: devolver tudo soma o total da compra no centavo (o valor saía do custo por unidade, arredondado em 4 casas);
 *  - F7-4: desfazer a compra não cancela a conta que acabou de ser paga.
 * F7-1 (folha com o regime corrigido) está em folha-financeiro-pg.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_fin7_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 20/01/2027, meio-dia em Brasília */
const AGORA = new Date("2027-01-20T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Caçada do financeiro 7 (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.create({ data: { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true } });
    for (const [id, nome] of [["catA", "Peças"], ["catB", "Ferramentas"]]) await prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome, tipo: "DESPESA" } });
    for (const [id, nome] of [["obra", "Obra"], ["loja", "Loja"]]) await prisma.centroCusto.create({ data: { id, empresaId: "e1", nome } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => {
    vi.setSystemTime(AGORA);
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  let n = 0;
  /** Um pedido de um produto, recebido sem NF */
  async function comprar(quantidade: number, valorUnitario: number, extra: Record<string, unknown> = {}) {
    n++;
    await prisma.produto.create({ data: { id: `p${n}`, empresaId: "e1", codigo: n, nome: `Abraçadeira ${n}`, unidade: "un" } });
    await prisma.fornecedor.upsert({ where: { id: "f1" }, create: { id: "f1", empresaId: "e1", nome: "Peças do Vale" }, update: {} });
    const pedido = await prisma.pedidoCompraInterno.create({
      data: { empresaId: "e1", numero: `PCI-${n}`, solicitanteId: "uA", fornecedorId: "f1", status: "COTANDO", itens: { create: [{ produtoId: `p${n}`, descricao: "Abraçadeira", quantidade }] } }, include: { itens: true },
    });
    const { receberPedido } = await import("@/lib/compras/recebimento-server");
    const rec = await receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, corpo: { itens: [{ pedidoItemId: pedido.itens[0].id, quantidade, valorUnitario }], parcelas: 1, primeiroVencimento: "2027-02-10", intervalo: "mensal", ...extra } as any });
    const item = await prisma.pedidoCompraRecebimentoItem.findFirstOrThrow({ where: { recebimentoId: rec.recebimentoId } });
    const conta = await prisma.contaPagar.findFirst({ where: { recebimentoCompraId: rec.recebimentoId } });
    const devolver = async (q: number) => {
      const { devolverAoFornecedor } = await import("@/lib/compras/recebimento-server");
      return devolverAoFornecedor({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, recebimentoId: rec.recebimentoId, corpo: { itens: [{ itemId: item.id, quantidade: q }], motivo: "Veio errado" } });
    };
    return { pedido, conta, devolver };
  }

  it("F7-2: a compra que não gerou conta a pagar é devolvida: sai do estoque e não abate nada", async () => {
    const c = await comprar(10, 25, { gerarFinanceiro: false });
    expect(c.conta).toBeNull();
    const r = await c.devolver(4);
    expect([r.valorDevolvido, r.abatimentos]).toEqual([100, []]);
    const saiu = await prisma.movimentacaoEstoque.aggregate({ where: { empresaId: "e1", produtoId: `p${n}` }, _sum: { quantidade: true } });
    expect(Number(saiu._sum.quantidade)).toBe(6);
  });

  it("F7-3: devolver tudo zera a compra no centavo, de uma vez ou aos poucos, com frete e quantidade grande", async () => {
    // 1.500 × 0,06 + 10,00 de frete = 100,00; o custo por unidade é 0,0667 (× 1.500 = 100,05: passava do que estava em aberto)
    const inteira = await comprar(1500, 0.06, { frete: 10 });
    expect(Number(inteira.conta.valorTotal)).toBe(100);
    expect((await inteira.devolver(1500)).valorDevolvido).toBe(100);
    expect((await prisma.contaPagar.findUniqueOrThrow({ where: { id: inteira.conta.id } })).status).toBe("CANCELADO");
    // 3.000 × 0,0033 = 9,90 no custo; a compra é de 10,00 (sobravam 0,10 em aberto para sempre)
    const partes = await comprar(3000, 0.003, { frete: 1 });
    const valores = [];
    for (const q of [1000, 1, 1999]) valores.push((await partes.devolver(q)).valorDevolvido);
    expect(valores.reduce((s, v) => s + Math.round(v * 100), 0)).toBe(1000);
    const conta = await prisma.contaPagar.findUniqueOrThrow({ where: { id: partes.conta.id } });
    expect([Number(conta.saldoRestante), conta.status]).toEqual([0, "CANCELADO"]);
  });

  it("F7-4: a conta paga enquanto a compra é desfeita não é cancelada", async () => {
    const c = await comprar(2, 50);
    const { desfazerRecebimentos } = await import("@/lib/compras/recebimento-server");
    // O pagamento chega depois da leitura das contas e antes do cancelamento
    const tentativa = prisma.$transaction(async (tx: any) => {
      const comPagamentoNoMeio = new Proxy(tx, { get(alvo, k) {
        if (k !== "pedidoCompraRecebimentoItem") return alvo[k];
        return new Proxy(alvo[k], { get: (m, f) => (f !== "update" ? m[f] : async (a: unknown) => {
          await tx.contaPagar.update({ where: { id: c.conta.id }, data: { valorPago: 100, saldoRestante: 0, status: "PAGO_TOTAL" } });
          return m.update(a);
        }) });
      } });
      await desfazerRecebimentos(comPagamentoNoMeio, { empresaId: "e1", usuarioId: "uA", pedidoId: c.pedido.id, motivo: "Compra alterada", refaz: true });
    });
    await expect(tentativa).rejects.toThrow(/tem pagamento/);
    expect((await prisma.contaPagar.findUniqueOrThrow({ where: { id: c.conta.id } })).status).toBe("PENDENTE");
  });
});
