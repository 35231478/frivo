/**
 * Cobertura do operacional, VO-21 e VO-22 (Compras › Pedido avulso):
 *  - VO-21: a sugestão dizia "compra nova" e "Sem compra registrada nos últimos 6 meses" de um produto com 1 compra no
 *    período (o preço sugerido pede 2), e o pedido mostrava "Última compra: R$ 980,00" logo depois. A regra do preço
 *    não muda; o texto passa a dizer o que houve.
 *  - VO-22: no editor do pedido, o nome longo do produto invadia a coluna Descrição (item do grid sem min-w-0).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MINIMO_COMPRAS, semPrecoSugerido } from "@/lib/compras/sugestao-compra";

describe("VO-21: sem preço sugerido, o texto diz o porquê", () => {
  it("nenhuma compra no período: compra nova", () => {
    expect(semPrecoSugerido({ vezes: 0 })).toEqual({ rotulo: "compra nova", dica: "Sem compra registrada nos últimos 6 meses" });
  });
  it("menos compras que o mínimo: sem preço sugerido, com quantas houve", () => {
    expect(MINIMO_COMPRAS).toBe(2);
    expect(semPrecoSugerido({ vezes: 1 })).toEqual({ rotulo: "sem preço sugerido", dica: "1 compra nos últimos 6 meses: o preço sugerido pede 2 ou mais" });
    expect(semPrecoSugerido({ vezes: 2 }, 3).dica).toBe("2 compras nos últimos 6 meses: o preço sugerido pede 3 ou mais");
  });
  it("a faixa de sugestões usa o texto novo no rótulo e na dica", () => {
    const fonte = readFileSync("components/compras/sugestoes-compra.tsx", "utf8");
    expect(fonte).toContain("semPrecoSugerido(s).rotulo");
    expect(fonte).toContain("semPrecoSugerido(s).dica");
    expect(fonte).not.toContain("· compra nova</span>");
  });
});

describe("VO-22: o produto não invade a descrição no editor do pedido", () => {
  it("as colunas Produto e Descrição podem encolher (min-w-0)", () => {
    const fonte = readFileSync("components/compras/editor-pedido.tsx", "utf8");
    // A largura da Descrição muda no pedido de serviço e para quem não vê os valores; o min-w-0 vale em todos os casos
    expect(fonte).toContain('className={servico ? "hidden" : "col-span-12 md:col-span-4 min-w-0"}');
    expect(fonte).toContain('className={cn("col-span-12 min-w-0", servico ?');
  });
  it("o seletor de cadastro encolhe ao lado do lápis de editar (o nome corta com reticências)", () => {
    const fonte = readFileSync("components/cadastros/seletor-cadastro.tsx", "utf8");
    expect(fonte).toContain('className={cn("flex-1 min-w-0", className)}');
  });
});
