/**
 * Contas a pagar, P2: as despesas que o Frivo lança sozinho nascem com a categoria padrão da empresa (Configurar
 * categorias padrão), com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`):
 *  - nota de compra: o rascunho financeiro vem com a categoria aprendida do fornecedor; sem ela, a padrão;
 *  - despesa de veículo (IPVA, seguro, licenciamento): a conta nasce com a padrão;
 *  - despesa de campo: o mapa de Configurações vem antes; sem ele, a padrão; categorias diferentes no mesmo
 *    reembolso agrupado vão para a padrão (no lugar de "Reembolsos de despesas de campo");
 *  - sem nada configurado, tudo como antes (sem categoria; na despesa de campo, a de mesmo nome);
 *  - padrão inativa não vale; o padrão de uma empresa não vale na outra.
 * A comissão está em `comissoes-pg` (o fechamento do mês).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/categorias-padrao-despesas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { categoriaFinanceiraDe } from "@/lib/tecnico/despesas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cat_padrao_desp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML1 = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const XML2 = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4610-frigelar.xml"), "utf8");
vi.setConfig({ testTimeout: 60_000 });

describe("despesa de campo: a ordem da categoria (puro)", () => {
  const ativas = [{ id: "mapa", nome: "Viagens" }, { id: "padrao", nome: "Despesas de campo" }, { id: "nome", nome: "Combustível" }];
  it("escolhida, depois o mapa, depois a padrão, depois a de mesmo nome", () => {
    expect(categoriaFinanceiraDe("COMBUSTIVEL", { escolhida: "nome", mapa: { COMBUSTIVEL: "mapa" }, ativas, padrao: "padrao" })).toBe("nome");
    expect(categoriaFinanceiraDe("COMBUSTIVEL", { mapa: { COMBUSTIVEL: "mapa" }, ativas, padrao: "padrao" })).toBe("mapa");
    expect(categoriaFinanceiraDe("COMBUSTIVEL", { mapa: {}, ativas, padrao: "padrao" })).toBe("padrao");
    expect(categoriaFinanceiraDe("COMBUSTIVEL", { mapa: {}, ativas, padrao: null })).toBe("nome");
    // A padrão que não está entre as ativas (inativa, grupo, da outra empresa) não vale
    expect(categoriaFinanceiraDe("COMBUSTIVEL", { mapa: {}, ativas, padrao: "sumiu" })).toBe("nome");
  });
});

describe.skipIf(!URL_PG)("categorias padrão das despesas automáticas (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "beto@ficticio.test", senha: "x" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cCompra", empresaId: "e1", nome: "Compras de materiais", tipo: "DESPESA" },
      { id: "cAprendida", empresaId: "e1", nome: "Peças", tipo: "DESPESA" },
      { id: "cFrota", empresaId: "e1", nome: "Frota", tipo: "DESPESA" },
      { id: "cCampo", empresaId: "e1", nome: "Despesas de campo", tipo: "DESPESA" },
      { id: "cCombustivelE2", empresaId: "e2", nome: "Combustível", tipo: "DESPESA" },
    ] });
    await prisma.categoriaPadrao.createMany({ data: [
      { empresaId: "e1", operacao: "NOTA_COMPRA", categoriaId: "cCompra" },
      { empresaId: "e1", operacao: "VEICULO", categoriaId: "cFrota" },
      { empresaId: "e1", operacao: "DESPESA_CAMPO", categoriaId: "cCampo" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("nota de compra: sem nada aprendido, a padrão; com a aprendida do fornecedor, ela", async () => {
    const lib = await import("@/lib/compras/notas");
    const { nota, fornecedor } = await lib.importarNota({ empresaId: "e1", usuarioId: "u1", xml: XML1 });
    expect(nota.categoriaId).toBe("cCompra");
    await prisma.fornecedor.update({ where: { id: fornecedor.id }, data: { categoriaPadraoId: "cAprendida" } });
    const { nota: n2 } = await lib.importarNota({ empresaId: "e1", usuarioId: "u1", xml: XML2 });
    expect(n2.categoriaId).toBe("cAprendida");
  });

  it("veículo: a conta do IPVA nasce com a padrão; padrão inativa ou da outra empresa não vale", async () => {
    const { sincronizarDespesasDoVeiculo } = await import("@/lib/veiculos/despesas-server");
    const doc = (id: string, veiculoId: string, empresa: string) => ({ id, veiculoId, tipo: "IPVA", nome: `IPVA ${empresa}`, valor: 1234.56, dataVencimento: new Date("2027-01-20") });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada", documentos: { create: [{ ...doc("d1", "v1", "e1"), veiculoId: undefined }] } } });
    await prisma.veiculo.create({ data: { id: "v2", empresaId: "e2", placa: "XYZ9K88", modelo: "Strada", documentos: { create: [{ ...doc("d2", "v2", "e2"), veiculoId: undefined }] } } });
    expect(await sincronizarDespesasDoVeiculo("v1", "e1")).toEqual({ criadas: 1, atualizadas: 0 });
    expect(await sincronizarDespesasDoVeiculo("v2", "e2")).toEqual({ criadas: 1, atualizadas: 0 });
    const conta = async (docId: string) => prisma.contaPagar.findUnique({ where: { id: (await prisma.veiculoDocumento.findUnique({ where: { id: docId } })).contaPagarId } });
    expect((await conta("d1")).categoriaId).toBe("cFrota");
    expect((await conta("d2")).categoriaId).toBeNull();

    await prisma.categoriaFinanceira.update({ where: { id: "cFrota" }, data: { ativo: false } });
    try {
      await prisma.veiculoDocumento.create({ data: { id: "d3", veiculoId: "v1", tipo: "SEGURO", nome: "Apólice", valor: 900, dataVencimento: new Date("2027-03-01") } });
      await sincronizarDespesasDoVeiculo("v1", "e1");
      expect((await conta("d3")).categoriaId).toBeNull();
    } finally {
      await prisma.categoriaFinanceira.update({ where: { id: "cFrota" }, data: { ativo: true } });
    }
  });

  it("despesa de campo: o mapa vem antes; sem ele, a padrão; dois tipos no mesmo reembolso agrupado, a padrão; sem padrão, a de mesmo nome", async () => {
    const { ligarAoReembolso } = await import("@/lib/reembolso/servidor");
    for (const [e, t] of [["e1", "t1"], ["e2", "t2"]]) {
      await prisma.tecnico.create({ data: { id: t, empresaId: e, nome: `Técnico ${e}`, cpf: "00000000000", telefone: "11999999999" } });
    }
    let n = 0;
    const aprovar = async (empresaId: string, tecnicoId: string, categoria: "COMBUSTIVEL" | "PEDAGIO") => {
      const id = `desp${++n}`;
      await prisma.despesaCampo.create({ data: {
        id, empresaId, tecnicoId, usuarioId: empresaId === "e1" ? "u1" : "u2", categoria, valor: 50, data: new Date("2026-12-09"),
        pagamento: "PROPRIO", clientId: `cli-${id}`, status: "APROVADA",
      } });
      return prisma.$transaction((tx: any) => ligarAoReembolso(tx, { empresaId, despesaId: id, tecnicoId, categoria, hoje: "2026-12-10" }));
    };
    const categoriaDa = async (contaId: string) => (await prisma.contaPagar.findUnique({ where: { id: contaId } })).categoriaId;

    // Um tipo só: a padrão (nada no mapa)
    const r1 = await aprovar("e1", "t1", "COMBUSTIVEL");
    expect(await categoriaDa(r1.contaPagarId)).toBe("cCampo");
    // Dois tipos no mesmo reembolso (agrupado) ou um só (avulso): de qualquer jeito, a padrão
    const r2 = await aprovar("e1", "t1", "PEDAGIO");
    expect(await categoriaDa(r2.contaPagarId)).toBe("cCampo");
    expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e1", nome: { in: ["Reembolsos de despesas de campo", "Pedágio", "Combustível"] } } })).toBe(0);

    // O mapa de Configurações vem antes da padrão
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { despesasCampoCategorias: { COMBUSTIVEL: "cAprendida" } } });
    await prisma.contaPagar.updateMany({ where: { empresaId: "e1" }, data: { status: "CANCELADO" } });
    const r3 = await aprovar("e1", "t1", "COMBUSTIVEL");
    expect(await categoriaDa(r3.contaPagarId)).toBe("cAprendida");

    // Sem padrão (outra empresa): a de mesmo nome, como antes
    const r4 = await aprovar("e2", "t2", "COMBUSTIVEL");
    expect(await categoriaDa(r4.contaPagarId)).toBe("cCombustivelE2");
  });
});
