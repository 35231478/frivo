/**
 * "Minhas vendas" no Início de quem vende (24/12), no PostgreSQL de verdade: só as da pessoa, pelo dia da aprovação em
 * Brasília (a venda direta, pela data da venda), com a comissão dessas vendas e o mês anterior ao lado.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

/** 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");

describe.skipIf(!URL_PG)("Minhas vendas no Início (PostgreSQL real)", () => {
  const banco = bancoDeTeste("minhas_vendas");
  let minhasVendas: typeof import("@/lib/orcamentos/minhas-vendas-server").minhasVendas;
  beforeAll(async () => {
    const prisma = await banco.subir();
    ({ minhasVendas } = await import("@/lib/orcamentos/minhas-vendas-server"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: id, cnpj: `1234567800019${i}`, email: `${id}@ficticio.test` })) });
    await prisma.usuario.createMany({ data: [["teo", "e1"], ["ana", "e1"], ["rui", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, email: `${id}@ficticio.test`, senha: "x" })) });
    await prisma.cliente.createMany({ data: ["e1", "e2"].map((e) => ({ id: `c-${e}`, empresaId: e, nome: "Padaria Sol Ltda", nomeFantasia: "Padaria Sol" })) });
    const orc = (id: string, valor: number, extra: Record<string, unknown>) => ({
      id, empresaId: "e1", codigo: id.toUpperCase(), nome: `Proposta ${id}`, clienteId: "c-e1", criadoPorId: "teo", vendedorId: "teo", tokenPublico: `tk-${id}`, status: "APROVADO", totalGeral: valor, totalServicos: valor, ...extra,
    });
    const em = (iso: string) => ({ assinadoEm: new Date(iso) });
    await prisma.orcamento.createMany({ data: [
      orc("o1", 1000.1, em("2026-11-01T03:00:00Z")),                          // 01/11 00:00 em Brasília: novembro
      orc("o2", 500.2, em("2026-11-01T02:59:00Z")),                           // 31/10 23:59: outubro
      orc("o3", 2000, { ...em("2026-11-10T12:00:00Z"), status: "CONVERTIDA" }),
      orc("o4", 300, { dataVenda: new Date("2026-11-01T00:00:00Z") }),        // venda direta, sem assinatura
      orc("o5", 9000, { ...em("2026-11-10T12:00:00Z"), vendedorId: "ana" }),  // de outra pessoa
      orc("o6", 9000, { ...em("2026-11-10T12:00:00Z"), status: "CANCELADO" }),
      orc("o7", 9000, em("2026-09-10T12:00:00Z")),                            // antigo
      { ...orc("o8", 9000, em("2026-11-10T12:00:00Z")), empresaId: "e2", clienteId: "c-e2", criadoPorId: "rui", vendedorId: "rui" },
    ] });
  });
  afterAll(() => banco.descer());

  it("o mês da pessoa: aprovados em Brasília e a venda direta; sem comissão na empresa, a coluna não existe", async () => {
    const d = await minhasVendas("e1", "teo", AGORA);
    expect(d.mes).toEqual({ quantidade: 3, valor: 3300.1 });
    expect(d.anterior).toEqual({ quantidade: 1, valor: 500.2 });
    expect(d.comissao).toBeNull();
    expect(d.vendas.map((v) => [v.id, v.cliente])).toEqual([["o3", "Padaria Sol"], ["o1", "Padaria Sol"], ["o4", "Padaria Sol"]]);
  });

  it("com comissão: soma só as dela, nas vendas do mês", async () => {
    const c = (orcamentoId: string, usuarioId: string, valor: number) => ({
      empresaId: "e1", orcamentoId, usuarioId, beneficiarioNome: usuarioId, itemTipo: "SERVICO", itemId: `i-${orcamentoId}`, descricao: "Instalação", quantidade: 1, regraDescricao: "5% da venda", base: "PERC_VENDA", baseValor: valor * 20, taxa: 5, valor, quando: "APROVACAO",
    });
    await banco.prisma.comissao.createMany({ data: [c("o1", "teo", 50.01), c("o3", "teo", 100), c("o2", "teo", 25), c("o5", "ana", 450)] });
    const d = await minhasVendas("e1", "teo", AGORA);
    expect(d.comissao).toBe(150.01);
    expect(d.vendas.map((v) => v.comissao)).toEqual([100, 50.01, 0]);
    const { SecaoMinhasVendas } = await import("@/components/dashboard/minhas-vendas");
    const h = renderToStaticMarkup(createElement(SecaoMinhasVendas, { d, mes: "novembro", mesAnterior: "outubro" })).replace(/\u00a0/g, " ");
    for (const t of ["Minhas vendas em novembro", "R$ 3.300,10", "3 vendas", "R$ 150,01", "Em outubro: R$ 500,20, 1 venda."]) expect(h).toContain(t);
    // Nunca a base nem o percentual
    expect(h).not.toContain("5%");
  });
});

it("quem vê: faz orçamento e não tem o financeiro", async () => {
  const { vendeNoInicio } = await import("@/lib/orcamentos/minhas-vendas-server");
  expect(vendeNoInicio(montarPermissoes({ orcamentos: ["visualizar", "criar"] }))).toBe(true);
  expect(vendeNoInicio(montarPermissoes({ orcamentos: ["visualizar"] }))).toBe(false);
  expect(vendeNoInicio(permissoesTotais())).toBe(false);
  expect(vendeNoInicio(PRESETS.TECNICO)).toBe(false);
});
