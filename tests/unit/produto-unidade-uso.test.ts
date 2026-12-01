/**
 * ESTOQUE-CONTAGEM (parte 2) — unidade de uso do produto, regra pura. Contas à mão: tubo de cobre 1/4, 1 m = 0,123 kg.
 */
import { describe, expect, it } from "vitest";
import { erroUnidadeUso, paraEstoque, paraUso, textoQuantidade, usoDoProduto } from "@/lib/estoque/unidade-uso";
import { materiaisNoDocumento } from "@/lib/orcamentos/documento-opcoes";

const TUBO = { unidade: "kg", unidadeUso: "m", fatorUso: "0.123" };

describe("unidade de uso", () => {
  it("5 m × 0,123 = 0,615 kg; 0,615 kg ÷ 0,123 = 5 m; o texto mostra os dois", () => {
    expect(usoDoProduto(TUBO)).toEqual({ unidadeUso: "m", fator: 0.123, unidade: "kg" });
    expect(paraEstoque(5, 0.123)).toBe(0.615);
    expect(paraUso(0.615, 0.123)).toBe(5);
    expect(paraEstoque(3, 0.123)).toBe(0.369);
    expect(textoQuantidade(0.615, TUBO)).toBe("5 m · 0,615 kg");
    expect(textoQuantidade(2, { unidade: "un" })).toBe("2 un");
  });

  it("sem unidade de uso (ou fator inválido) = como sempre", () => {
    expect(usoDoProduto({ unidade: "kg" })).toBeNull();
    expect(usoDoProduto({ unidade: "kg", unidadeUso: "m", fatorUso: null })).toBeNull();
    expect(usoDoProduto({ unidade: "kg", unidadeUso: "m", fatorUso: 0 })).toBeNull();
    expect(usoDoProduto({ unidade: "kg", unidadeUso: " ", fatorUso: 1 })).toBeNull();
  });

  it("cadastro: os dois juntos ou nenhum; fator > 0 com até 6 casas; unidade diferente da de estoque", () => {
    expect(erroUnidadeUso({ unidade: "kg" })).toBeNull();
    expect(erroUnidadeUso({ unidade: "kg", unidadeUso: null, fatorUso: null })).toBeNull();
    expect(erroUnidadeUso(TUBO)).toBeNull();
    expect(erroUnidadeUso({ unidade: "kg", unidadeUso: "m" })).toMatch(/Informe o fator/);
    expect(erroUnidadeUso({ unidade: "kg", fatorUso: 0.1 })).toMatch(/Escolha a unidade de uso/);
    expect(erroUnidadeUso({ unidade: "kg", unidadeUso: "m", fatorUso: 0 })).toMatch(/maior que zero/);
    expect(erroUnidadeUso({ unidade: "kg", unidadeUso: "m", fatorUso: 0.1234567 })).toMatch(/6 casas/);
    expect(erroUnidadeUso({ unidade: "m", unidadeUso: "m", fatorUso: 1 })).toMatch(/diferente/);
  });

  it("o documento do cliente mostra o material na unidade de uso (5 m), sem valor", () => {
    const opcoes = { mostrarMateriais: true } as any;
    expect(materiaisNoDocumento([
      { descricao: "Tubo de cobre 1/4", unidade: "kg", quantidade: "0.615", comportamento: "INCLUSO_NO_SERVICO", ordem: 0, produto: { unidadeUso: "m", fatorUso: "0.123" } },
      { descricao: "Fita", unidade: "un", quantidade: 2, comportamento: "INCLUSO_NO_SERVICO", ordem: 1, produto: null },
    ], opcoes)).toEqual([{ descricao: "Tubo de cobre 1/4", quantidade: 5, unidade: "m" }, { descricao: "Fita", quantidade: 2, unidade: "un" }]);
  });
});
