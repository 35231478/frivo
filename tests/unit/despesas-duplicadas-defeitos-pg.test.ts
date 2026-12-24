/**
 * Despesas possivelmente duplicadas — avisos do caçador de defeitos (PostgreSQL real):
 *  - o nome do fornecedor sem cadastro compara sem acento e sem espaço a mais também no SQL (antes o SQL cortava
 *    "Posto São Jorge" × "Posto Sao  Jorge" antes da regra em JS);
 *  - dois "Não são duplicadas" ao mesmo tempo gravam o evento uma vez só em cada conta.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/despesas-duplicadas-defeitos-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { TIPO_DUPLICIDADE_CONFERIDA } from "@/lib/financeiro/despesas-duplicadas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_duplicadas_def_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("despesas duplicadas: acento, espaço e clique duplo (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/despesas-duplicadas-server");
  const venc = new Date("2027-02-10T00:00:00.000Z");
  const cp = (id: string, fornecedor: string, o: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
    id, empresaId: "e1", numero: id.toUpperCase(), fornecedor, descricao: "Combustível", valorTotal: 320, saldoRestante: 320, dataVencimento: venc, ...o,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/despesas-duplicadas-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e1@x.com" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "e2@x.com" } });
    // Sem cadastro de fornecedor: o mesmo posto escrito de dois jeitos
    await cp("a1", "Posto São Jorge");
    await cp("a2", "  posto sao   JORGE ");
    // Outro posto, mesmo valor e dia: não é o mesmo fornecedor
    await cp("a3", "Posto Santa Rita");
    // Cedilha e til: "Climatização Açaí" × "Climatizacao Acai"
    await cp("b1", "Climatização Açaí", { valorTotal: 99.9, saldoRestante: 99.9 });
    await cp("b2", "Climatizacao Acai", { valorTotal: 99.9, saldoRestante: 99.9 });
    // A outra empresa com o mesmo par não aparece
    await prisma.contaPagar.create({ data: { id: "o1", empresaId: "e2", numero: "O1", fornecedor: "Posto São Jorge", descricao: "x", valorTotal: 320, saldoRestante: 320, dataVencimento: venc } });
    await prisma.contaPagar.create({ data: { id: "o2", empresaId: "e2", numero: "O2", fornecedor: "Posto Sao Jorge", descricao: "x", valorTotal: 320, saldoRestante: 320, dataVencimento: venc } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("com e sem acento, com espaço a mais: o mesmo fornecedor vira um grupo (só da empresa)", async () => {
    const grupos = await srv.gruposDuplicados("e1");
    expect(grupos.map((g) => g.contas.map((c) => c.id).sort())).toEqual(expect.arrayContaining([["a1", "a2"], ["b1", "b2"]]));
    expect(grupos).toHaveLength(2);
    expect(grupos.flatMap((g) => g.contas.map((c) => c.id))).not.toContain("a3");
  });

  it("folha em dobro: o aviso do sino conta o que a tela mostra a quem não tem a permissão Folha", async () => {
    await prisma.categoriaFinanceira.create({ data: { id: "cat-folha", empresaId: "e1", nome: "Salários", tipo: "DESPESA" } });
    await cp("s1", "Colaborador fictício", { valorTotal: 1500, saldoRestante: 1500, categoriaId: "cat-folha" });
    await cp("s2", "Colaborador fictício", { valorTotal: 1500, saldoRestante: 1500, categoriaId: "cat-folha" });
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { montarPermissoes, permissoesTotais } = await import("@/lib/permissoes");
    const noSino = async (permissoes: any, role: string) => (await contarSino({
      empresaId: "e1", usuarioId: "u1", escopo: escopoDoSino({ permissoes, role, restrito: false }), filtroTecnico: {}, quem: { id: "u1", role, permissoes },
    })).despesasDuplicadas;
    // Quem vê a folha: os três grupos; quem não vê: só os dois da tela dele
    expect([await noSino(permissoesTotais(), "ADMIN"), (await srv.telaDuplicadas("e1", false)).length]).toEqual([3, 3]);
    expect([await noSino(montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR"), (await srv.telaDuplicadas("e1", true)).length]).toEqual([2, 2]);
    await prisma.contaPagar.deleteMany({ where: { id: { in: ["s1", "s2"] } } });
  });

  // Mês dos enganos (rodada 11): o boleto pago em dobro ficava com as duas pagas e o aviso nunca aparecia
  it("pago em dobro: as duas pagas aparecem por 60 dias depois do vencimento, até conferir ou cancelar", async () => {
    const dia = (n: number) => new Date(`${chaveHojeBR(n)}T00:00:00.000Z`);
    const pago = { valorTotal: 777, saldoRestante: 0, valorPago: 777, status: "PAGO_TOTAL" };
    await cp("p1", "Distribuidora Exemplo", { ...pago, dataVencimento: dia(-5) });
    await cp("p2", "Distribuidora Exemplo", { ...pago, dataVencimento: dia(-5) });
    // Antigas: o histórico não enche o aviso
    await cp("v1", "Distribuidora Exemplo", { ...pago, dataVencimento: dia(-61) });
    await cp("v2", "Distribuidora Exemplo", { ...pago, dataVencimento: dia(-61) });
    const pagas = async () => (await srv.telaDuplicadas("e1")).filter((g) => g.todasPagas).map((g) => g.contas.map((c) => c.id));
    expect(await pagas()).toEqual([["p1", "p2"]]);
    expect((await srv.telaDuplicadas("e1")).filter((g) => !g.todasPagas)).toHaveLength(2);
    // Estornada e cancelada a que sobrou, o grupo sai; conferida ("Não são duplicadas"), também
    await prisma.contaPagar.update({ where: { id: "p2" }, data: { status: "CANCELADO" } });
    expect(await pagas()).toEqual([]);
    await prisma.contaPagar.update({ where: { id: "p2" }, data: { status: "PAGO_TOTAL" } });
    await srv.marcarNaoDuplicadas("e1", ["p1", "p2"], null);
    expect(await pagas()).toEqual([]);
    await prisma.contaPagar.deleteMany({ where: { id: { in: ["p1", "p2", "v1", "v2"] } } });
  });

  it("dois 'Não são duplicadas' ao mesmo tempo: o evento entra uma vez em cada conta", async () => {
    // Várias abas clicando juntas (o banco atende em paralelo: connection_limit 8)
    const r = await Promise.all(Array.from({ length: 6 }, () => srv.marcarNaoDuplicadas("e1", ["a1", "a2"], null)));
    const eventos = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: { in: ["a1", "a2"] }, tipo: TIPO_DUPLICIDADE_CONFERIDA } });
    expect(eventos.map((e: { contaPagarId: string }) => e.contaPagarId).sort()).toEqual(["a1", "a2"]);
    // Uma das duas chamadas marcou as duas contas; a outra não achou nada novo
    expect(r.map((x) => x.marcadas).sort()).toEqual([0, 0, 0, 0, 0, 2]);
  });
});
