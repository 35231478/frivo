/**
 * O orçamento e a OS de 120 itens gravam em lote: poucos pedidos ao banco, e cada material e cada peça ligados à linha
 * certa mesmo quando o banco devolve as linhas em outra ordem.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: async () => true }));
vi.mock("@/lib/estoque/custo", () => ({ custosMedios: async () => new Map([["p-solto", 7], ["comp-a", 2]]) }));
vi.mock("@/lib/produtos/kit-server", () => ({
  kitsDosProdutos: async () => new Map([["p-kit", { nome: "Kit", itens: [
    { produtoId: "comp-a", nome: "Tubo", unidade: "m", quantidade: 3, controlaEstoque: true },
    { produtoId: "comp-b", nome: "Fita", unidade: "un", quantidade: 1, controlaEstoque: false },
  ] }]]),
}));

/** Um banco de mentira: guarda as linhas, conta os pedidos e devolve de trás para a frente */
function banco() {
  const tabelas: Record<string, any[]> = {}; let pedidos = 0, n = 0;
  const tabela = (t: string) => ({
    createMany: async ({ data }: any) => { pedidos++; (tabelas[t] ??= []).push(...data.map((d: any) => ({ id: `${t}${n++}`, ...d }))); },
    createManyAndReturn: async ({ data }: any) => { pedidos++; const l = data.map((d: any) => ({ id: `${t}${n++}`, ...d })); (tabelas[t] ??= []).push(...l); return [...l].reverse(); },
    create: async () => { throw new Error("item a item"); },
    findMany: async ({ where }: any) => { pedidos++; return where.id.in.map((id: string) => ({ id, nome: `Nome ${id}`, unidade: "un", controlaEstoque: id !== "p-sem" })); },
  });
  const tx = new Proxy({}, { get: (_, t: string) => tabela(t) }) as any;
  return { tx, tabelas, pedidos: () => pedidos };
}

const material = (nome: string, ordem: number) => ({ id: "do-navegador", produtoId: null, descricao: nome, unidade: "un", comportamento: "VENDA_A_PARTE", quantidade: 1, quantidadePadrao: 1, valorVendaUnit: 1, custoUnit: null, origem: "AVULSO", ordem });
const linha = (descricao: string, ordem: number) => ({ descricao, quantidade: 1, valorUnitario: 1, valorTotal: 1, observacao: null, ordem });

describe("gravação em lote", () => {
  it("orçamento: 48 serviços com 2 materiais, 72 produtos e as peças em 3 pedidos, cada peça no material dela", async () => {
    const { gravarItensOrcamento } = await import("@/lib/orcamentos/materiais-server");
    const b = banco();
    const servicos = Array.from({ length: 48 }, (_, i) => ({ ...linha(`S${i}`, i), valorBase: 1, ajusteMateriais: 0, valorManual: false, materiais: [material(`S${i}-m0`, 0), material(`S${i}-m1`, 1)] }));
    const produtos = Array.from({ length: 72 }, (_, i) => linha(`P${i}`, i));
    const pecas = servicos.map((_, i) => ({ ...linha(`peça de S${i}-m1`, 72 + i), idxServico: i, idxMaterial: 1 }));
    await gravarItensOrcamento(b.tx, "o1", { servicos, produtos, pecas } as any);
    expect(b.pedidos()).toBe(3);
    const { orcamentoServico: s, orcamentoMaterial: m, orcamentoProduto: p } = b.tabelas;
    expect([s.length, m.length, p.length]).toEqual([48, 96, 120]);
    for (const x of m) expect(x.descricao).toMatch(new RegExp(`^${s.find((l) => l.id === x.orcamentoServicoId).descricao}-m`));
    for (const x of p.filter((l) => l.materialId)) expect(x.descricao).toBe(`peça de ${m.find((l) => l.id === x.materialId).descricao}`);
    expect(p.filter((l) => l.materialId)).toHaveLength(48);
    // O id do material nunca é o que veio do navegador, e os índices de apoio não vão para o banco
    expect(m.some((l) => l.id === "do-navegador")).toBe(false);
    expect(Object.keys(p[80])).not.toContain("idxServico");
  });

  it("orçamento sem itens não chama o banco", async () => {
    const { gravarItensOrcamento } = await import("@/lib/orcamentos/materiais-server");
    const b = banco();
    await gravarItensOrcamento(b.tx, "o1", { servicos: [], produtos: [], pecas: [] });
    expect(b.pedidos()).toBe(0);
  });

  it("OS: os itens, os materiais e a separação dos produtos em lote, com o kit aberto e o produto sem estoque de fora", async () => {
    const { copiarItensParaOs } = await import("@/lib/orcamentos/gerar-os-server");
    const { itensParaOs } = await import("@/lib/orcamentos/gerar-os");
    const b = banco();
    const servicos = Array.from({ length: 40 }, (_, i) => ({ id: `os${i}`, ...linha(`S${i}`, i), materiais: [{ ...material(`S${i}-m0`, 0), id: `mat${i}` }] }));
    const produtos = [
      ...servicos.map((_, i) => ({ ...linha(`peça ${i}`, 100 + i), produtoId: "p-solto", materialId: `mat${i}` })),
      ...Array.from({ length: 30 }, (_, i) => ({ ...linha(`P${i}`, i), quantidade: 2, produtoId: "p-solto" })),
      { ...linha("Kit", 30), quantidade: 2, produtoId: "p-kit" }, { ...linha("Sem estoque", 31), produtoId: "p-sem" }, { ...linha("Livre", 32), produtoId: null },
    ];
    await copiarItensParaOs(b.tx, "e1", "osx", itensParaOs(servicos, produtos));
    expect(b.pedidos()).toBe(5);
    const itens = b.tabelas.osItemOrcamento, mats = b.tabelas.osMaterial;
    expect(itens).toHaveLength(113);
    expect(itens.map((i) => i.ordem)).toEqual(Array.from({ length: 113 }, (_, i) => i));
    for (const x of itens.filter((i) => i.materialId)) expect(mats.find((m) => m.id === x.materialId).descricao).toBe(`S${x.descricao.split(" ")[1]}-m0`);
    const soltos = mats.filter((m) => m.produtoId === "p-solto");
    expect(soltos).toHaveLength(30);
    expect(soltos[0]).toMatchObject({ comportamento: "VENDA_A_PARTE", quantidade: 2, custoUnit: 7, origem: "AVULSO", ordemServicoId: "osx" });
    expect(mats.filter((m) => m.origem === "KIT")).toMatchObject([{ produtoId: "comp-a", quantidade: 6, custoUnit: 2, kitNome: "Kit", valorVendaUnit: 0 }]);
    expect(mats).toHaveLength(40 + 30 + 1);
  });
});
