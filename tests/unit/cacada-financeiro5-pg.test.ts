/**
 * Caçada do financeiro, 5ª volta (docs/varredura/cacada-financeiro5.md): PostgreSQL real, rotas de verdade.
 *  - F5-1: "Esta e as próximas em aberto" na despesa que se repete não recua o vencimento das próximas.
 *  - F5-2: devolver ao fornecedor abate a parcela e leva o rateio dela junto.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-financeiro5-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_fin5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 20/01/2027, meio-dia em Brasília */
const AGORA = new Date("2027-01-20T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

/** O "R$" sai com o espaço que não quebra */
const liso = (t: string) => t.replace(/\u00a0/g, " ");

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Caçada do financeiro 5 (PostgreSQL real)", () => {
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

  describe("F5-1: esta e as próximas, na despesa que vence no mês seguinte ao da competência", () => {
    /** Energia: competência em janeiro, vencimento no dia 10 do mês seguinte */
    const energia = async (x: Record<string, unknown> = {}, repeticao: Record<string, unknown> = {}) => {
      const r = await chamar("contas-pagar", "POST", {
        descricao: "Energia", valorTotal: 800, dataVencimento: "2027-02-10", dataCompetencia: "2027-01-31", ...x,
        repeticao: { unidade: "MES", passo: 1, ocorrencias: 4, primeiroVencimento: "2027-02-10", ...repeticao },
      });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      return r.json.recorrenciaId as string;
    };
    const contas = async (recorrenciaId: string) => (await prisma.contaPagar.findMany({ where: { recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } }))
      .map((c: any) => `${c.recorrenciaNumero}|${c.status}|${Number(c.valorTotal)}|${c.dataVencimento.toISOString().slice(0, 10)}`);
    const id = async (recorrenciaId: string, n: number) => (await prisma.contaPagar.findFirst({ where: { recorrenciaId, recorrenciaNumero: n } })).id;
    const proximas = (conta: string, corpo: Record<string, unknown>) => chamar("contas-pagar/[id]", "PUT", { ...corpo, escopo: "ESTA_E_PROXIMAS" }, { id: conta });

    it("só o valor mudou (a tela manda o vencimento igual): as datas das próximas ficam como estão", async () => {
      const regra = await energia();
      const r = await proximas(await id(regra, 2), { valorTotal: 950, dataVencimento: "2027-03-10" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await contas(regra)).toEqual(["1|PENDENTE|800|2027-02-10", "2|PENDENTE|950|2027-03-10", "3|PENDENTE|950|2027-04-10", "4|PENDENTE|950|2027-05-10"]);
    });

    it("o dia mudou: as próximas ganham o dia novo no mês em que cada uma vence", async () => {
      const regra = await energia();
      expect((await proximas(await id(regra, 2), { valorTotal: 800, dataVencimento: "2027-03-15" })).status).toBe(200);
      expect(await contas(regra)).toEqual(["1|PENDENTE|800|2027-02-10", "2|PENDENTE|800|2027-03-15", "3|PENDENTE|800|2027-04-15", "4|PENDENTE|800|2027-05-15"]);
    });

    it("o vencimento empurrado pelo fim de semana não vira o dia das próximas", async () => {
      // 10/04/2027 é sábado: a 3ª vence na segunda, dia 12
      const regra = await energia({}, { ajusteDiaNaoUtil: "POSTERGAR" });
      expect((await contas(regra))[2]).toBe("3|PENDENTE|800|2027-04-12");
      expect((await proximas(await id(regra, 3), { valorTotal: 900, dataVencimento: "2027-04-12" })).status).toBe(200);
      expect((await contas(regra)).slice(2)).toEqual(["3|PENDENTE|900|2027-04-12", "4|PENDENTE|900|2027-05-10"]);
    });

    it("a próxima que estava vencida e ganhou uma data futura volta a ficar em aberto", async () => {
      const regra = await energia({ dataVencimento: "2027-01-05" }, { primeiroVencimento: "2027-01-05" });
      vi.setSystemTime(new Date("2027-02-08T15:00:00Z"));
      await prisma.contaPagar.updateMany({ where: { recorrenciaId: regra, dataVencimento: { lt: new Date("2027-02-08") } }, data: { status: "VENCIDO" } });
      expect((await proximas(await id(regra, 1), { valorTotal: 800, dataVencimento: "2027-01-20" })).status).toBe(200);
      expect((await contas(regra)).slice(0, 2)).toEqual(["1|VENCIDO|800|2027-01-20", "2|PENDENTE|800|2027-02-20"]);
    });

    it("o histórico de cada próxima mostra o que mudou e quem mudou", async () => {
      const regra = await energia();
      const origem = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra, recorrenciaNumero: 2 } });
      await proximas(origem.id, { valorTotal: 950, dataVencimento: "2027-03-15" });
      const eventos = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: await id(regra, 3) } });
      expect(eventos.map((e: any) => [e.tipo, e.usuarioId, liso(e.detalhe)])).toEqual([
        ["EDITADA", "uA", `Alterada junto com a ${origem.numero} (esta e as próximas em aberto): Valor: R$ 800,00 → R$ 950,00; Vencimento: 10/04/2027 → 15/04/2027`],
      ]);
      // e o da própria conta também diz o valor e o vencimento (antes ficavam de fora)
      const daConta = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: origem.id } });
      expect(daConta.map((e: any) => liso(e.detalhe))).toEqual(["Valor: R$ 800,00 → R$ 950,00; Vencimento: 10/03/2027 → 15/03/2027"]);
      expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: await id(regra, 1) } })).toBe(0);
    });
  });

  it("F5-2: a devolução ao fornecedor leva o rateio da parcela para o valor novo", async () => {
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Capacitor", unidade: "un" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças do Vale" } });
    for (const [id, nome] of [["catA", "Peças"], ["catB", "Ferramentas"]]) await prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome, tipo: "DESPESA" } });
    const pedido = await prisma.pedidoCompraInterno.create({
      data: { empresaId: "e1", numero: "PCI-1", solicitanteId: "uA", fornecedorId: "f1", status: "COTANDO", itens: { create: [{ produtoId: "p1", descricao: "Capacitor", quantidade: 10 }] } }, include: { itens: true },
    });
    const { receberPedido, devolverAoFornecedor } = await import("@/lib/compras/recebimento-server");
    const { gravarRateioPagar, lerRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    const rec = await receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, corpo: { itens: [{ pedidoItemId: pedido.itens[0].id, quantidade: 10, valorUnitario: 100 }], parcelas: 1, primeiroVencimento: "2027-02-10", intervalo: "mensal" } as any });
    const conta = await prisma.contaPagar.findFirstOrThrow({ where: { recebimentoCompraId: rec.recebimentoId } });
    await gravarRateioPagar(prisma, { empresaId: "e1", contaId: conta.id, linhas: [
      { categoriaId: "catA", valor: 700, percentual: 70, centros: [] }, { categoriaId: "catB", valor: 300, percentual: 30, centros: [] },
    ] });
    const item = await prisma.pedidoCompraRecebimentoItem.findFirstOrThrow({ where: { recebimentoId: rec.recebimentoId } });
    await devolverAoFornecedor({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, recebimentoId: rec.recebimentoId, corpo: { itens: [{ itemId: item.id, quantidade: 2 }], motivo: "Veio com defeito" } });
    const depois = await prisma.contaPagar.findUniqueOrThrow({ where: { id: conta.id } });
    expect([Number(depois.valorTotal), Number(depois.saldoRestante)]).toEqual([800, 800]);
    expect((await lerRateioPagar(prisma, conta.id)).map((l) => [l.categoriaId, l.valor])).toEqual([["catA", 560], ["catB", 240]]);
  });
});
