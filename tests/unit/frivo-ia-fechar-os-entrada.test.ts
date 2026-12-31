/** Frivo IA, "Fechar a OS falando": o que entra. A quantidade na unidade do cadastro, o que o modelo pode mandar e o que conta como pedido */
import { describe, expect, it } from "vitest";
import { FERRAMENTAS } from "@/lib/ia/ferramentas";
import { acaoSemPedido } from "@/lib/ia/falhas";
import { entradaFechar } from "@/lib/ia/fechar-os-entrada";
import { naUnidadeDoCadastro, siglaDita } from "@/lib/ia/fechar-os-unidade";

describe("a quantidade dita, na unidade do cadastro", () => {
  it.each([
    [2, "metros", "m", 2], [2, "m", "M", 2], [250, "cm", "m", 2.5], [800, "gramas", "kg", 0.8], [1.5, "quilos", "KG", 1.5], [0.5, "kg", "g", 500], [300, "ml", "l", 0.3], [2, "litros", "L", 2],
    [3, "peças", "un", 3], [3, "unidades", "pc", 3], [4, "barras", "br", 4], [2, "rolos", "rl", 2], [1, "lata", "lt", 1], [5, undefined, "kg", 5],
  ])("%s %s num produto em %s: %s", (q, dita, cadastro, certo) => expect(naUnidadeDoCadastro(q, dita, cadastro)).toBe(certo));
  it.each([[2, "metros", "br"], [1, "rolo", "m"], [1, "garrafa", "kg"], [2, "kg", "un"], [1, "litro", "kg"]])(
    "%s %s num produto em %s: em branco, a pessoa preenche", (q, dita, cadastro) => expect(naUnidadeDoCadastro(q, dita, cadastro)).toBeNull());
  it("a sigla sai do que foi dito, com ou sem acento, ponto e plural", () => {
    expect(["Metros", "mts.", "QUILOS", "peças", "cx", "galões"].map(siglaDita).slice(0, 5)).toEqual(["m", "m", "kg", "pc", "cx"]);
  });
});

describe("o que o modelo pode mandar", () => {
  it("só nomes, números e datas: id, empresa e valor são recusados", () => {
    expect(entradaFechar.safeParse({ cliente: "Sabor da Terra", materiais: [{ nome: "tubo", quantidade: 2, unidade: "m" }], passos: ["relatorio", "boleto"], vencimento: "2027-01-10" }).success).toBe(true);
    for (const x of [{ empresaId: "e2" }, { ordemServicoId: "o1" }, { valor: 10 }, { passos: ["pagar"] }, { vencimento: "10/01" }, { materiais: [{ nome: "tubo", quantidade: -1 }] }, { materiais: [{ nome: "tubo", preco: 1 }] }]) {
      expect(entradaFechar.safeParse({ cliente: "Sabor da Terra", ...x }).success, JSON.stringify(x)).toBe(false);
    }
  });
  it("a ferramenta diz que só prepara", () => expect(FERRAMENTAS.find((f) => f.nome === "preparar_fechamento_os")!.descricao).toContain("Só PREPARA"));
});

describe("fechar a OS só com o pedido nas palavras da pessoa", () => {
  it.each([
    "fecha a OS do cliente Sabor da Terra, usei 2 m de tubo, manda o relatório e o boleto para o dia 10", "conclui a 107", "pode encerrar a OS da escola", "terminei no Santa Clara, usei 1 capacitor", "finaliza a OS-12 e fatura",
    "dá baixa na OS da padaria", "feixa a os do santa clara", "dá por concluída a OS 107", "acabei a manutenção do hospital",
  ])("%s", (fala) => expect(acaoSemPedido("preparar_fechamento_os", {}, [fala])).toBeNull());
  it.each(["Resumo da OS-108", "a OS-107 já foi concluída?", "quais OS estão abertas?", "ok", "quanto falta receber do hospital?", "o que falta na OS-103?"])(
    "não é pedido: %s", (fala) => expect(acaoSemPedido("preparar_fechamento_os", {}, [fala])).toMatch(/não pediu/));
});
