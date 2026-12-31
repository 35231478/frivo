/**
 * D-13 (aprovada pelo Edione), PostgreSQL real:
 *  - a perda entra na DRE de competência como despesa, numa linha própria (08 Outras despesas, as não operacionais), no mês da perda,
 *    pelo valor que continua perdido; a receita original fica; a Visão de caixa não muda (perda não é dinheiro);
 *  - na recuperação parcial, o que o cliente pagou sai da perda e o resto continua perda (na conta e na DRE);
 *  - a DRE por centro mostra a perda no centro da conta; outra empresa não entra.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/perdas-dre-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { anoBR, chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_perdas_dre_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("D-13: perda na DRE e recuperação parcial (PostgreSQL real)", () => {
  let prisma: any;
  const hoje = chaveHojeBR();
  const ano = String(anoBR(new Date()));
  const mes = Number(hoje.slice(5, 7)) - 1;
  const meio = (d: string) => new Date(`${d}T12:00:00.000Z`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "serv", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" },
    ] });
    await prisma.categoriaFinanceira.update({ where: { id: "serv" }, data: { grupoId: "g301" } });
    await prisma.centroCusto.create({ data: { id: "obras", empresaId: "e1", nome: "Obras" } });
    await prisma.contaBancaria.create({ data: { id: "banco", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", saldoInicial: 0, padrao: true } });
    // CR-2 de 3.200,50 com 1.000 recebidos (o exemplo da D-13)
    await prisma.contaReceber.create({ data: {
      id: "cr2", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Manutenção", valor: 3200.5, valorRecebido: 1000, status: "ATRASADO",
      categoriaId: "serv", centroCustoId: "obras", contaBancariaId: "banco", dataCompetencia: meio(hoje), dataVencimento: meio(hoje),
    } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "cr2", valor: 1000, data: meio(hoje), contaBancariaId: "banco" } });
    // Outra empresa com perda: não entra
    await prisma.contaReceber.create({ data: {
      id: "crX", empresaId: "e2", clienteId: "c2", numero: "CR-9", descricao: "x", valor: 999, status: "PERDA", valorPerda: 999, perdaEm: new Date(),
      dataCompetencia: meio(hoje), dataVencimento: meio(hoje),
    } });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const dre = async (base: "competencia" | "caixa") => (await import("@/lib/financeiro/dre-server")).dreDaEmpresa("e1", base, { ano });
  const secao = (d: any, s: string) => d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === s)?.secao;
  const resultado = (d: any) => d.linhas.find((l: any) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO").valores;
  const perda = (d: any) => secao(d, "OUTRAS_DESPESAS")?.grupos.find((g: any) => g.id === "OUTRAS_DESPESAS:perdas-receber");

  it("sem perda, nenhuma linha de perdas; marcada, a perda sai em Outras despesas no mês, pelo saldo perdido", async () => {
    const antes = await dre("competencia");
    expect(perda(antes)).toBeUndefined();
    expect(resultado(antes)[12]).toBe(3200.5);
    const { marcarPerda } = await import("@/lib/financeiro/perda-estorno-server");
    await prisma.$transaction((tx: any) => marcarPerda(tx, { empresaId: "e1", contaId: "cr2", motivo: "Cliente sumiu", usuarioId: "uA" }));
    const d = await dre("competencia");
    const g = perda(d);
    expect(g.rotulo).toMatch(/^08\.\d+ Perdas com contas a receber$/);
    expect(g.categorias.map((c: any) => c.rotulo)).toEqual(["Contas dadas como perda"]);
    expect([g.valores[mes], g.valores[12]]).toEqual([-2200.5, -2200.5]);
    // A receita original fica; o resultado passa a mostrar só o que entrou (1.000)
    expect(secao(d, "RECEITA_BRUTA").valores[12]).toBe(3200.5);
    expect(resultado(d)[12]).toBe(1000);
  });

  it("a Visão de caixa não tem a perda; a DRE por centro mostra a perda no centro da conta", async () => {
    expect(perda(await dre("caixa"))).toBeUndefined();
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const c = await dreCentrosDaEmpresa("e1", { de: `${ano}-01-01`, ate: `${ano}-12-31` });
    const i = c.colunas.findIndex((x: any) => x.nome === "Obras");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(perda(c).valores[i]).toBe(-2200.5);
  });

  it("recuperação parcial: 500 dos 2.200,50; a conta fica em perda com 1.700,50 e a DRE também", async () => {
    const { reverterPerda } = await import("@/lib/financeiro/perda-estorno-server");
    const r = await prisma.$transaction((tx: any) => reverterPerda(tx, {
      empresaId: "e1", contaId: "cr2", usuarioId: "uA", modo: "RECUPERAR", motivo: "Acordo",
      recebimento: { valor: 500, data: meio(hoje), formaPagamento: "PIX", contaBancariaId: "banco" },
    }));
    expect(r.continuaPerda).toBe(1700.5);
    const c = await prisma.contaReceber.findUnique({ where: { id: "cr2" } });
    expect([c.status, Number(c.valorRecebido), Number(c.valorPerda)]).toEqual(["PERDA", 1500, 1700.5]);
    const d = await dre("competencia");
    expect(perda(d).valores[12]).toBe(-1700.5);
    expect(resultado(d)[12]).toBe(1500);
    // O caixa recebe os 500
    const caixa = await dre("caixa");
    expect(secao(caixa, "RECEITA_BRUTA").valores[12]).toBe(1500);
  });

  it("o resto também pago: sai da perda e a linha some", async () => {
    const { reverterPerda } = await import("@/lib/financeiro/perda-estorno-server");
    await prisma.$transaction((tx: any) => reverterPerda(tx, { empresaId: "e1", contaId: "cr2", usuarioId: "uA", modo: "RECUPERAR", recebimento: { data: meio(hoje), contaBancariaId: "banco" } }));
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).status).toBe("RECEBIDO");
    const d = await dre("competencia");
    expect(perda(d)).toBeUndefined();
    expect(resultado(d)[12]).toBe(3200.5);
  });

  describe("perda de um mês fechado: o cliente paga depois", () => {
    // Relógio em maio/2027: perda de 900,00 em março, com março fechado em abril
    const E = "e1", rel = (iso: string) => vi.setSystemTime(new Date(iso));
    const M = { mar: 2, abr: 3, mai: 4, total: 12 };
    beforeAll(async () => {
      // A CR-2 dos testes de cima é do ano de hoje: em 2027 ela somaria no total destes
      await prisma.contaReceber.delete({ where: { id: "cr2" } });
      vi.useFakeTimers({ toFake: ["Date"] }); rel("2027-03-20T15:00:00Z");
      await prisma.contaReceber.create({ data: {
        id: "crF", empresaId: E, clienteId: "c1", numero: "CR-30", descricao: "Limpeza", valor: 1200, valorRecebido: 300, status: "ATRASADO", categoriaId: "serv", centroCustoId: "obras",
        contaBancariaId: "banco", dataCompetencia: meio("2027-02-10"), dataVencimento: meio("2027-02-20"),
      } });
      await prisma.contaReceberRecebimento.create({ data: { id: "rF", empresaId: E, contaReceberId: "crF", valor: 300, data: meio("2027-02-20"), contaBancariaId: "banco" } });
      const { marcarPerda } = await import("@/lib/financeiro/perda-estorno-server");
      await prisma.$transaction((tx: any) => marcarPerda(tx, { empresaId: E, contaId: "crF", motivo: "Sem retorno", usuarioId: "uA" }));
      rel("2027-05-10T15:00:00Z");
      const { mudarFechamento } = await import("@/lib/financeiro/mes-fechado-server");
      for (const m of ["2027-02", "2027-03", "2027-04"]) await mudarFechamento({ empresaId: E, mes: m, acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana" });
    });
    afterAll(() => { vi.useRealTimers(); });

    const linha = async (centro?: string) => {
      const d: any = await (await import("@/lib/financeiro/dre-server")).dreDaEmpresa(E, "competencia", { ano: "2027", ...(centro && { centros: [centro] }) } as any);
      const g = perda(d);
      return { marco: g?.valores[M.mar] ?? 0, maio: g?.valores[M.mai] ?? 0, total: g?.valores[M.total] ?? 0, liquido: resultado(d)[M.total] };
    };
    const conta = async () => { const c = await prisma.contaReceber.findUnique({ where: { id: "crF" } }); return [c.status, Number(c.valorRecebido), Number(c.valorPerda), !!c.perdaEm]; };
    const recuperar = async (data: string, valor?: number) => {
      const { reverterPerda } = await import("@/lib/financeiro/perda-estorno-server");
      return prisma.$transaction((tx: any) => reverterPerda(tx, { empresaId: E, contaId: "crF", usuarioId: "uA", modo: "RECUPERAR", recebimento: { valor, data: meio(data), formaPagamento: "PIX", contaBancariaId: "banco" } }));
    };
    const estornar = async (recebimentoId: string) => {
      const { estornarRecebimento } = await import("@/lib/financeiro/perda-estorno-server");
      return prisma.$transaction((tx: any) => estornarRecebimento(tx, { empresaId: E, contaId: "crF", recebimentoId, motivo: "Cheque devolvido", usuarioId: "uA" }));
    };
    const ultimo = async () => (await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: "crF", origem: "RECUPERACAO_POSTERIOR", estornadoEm: null }, orderBy: { criadoEm: "desc" } })).id;

    it("parte e resto pagos em maio: março fica igual, maio recebe a recuperação e a conta quita", async () => {
      expect(await linha()).toEqual({ marco: -900, maio: 0, total: -900, liquido: 300 });
      const r = await recuperar("2027-05-05", 400);
      expect(r.continuaPerda).toBe(500);
      expect(await conta()).toEqual(["PERDA", 700, 500, true]);
      expect(await linha()).toEqual({ marco: -900, maio: 400, total: -500, liquido: 700 });
      await recuperar("2027-05-08");
      expect(await conta()).toEqual(["RECEBIDO", 1200, 0, true]);
      expect(await linha()).toEqual({ marco: -900, maio: 900, total: 0, liquido: 1200 });
      const eventos = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "crF", tipo: "PERDA_REVERTIDA" } });
      expect(eventos[0].detalhe.replace(/\s/g, " ")).toBe("Perda de R$ 500,00 recuperada · a perda continua em 03/2027 (mês fechado) e a recuperação entra no mês do recebimento");
    });

    it("estorno: o valor volta a constar como perda; o recebimento de antes da perda espera", async () => {
      await expect(estornar("rF")).rejects.toThrow("Perda recuperada: estorne antes o recebimento da recuperação.");
      await estornar(await ultimo());
      expect(await conta()).toEqual(["PERDA", 700, 500, true]);
      expect(await linha()).toEqual({ marco: -900, maio: 400, total: -500, liquido: 700 });
      await estornar(await ultimo());
      expect(await conta()).toEqual(["PERDA", 300, 900, true]);
      expect(await linha()).toEqual({ marco: -900, maio: 0, total: -900, liquido: 300 });
    });

    it("recusas: voltar a cobrar muda março; data de abril fechado e data anterior à perda também não entram", async () => {
      const { reverterPerda } = await import("@/lib/financeiro/perda-estorno-server");
      await expect(prisma.$transaction((tx: any) => reverterPerda(tx, { empresaId: E, contaId: "crF", modo: "REABRIR" }))).rejects.toThrow(/fechado/);
      await expect(recuperar("2027-04-10")).rejects.toThrow(/fechado/);
      await expect(recuperar("2027-03-10")).rejects.toThrow("A perda foi marcada em 20/03/2027: a data do recebimento não pode ser anterior.");
      expect(await conta()).toEqual(["PERDA", 300, 900, true]);
    });

    it("março reaberto: voltar a cobrar desfaz a perda e a recuperação vira recebimento comum", async () => {
      await recuperar("2027-05-05", 400);
      const { mudarFechamento } = await import("@/lib/financeiro/mes-fechado-server");
      await mudarFechamento({ empresaId: E, mes: "2027-03", acao: "REABRIR", motivo: "Ajuste", usuarioId: "uA", usuarioNome: "Ana" });
      const { reverterPerda } = await import("@/lib/financeiro/perda-estorno-server");
      await prisma.$transaction((tx: any) => reverterPerda(tx, { empresaId: E, contaId: "crF", modo: "REABRIR" }));
      expect(await conta()).toEqual(["A_RECEBER", 700, 0, false]);
      expect(await linha()).toEqual({ marco: 0, maio: 0, total: 0, liquido: 1200 });
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: "crF", origem: "RECUPERACAO_POSTERIOR", estornadoEm: null } })).toBe(0);
    });
  });
});
