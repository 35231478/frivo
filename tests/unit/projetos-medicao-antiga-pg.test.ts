/**
 * Projetos / obras (O-6, PR B) — a medição antiga (Financeiro › Medições) que é de obra, com Prisma e PostgreSQL reais.
 * Só leitura: a obra de cada medição (pela OS da obra ou pelo orçamento que a originou), o atalho da "Nova medição" para a
 * obra que mede, o que já foi faturado da obra pela medição antiga — e nenhuma linha muda. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-medicao-antiga-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_medicao_antiga_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("Projetos O-6, PR B — a medição antiga que é de obra (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/projetos/medicao-antiga-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/projetos/medicao-antiga-server");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Ventura (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e1", nome: "Loja Brisa (fictícia)", cpfCnpj: "11444777000161" }, { id: "c9", empresaId: "e2", nome: "Outro (fictício)", cpfCnpj: "11222333000181" }] });
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", codigo: "ORC-10", nome: "Climatização da loja (fictício)", clienteId: "c2", criadoPorId: "u1", tokenPublico: "tk-orc1-0123456789abcdef" } });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-101", clienteId: "c1", criadoPorId: "u1", descricao: "Instalação (fictícia)" },
      { id: "os2", empresaId: "e1", numero: "OS-102", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva do contrato (fictícia)" },
      { id: "os9", empresaId: "e2", numero: "OS-901", clienteId: "c9", criadoPorId: "u2", descricao: "Outra empresa (fictícia)" },
    ] });
    // A obra 1 (Por medição) tem a OS-101; a obra 2 (entrada e parcelas) nasceu do ORC-10; a obra da outra empresa tem a OS-901
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OBR-1", titulo: "Sede (fictícia)", clienteId: "c1", planoRecebimento: "MEDICAO", situacao: "EM_EXECUCAO" } });
    await prisma.projeto.create({ data: { id: "p2", empresaId: "e1", numero: "OBR-2", titulo: "Loja (fictícia)", clienteId: "c2", planoRecebimento: "ENTRADA_PARCELAS", orcamentoId: "orc1", situacao: "EM_EXECUCAO" } });
    await prisma.projeto.create({ data: { id: "p3", empresaId: "e1", numero: "OBR-3", titulo: "Galpão encerrado (fictício)", clienteId: "c1", planoRecebimento: "MISTO", situacao: "ENCERRADO" } });
    await prisma.projeto.create({ data: { id: "p9", empresaId: "e2", numero: "OBR-1", titulo: "Outra (fictícia)", clienteId: "c9", planoRecebimento: "MEDICAO" } });
    await prisma.projetoOs.createMany({ data: [{ empresaId: "e1", projetoId: "p1", ordemServicoId: "os1", origem: "VINCULADA" }, { empresaId: "e2", projetoId: "p9", ordemServicoId: "os9", origem: "VINCULADA" }] });
    const med = (id: string, empresaId: string, clienteId: string, numero: string, status: string, valor: number, itens: Record<string, unknown>[], extra: Record<string, unknown> = {}) => prisma.medicao.create({ data: {
      id, empresaId, clienteId, numero, status, tipo: "ADICIONAL", valorTotal: valor, valorLiquido: valor, tokenPublico: `tk-${id}-0123456789abcdef`, ...extra,
      itens: { create: itens.map((i) => ({ descricao: "Item (fictício)", quantidade: 1, valorUnitario: valor, valorTotal: valor, ...i })) },
    } });
    await med("m1", "e1", "c1", "MED-1", "APROVADA", 12000, [{ ordemServicoId: "os1" }]);
    await med("m2", "e1", "c1", "MED-2", "RASCUNHO", 800, [{ ordemServicoId: "os2" }], { tipo: "MENSAL_FIXO" });
    await med("m3", "e1", "c2", "MED-3", "PAGO", 5000, [{ orcamentoId: "orc1" }], { avulsa: true, tipo: "FATURA_UNICA" });
    await med("m4", "e1", "c1", "MED-4", "CANCELADA", 300, [{ ordemServicoId: "os1" }]);
    await med("m9", "e2", "c9", "MED-1", "APROVADA", 999, [{ ordemServicoId: "os9" }]);
    // Dado cruzado (não deveria existir): um item da e1 apontando a OS de uma obra da e2 — não vira obra da e1
    await med("m5", "e1", "c1", "MED-5", "RASCUNHO", 10, [{ ordemServicoId: "os9" }]);
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a obra de cada medição antiga: pela OS da obra ou pelo orçamento que a originou; a de contrato fica fora", async () => {
    const m = await srv.obrasDasMedicoesAntigas("e1", ["m1", "m2", "m3", "m4", "m5", "m9"]);
    expect(Object.fromEntries([...m].map(([k, v]) => [k, `${v.numero} ${v.href}`]))).toEqual({
      m1: "OBR-1 /projetos/p1?aba=medicoes", // Por medição: a aba Medições
      m3: "OBR-2 /projetos/p2?aba=financeiro", // entrada e parcelas: a aba Financeiro
      m4: "OBR-1 /projetos/p1?aba=medicoes",
    });
    // Outra empresa: a medição dela não aparece para a e1, e a dela aponta para a obra dela
    expect([...(await srv.obrasDasMedicoesAntigas("e2", ["m1", "m9"])).keys()]).toEqual(["m9"]);
  });

  it("o filtro Origem: Obra da lista de Medições: só as medições de obra da empresa (a cancelada só com 'Mostrar canceladas')", async () => {
    const { whereMedicoes } = await import("@/lib/listas/filtros");
    const nums = async (empresaId: string, sp: Record<string, string>) => (await prisma.medicao.findMany({ where: whereMedicoes(empresaId, sp), orderBy: { numero: "asc" }, select: { numero: true } })).map((m: any) => m.numero);
    expect(await nums("e1", { origem: "OBRA" })).toEqual(["MED-1", "MED-3"]);
    expect(await nums("e1", { origem: "OBRA", status: "CANCELADA" })).toEqual(["MED-4"]);
    // sem o filtro, todas as vivas (a de contrato e o dado cruzado também)
    expect(await nums("e1", {})).toEqual(["MED-1", "MED-2", "MED-3", "MED-5"]);
    expect(await nums("e2", { origem: "OBRA" })).toEqual(["MED-1"]);
  });

  it("a Nova medição antiga: só as obras ativas em andamento que medem, por cliente", async () => {
    const r = await srv.obrasQueMedemPorCliente("e1");
    expect(Object.fromEntries(Object.entries(r).map(([c, l]) => [c, l.map((o) => o.numero)]))).toEqual({ c1: ["OBR-1"] });
  });

  it("o que a obra já faturou pela medição antiga (só leitura), e nada muda no banco", async () => {
    const antes = JSON.stringify(await prisma.medicao.findMany({ orderBy: { id: "asc" }, include: { itens: { orderBy: { id: "asc" } } } }));
    expect((await srv.medicoesAntigasDaObra("e1", "p1")).map((m) => [m.numero, m.status, m.valorLiquido])).toEqual([["MED-1", "APROVADA", 12000], ["MED-4", "CANCELADA", 300]]);
    expect((await srv.medicoesAntigasDaObra("e1", "p2")).map((m) => [m.numero, m.avulsa])).toEqual([["MED-3", true]]);
    expect(await srv.medicoesAntigasDaObra("e1", "p3")).toEqual([]);
    expect(await srv.medicoesAntigasDaObra("e2", "p1")).toEqual([]);
    expect(JSON.stringify(await prisma.medicao.findMany({ orderBy: { id: "asc" }, include: { itens: { orderBy: { id: "asc" } } } }))).toBe(antes);
  });
});
