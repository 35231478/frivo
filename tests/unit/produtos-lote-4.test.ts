/**
 * Produtos como no Conta Azul (lote 4), as regras puras: qual conversão de unidade vale na nota, quais regras fiscais
 * alcançam o produto, a folha A4 de etiquetas e os três formatos prontos.
 */
import { describe, expect, it } from "vitest";
import { erroDasConversoes, fatorDoCadastro } from "@/lib/produtos/conversao-compra";
import { CHAVES_TAMANHO_ETIQUETA, etiquetasPorFolha, modeloDosDados, MODELOS_ETIQUETA, quantasDoProduto, TAMANHOS_ETIQUETA_PRODUTO } from "@/lib/produtos/etiqueta";
import { regrasDoProduto } from "@/components/produtos/regras-fiscais-produto";
import { chaveDaEmpresa, novaChave } from "@/lib/arquivos/chave";

describe("conversão de unidade na compra", () => {
  const cs = [{ fornecedorId: null, unidade: "CX", fator: 10 }, { fornecedorId: "f1", unidade: "cx", fator: 12 }];
  it("a do fornecedor vale antes da geral; sem a unidade, nenhuma", () => {
    expect(fatorDoCadastro(cs, "cx", "f1")).toBe(12);
    expect(fatorDoCadastro(cs, "CX", "f9")).toBe(10);
    expect(fatorDoCadastro(cs, "pct", "f1")).toBeNull();
    expect(fatorDoCadastro([cs[1]], "cx", "f9")).toBeNull();
    expect(fatorDoCadastro(undefined, "cx", "f1")).toBeNull();
  });
  it("repetida só quando é o mesmo fornecedor", () => {
    expect(erroDasConversoes(cs, "un")).toBeNull();
    expect(erroDasConversoes([cs[0], cs[0]], "un")).toMatch(/repetida/);
    expect(erroDasConversoes(cs, "cx")).toMatch(/já é a do produto/);
  });
});

describe("etiquetas", () => {
  it("as folhas de 14 e 21 cabem no A4 e ficam centradas", () => {
    expect([etiquetasPorFolha("a4-14"), etiquetasPorFolha("a4-21"), etiquetasPorFolha("7x4")]).toEqual([14, 21, null]);
    for (const k of CHAVES_TAMANHO_ETIQUETA) {
      const { w, h, folha } = TAMANHOS_ETIQUETA_PRODUTO[k];
      if (!folha) continue;
      expect(folha.colunas * w + (folha.colunas - 1) * folha.vao + 2 * folha.lado).toBeCloseTo(21, 5);
      expect(folha.linhas * h + 2 * folha.topo).toBeCloseTo(29.7, 5);
    }
  });
  it("três formatos prontos; outra combinação é personalizada", () => {
    expect(MODELOS_ETIQUETA).toHaveLength(3);
    for (const m of MODELOS_ETIQUETA) expect(modeloDosDados({ ...m.dados })).toBe(m.id);
    expect(modeloDosDados({ ...MODELOS_ETIQUETA[0].dados, empresa: true })).toBeNull();
  });
  it("quantidade: a mesma para todos tem ao menos uma; por produto, zero tira", () => {
    expect(quantasDoProduto({ porProduto: false, copias: NaN, quantidades: {} }, "a")).toBe(1);
    expect(quantasDoProduto({ porProduto: true, copias: 9, quantidades: { a: 0, b: 999 } }, "a")).toBe(0);
    expect(quantasDoProduto({ porProduto: true, copias: 9, quantidades: { a: 0, b: 999 } }, "b")).toBe(50);
    expect(quantasDoProduto({ porProduto: true, copias: 9, quantidades: {} }, "c")).toBe(1);
  });
});

describe("regras fiscais no cadastro do produto", () => {
  const r = (id: string, x: object) => ({ id, nome: id, ativo: true, prioridade: 0, naturezaId: null, produtoId: null, ncm: null, cfop: null, csosn: "102", aliquotaCreditoSn: null, cstPis: "49", cstCofins: "49", ibscbsClassTrib: null, observacao: null, ...x });
  it("as que alcançam o produto, na ordem em que valem", () => {
    const todas = [r("geral", {}), r("ncm", { ncm: "8415" }), r("dele", { produtoId: "p1" }), r("outro", { produtoId: "p2" }), r("outro-ncm", { ncm: "7411" }), r("inativa", { ativo: false }), r("natureza", { naturezaId: "n1" })];
    expect(regrasDoProduto(todas, { id: "p1", nome: "Split", ncm: "84151011" }).map((x) => x.id)).toEqual(["dele", "ncm", "natureza", "geral"]);
    // Produto ainda não salvo: as do NCM e as gerais
    expect(regrasDoProduto(todas, { id: "", nome: "Novo", ncm: "" }).map((x) => x.id)).toEqual(["natureza", "geral"]);
  });
});

it("a foto do produto tem chave própria, da empresa", () => {
  const k = novaChave("e1", "produto-foto", "image/png");
  expect([chaveDaEmpresa(k, "e1"), chaveDaEmpresa(k, "e2")]).toEqual([true, false]);
});
