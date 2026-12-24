/**
 * A conta do veículo sem categoria avisa na ficha, e o inativar em lote mostra as contas em aberto. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/veiculo-contas-pg --maxWorkers=1
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, desligar, logarComo, religarTudo, URL_PG } from "../util/modulos-pg";
import { AvisoSemCategoria, CategoriaDoVeiculo } from "@/components/veiculos/aviso-sem-categoria";
import { fraseContasDoLote, type SemCategoriaPadrao } from "@/lib/veiculos/contas-veiculo";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("o aviso da ficha", () => {
  const html = ({ falta = { configura: true }, ...p }: Partial<Parameters<typeof AvisoSemCategoria>[0]> & { falta?: SemCategoriaPadrao }) =>
    renderToStaticMarkup(createElement(CategoriaDoVeiculo, { falta, children: createElement(AvisoSemCategoria, { aba: "documentos", gera: false, contas: [], ...p }) }));
  const sem = (numero: string, status = "PENDENTE") => ({ numero, status, semCategoria: true });

  it("sem valor e sem conta, nada; com valor, o motivo e o atalho da configuração", () => {
    expect(html({})).toBe("");
    expect(texto(html({ gera: true }))).toBe("Categoria padrão de despesa de veículo não configurada. A conta a pagar do documento fica sem categoria. Configurar categorias padrão");
    expect(html({ gera: true })).toContain('href="/financeiro/categorias?padrao=1"');
    expect(texto(html({ gera: true, aba: "manutencoes" }))).toContain("Sem a categoria do fornecedor, a conta a pagar fica sem categoria.");
  });
  it("com conta lançada, diz quais; a cancelada e a que tem categoria não contam; quem não configura não vê o atalho", () => {
    const contas = [sem("CP-2"), sem("CP-1"), sem("CP-3", "CANCELADO"), { numero: "CP-4", status: "PENDENTE", semCategoria: false }, undefined];
    expect(texto(html({ contas }))).toContain("Contas a pagar sem categoria: CP-1, CP-2.");
    expect(html({ contas, falta: { configura: false } })).not.toContain("href=");
  });
  it("padrão configurada depois: as contas antigas continuam sem, e o aviso pede a conta", () => {
    expect(texto(html({ falta: null, gera: true }))).toBe("");
    expect(texto(html({ falta: null, contas: [sem("CP-1")] }))).toBe("Conta a pagar sem categoria: CP-1. A categoria padrão vale só para contas novas. Informe a categoria em cada conta.");
  });
  it("a frase do lote", () => {
    expect(fraseContasDoLote({ veiculos: 0, contas: 0, valor: 0, placas: [] })).toBe("Nenhuma conta a pagar em aberto nos veículos selecionados.");
    expect(fraseContasDoLote({ veiculos: 1, contas: 1, valor: null, placas: ["FIC1A01"] })).toBe("1 conta a pagar em aberto em 1 veículo.");
    expect(fraseContasDoLote({ veiculos: 2, contas: 3, valor: 5000, placas: [] }).replace(/\u00a0/g, " ")).toBe("3 contas a pagar em aberto em 2 veículos, total de R$ 5.000,00.");
  });
});

describe.skipIf(!URL_PG)("no banco (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_veic_contas");
  let db: any;
  const lote = (ids: string[]) => chamarRota("veiculos/contas-em-aberto", "POST", { ids });

  beforeAll(async () => {
    db = await banco.subir();
    for (const e of ["e1", "e2"]) await db.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: e === "e1" ? "12.345.678/0001-90" : "12.345.678/0002-70", email: `${e}@ficticio.test` } });
    await db.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Veículos", tipo: "DESPESA" } });
    const conta = (id: string, empresaId: string, valor: number, status = "PENDENTE", categoriaId: string | null = null, pago = 0) =>
      db.contaPagar.create({ data: { id, empresaId, numero: id.toUpperCase(), fornecedor: "Seguradora Fictícia", descricao: "x", valorTotal: valor, valorPago: pago, saldoRestante: valor - pago, status, categoriaId, dataVencimento: new Date("2027-01-10") } });
    await conta("c1", "e1", 1000); await conta("c2", "e1", 500, "PAGO_PARCIAL", "cat", 200); await conta("c3", "e1", 700, "PAGO_TOTAL", null, 700); await conta("c4", "e1", 90, "CANCELADO"); await conta("c5", "e1", 40, "VENCIDO"); await conta("c9", "e2", 800);
    await db.contaPagarRateio.create({ data: { empresaId: "e1", contaPagarId: "c5", categoriaId: "cat", valor: 40, percentual: 100 } });
    const v = (id: string, empresaId: string, docs: string[], man: string[] = [], status = "ATIVO") => db.veiculo.create({ data: {
      id, empresaId, placa: `FIC-${id}`, modelo: "Strada", status,
      documentos: { create: docs.map((contaPagarId) => ({ tipo: "SEGURO", nome: "Seguro", contaPagarId })) },
      manutencoes: { create: man.map((contaPagarId) => ({ tipo: "PREVENTIVA", descricao: "Óleo", dataRealizacao: new Date("2026-12-01"), contaPagarId })) },
    } });
    await v("v1", "e1", ["c1", "c3"], ["c2"]); await v("v2", "e1", ["c4"], ["c5"]); await v("v3", "e1", []); await v("v4", "e1", ["c1"], [], "INATIVO"); await v("v9", "e2", ["c9"]);
  }, 180_000);
  afterAll(() => banco.descer());

  it("soma o que falta pagar, sem a paga, a cancelada, o já inativo nem outra empresa", async () => {
    logarComo(sessao);
    expect((await lote(["v1", "v2", "v3", "v4", "v9"])).json.previa).toEqual({ veiculos: 2, contas: 3, valor: 1340, placas: ["FIC-v1", "FIC-v2"] });
    expect((await lote(["v3", "v4", "v9"])).json.previa).toMatchObject({ contas: 0, valor: 0 });
  });

  it("sem o Financeiro no perfil, só a quantidade; sem excluir, recusa; sem o módulo, sem prévia", async () => {
    logarComo(sessao, { role: "OPERADOR", permissoes: montarPermissoes({ veiculos: ["visualizar", "excluir"] } as any) });
    expect((await lote(["v1"])).json.previa).toMatchObject({ contas: 2, valor: null });
    logarComo(sessao, { role: "OPERADOR", permissoes: montarPermissoes({ veiculos: ["visualizar"] } as any) });
    expect((await lote(["v1"])).status).toBe(403);
    logarComo(sessao);
    expect((await lote([])).status).toBe(400);
    await desligar(db, "e1", "financeiro");
    expect((await lote(["v1"])).json.previa).toBeNull();
    await religarTudo(db);
  });

  it("a ficha sabe qual conta está sem categoria (a rateada tem) e se falta a padrão", async () => {
    const { contasDaFicha } = await import("@/lib/veiculos/despesas-server");
    const { semCategoriaDeVeiculo } = await import("@/lib/veiculos/contas-veiculo-server");
    const c: any = await contasDaFicha("e1", ["c1", "c2", "c5", "c9"]);
    expect([c.c1.semCategoria, c.c2.semCategoria, c.c5.semCategoria, c.c9]).toEqual([true, false, false, undefined]);
    const admin = { role: "ADMIN", permissoes: permissoesTotais() };
    expect(await semCategoriaDeVeiculo("e1", admin)).toEqual({ configura: true });
    expect(await semCategoriaDeVeiculo("e1", { role: "OPERADOR", permissoes: montarPermissoes({ veiculos: ["visualizar"] } as any) })).toEqual({ configura: false });
    await db.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "VEICULO", categoriaId: "cat" } });
    expect(await semCategoriaDeVeiculo("e1", admin)).toBeNull();
    expect(await semCategoriaDeVeiculo("e2", admin)).toEqual({ configura: true });
  });
});
