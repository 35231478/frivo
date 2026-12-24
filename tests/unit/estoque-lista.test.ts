/**
 * ANOTAÇÕES 02/12 — ESTOQUE: as regras puras da lista com uma informação por coluna.
 *  - o custo médio ponderado móvel (lib/estoque/regras › custoMedioMovel), conta a conta;
 *  - a busca do estoque acha pelo código de origem, pelo local e (número) pelo código do Frivo;
 *  - a planilha de produtos reconhece "Cód. Field", "Local"… e grava/exporta os dois campos novos;
 *  - o cadastro do produto tem os dois campos (texto, com limite).
 * (Banco real, tela, API, permissão de custo e multiempresa: estoque-lista-pg.test.ts.)
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { custoMedioMovel } from "@/lib/estoque/regras";
import { whereEstoque } from "@/lib/estoque/servidor";
import { mapearCabecalho } from "@/lib/importacao/motor";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { CADASTROS } from "@/lib/cadastros/registro";

const e = (quantidade: number, custoUnitario: number, saldoApos: number) => ({ quantidade, custoUnitario, saldoApos });

describe("custo médio ponderado móvel", () => {
  it("sem entrada com custo: null (a tela mostra —)", () => {
    expect(custoMedioMovel([])).toBeNull();
  });

  it("uma entrada: o custo dela; outra com saldo: a média ponderada pelo que já havia", () => {
    expect(custoMedioMovel([e(10, 10, 10)])).toBe(10);
    // saiu 4 (saldo 6, que valem 10 cada), entram 4 a 15: (6×10 + 4×15) ÷ 10 = 12
    expect(custoMedioMovel([e(10, 10, 10), e(4, 15, 10)])).toBe(12);
  });

  it("saída e ajuste não mudam o médio: só o saldo de antes da próxima entrada conta", () => {
    // 10 a 10; o saldo caiu para 1 por saídas; entram 9 a 20: (1×10 + 9×20) ÷ 10 = 19
    expect(custoMedioMovel([e(10, 10, 10), e(9, 20, 10)])).toBe(19);
    // o saldo SUBIU para 30 por ajuste/devolução (sem custo: entram pelo médio): (30×10 + 10×20) ÷ 40 = 12,5
    expect(custoMedioMovel([e(10, 10, 10), e(10, 20, 40)])).toBe(12.5);
  });

  it("saldo zero ou negativo antes da entrada: recomeça no custo da entrada", () => {
    expect(custoMedioMovel([e(10, 10, 10), e(5, 20, 5)])).toBe(20);
    expect(custoMedioMovel([e(10, 10, 10), e(5, 20, 2)])).toBe(20); // antes −3 = 0
  });

  it("o estoque de antes da 1ª entrada com custo não tem custo conhecido: não entra na média", () => {
    // havia 5 sem custo (saldo 10 depois desta entrada de 5 a 8): médio 8
    expect(custoMedioMovel([e(5, 8, 10)])).toBe(8);
  });

  it("custo zero (bonificação) entra e puxa o médio; quantidade não positiva e custo inválido são ignorados", () => {
    expect(custoMedioMovel([e(10, 10, 10), e(10, 0, 20)])).toBe(5);
    expect(custoMedioMovel([e(0, 99, 0), e(-1, 99, 0), e(2, Number.NaN, 2), e(2, -5, 2)])).toBeNull();
  });

  it("4 casas, como o custo unitário do razão", () => {
    // (1×1 + 2×2) ÷ 3 = 1,6666… → 1,6667
    expect(custoMedioMovel([e(1, 1, 1), e(2, 2, 3)])).toBe(1.6667);
  });
});

describe("busca do estoque", () => {
  const ou = (q: string) => (whereEstoque("e1", { busca: q }).OR ?? []) as Record<string, unknown>[];
  it("nome, descrição, código de origem e local (sem maiúsculas); número = também o código do Frivo", () => {
    expect(ou("FLD").map((c) => Object.keys(c)[0])).toEqual(["nome", "descricao", "sku", "codigoOrigem", "localEstoque"]);
    expect(ou("FLD")[3]).toEqual({ codigoOrigem: { contains: "FLD", mode: "insensitive" } });
    expect(ou(" 42 ")).toContainEqual({ codigo: 42 });
    expect(ou("4a")).not.toContainEqual(expect.objectContaining({ codigo: expect.anything() }));
    expect(ou("1234567890")).not.toContainEqual(expect.objectContaining({ codigo: expect.anything() })); // grande demais para o código
    expect(whereEstoque("e1", {})).not.toHaveProperty("OR");
    expect(whereEstoque("e1", { busca: "x" })).toMatchObject({ empresaId: "e1", controlaEstoque: true, ativo: true });
  });
});

describe("planilha de produtos: local e código de origem", () => {
  const def = IMPORTACOES.produtos;
  const ctx = { existentes: new Map<string, string>(), refs: {}, podeAtualizar: true };

  it("reconhece os cabeçalhos de outros sistemas (Cód. Field, Código externo, Localização…)", () => {
    for (const [cab, chave] of [
      ["Cód. Field", "codigo_origem"], ["codigo_field", "codigo_origem"], ["Cód. origem", "codigo_origem"], ["Código externo", "codigo_origem"], ["codigo_origem", "codigo_origem"],
      ["Local", "local_estoque"], ["Localização", "local_estoque"], ["local_estoque", "local_estoque"], ["Local no estoque", "local_estoque"],
    ] as const) {
      const { mapa } = mapearCabecalho(["nome", cab], def.colunas);
      expect(mapa.get(chave), cab).toBe(1);
    }
    // o "codigo" continua sendo o do Frivo
    expect(mapearCabecalho(["codigo", "Cód. Field"], def.colunas).mapa.get("codigo")).toBe(0);
  });

  it("valida e leva os dois campos ao cadastro; vazio não muda; longo demais é erro na linha", () => {
    const r = def.validar({ nome: "Gás R410A", codigo_origem: " 004512 ", local_estoque: "Almoxarifado · B3" }, ctx);
    expect(r).toMatchObject({ ok: true, dados: { codigoOrigem: "004512", localEstoque: "Almoxarifado · B3" } });
    const v = def.validar({ nome: "Gás R410A", codigo_origem: "", local_estoque: null }, ctx);
    expect(v.ok && v.dados).not.toHaveProperty("codigoOrigem");
    expect(v.ok && v.dados).not.toHaveProperty("localEstoque");
    expect(def.validar({ nome: "X", codigo_origem: "9".repeat(61) }, ctx).ok).toBe(false);
    expect(def.validar({ nome: "X", local_estoque: "x".repeat(121) }, ctx).ok).toBe(false);
  });

  it("exporta as duas colunas (exportar → preencher → importar)", () => {
    const x = def.exportar({ id: "p1", codigo: 7, nome: "Fita", unidade: "un", localEstoque: "Veículo 2", codigoOrigem: "FLD-7" }, {});
    expect(x).toMatchObject({ codigo: "7", local_estoque: "Veículo 2", codigo_origem: "FLD-7", id_sistema: "p1" });
    // os dados fiscais da NF-e (PR6) entram depois do código de origem, antes do id_sistema
    expect(def.colunas.map((c) => c.chave).filter((c) => ["local_estoque", "codigo_origem", "id_sistema"].includes(c))).toEqual(["local_estoque", "codigo_origem", "id_sistema"]);
    expect(def.colunas.at(-1)?.chave).toBe("id_sistema");
  });
});

describe("cadastro do produto e tela", () => {
  it("o cadastro tem Local no estoque e Código de origem (texto livre, opcionais) e a busca acha pelo código de origem", () => {
    const def = CADASTROS.produtos;
    expect(def.campos.filter((c) => ["localEstoque", "codigoOrigem"].includes(c.key)).map((c) => c.label)).toEqual(["Código de origem", "Local no estoque"]);
    expect(def.busca).toContain("codigoOrigem");
    expect(def.schemaCriar.parse({ nome: "X" })).toMatchObject({ localEstoque: null, codigoOrigem: null });
    expect(def.schemaEditar.parse({ codigoOrigem: "  FLD-1 " })).toEqual({ codigoOrigem: "FLD-1" });
  });

  it("a tela usa a tabela da casa com a escolha de colunas (chave nova) e o custo só para quem vê custo", () => {
    const pagina = fs.readFileSync(path.resolve(__dirname, "../../app/(dashboard)/estoque/page.tsx"), "utf8");
    const src = fs.readFileSync(path.resolve(__dirname, "../../components/estoque/lista-estoque.tsx"), "utf8");
    expect(src).toContain('tela="situacao-estoque"');
    expect(pagina).toContain("const veCusto = usuarioVeCustoDeCompra(u);");
    expect(pagina).toContain('listarEstoque(u.empresaId, sp, { comCusto: veCusto, abaPadrao: "disponivel" })');
    expect(src).toMatch(/\.\.\.\(veCusto \? \[\s*\{ id: "custoMedio"/);
    expect(src).toMatch(/\{ id: "origem", titulo: "Cód\. origem",[^}]*oculta: true/);
  });
});
