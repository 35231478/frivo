/**
 * Projetos / obras (O-6, PR A): as regras puras do aditivo — o valor de cada linha (contas à mão), a supressão contra o
 * medido, o valor vigente, as situações e o que a tela manda (erro no campo). Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  aditivoSchema, erroDaAlteracao, mensagemAditivo, podeAprovarAditivo, podeCancelarAditivo, podeEditarAditivo, podeReabrirAditivo, podeRecusarAditivo, resumoAditivo,
  textoTipos, tiposDe, valorDoAditivo, valorLinhaAditivo, valorVigente,
} from "@/lib/projetos/aditivo";
import { camposDoZod } from "@/lib/forms/erros";

describe("o valor das linhas (contas à mão)", () => {
  it("item novo: r2(quantidade × preço)", () => {
    expect(valorLinhaAditivo({ tipo: "NOVO", quantidade: 4, valorUnitario: 1234.56 })).toBe(4938.24);
    expect(valorLinhaAditivo({ tipo: "NOVO", quantidade: 3, valorUnitario: 33.3333 })).toBe(100); // 99,9999 → 100,00
  });
  it("alteração: r2(preço × (anterior + diferença)) − r2(preço × anterior) — o item fecha exato no novo contratado", () => {
    expect(valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: 30, valorUnitario: 250, quantidadeAnterior: 120 })).toBe(7500);
    // 33,3333 × 2 = 66,6666 → 66,67; 33,3333 × 3 = 99,9999 → 100,00; 66,67 − 100,00 = −33,33
    expect(valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: -1, valorUnitario: 33.3333, quantidadeAnterior: 3 })).toBe(-33.33);
    expect(valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: -2, valorUnitario: 6990, quantidadeAnterior: 10 })).toBe(-13980);
    // Pelo acumulado, não pela diferença: 0,125 × 1 = 0,13 e 0,125 × 2 = 0,25 → +0,12 (0,125 × 1 daria 0,13)
    expect(valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: 1, valorUnitario: 0.125, quantidadeAnterior: 1 })).toBe(0.12);
    // 0,1 + 0,2 sem resíduo binário: 1 × (0,1 + 0,2) = 0,30
    expect(valorLinhaAditivo({ tipo: "ALTERACAO", quantidade: 0.2, valorUnitario: 1, quantidadeAnterior: 0.1 })).toBe(0.2);
  });
  it("o aditivo é a soma; o vigente é o valor fechado + os aprovados", () => {
    expect(valorDoAditivo([{ valor: 4938.24 }, { valor: 3333.33 }, { valor: 7500 }, { valor: -33.33 }, { valor: -13980 }])).toBe(1758.24);
    expect(valorVigente(100000, 1758.24)).toBe(101758.24);
    expect(valorVigente(null, 1758.24)).toBeNull();
  });
});

describe("a supressão nunca abaixo do medido", () => {
  it("o limite é o já medido; zero não vale; abaixo de zero não vale", () => {
    expect(erroDaAlteracao({ quantidadeAnterior: 10, quantidade: -5, medido: 5, unidade: "un" })).toBeNull();
    expect(erroDaAlteracao({ quantidadeAnterior: 10, quantidade: -6, medido: 5, unidade: "un" })).toBe("A supressão deixa o item abaixo do já medido (5 un).");
    expect(erroDaAlteracao({ quantidadeAnterior: 10, quantidade: -11, medido: 0 })).toBe("A supressão passa da quantidade do item.");
    expect(erroDaAlteracao({ quantidadeAnterior: 10, quantidade: 0, medido: 0 })).toBe("Informe o acréscimo ou a supressão.");
    expect(erroDaAlteracao({ quantidadeAnterior: 10, quantidade: 5, medido: 10 })).toBeNull();
  });
});

describe("situações", () => {
  it("o que cada uma permite", () => {
    expect(["RASCUNHO", "ENVIADO", "APROVADO", "RECUSADO", "CANCELADO"].map((s) => [podeEditarAditivo(s), podeAprovarAditivo(s), podeRecusarAditivo(s), podeReabrirAditivo(s), podeCancelarAditivo(s)])).toEqual([
      [true, true, false, false, true], [false, true, true, true, true], [false, false, false, false, true], [false, false, false, true, true], [false, false, false, false, false],
    ]);
  });
});

describe("o que a tela manda", () => {
  const base = { data: "2027-02-10", motivo: "Inclusão do depósito", tipos: ["ESCOPO"], linhas: [{ tipo: "NOVO", capitulo: "Dutos", descricao: "Damper", quantidade: "4", valorUnitario: "1.234,56" }] };
  it("lê os números brasileiros e o custo opcional", () => {
    const r = aditivoSchema.parse(base);
    expect(r.linhas[0]).toMatchObject({ quantidade: 4, valorUnitario: 1234.56, custoUnitario: null, itemId: null });
    expect(aditivoSchema.parse({ ...base, linhas: [{ tipo: "ALTERACAO", itemId: "i1", quantidade: "-2,5" }] }).linhas[0].quantidade).toBe(-2.5);
  });
  it("erro no campo: motivo, tipo, prazo, itens, descrição, quantidade, item repetido", () => {
    const erros = (d: unknown) => { const r = aditivoSchema.safeParse(d); return r.success ? {} : camposDoZod(r.error.issues); };
    expect(erros({ ...base, motivo: "" }).motivo).toBe("Informe o motivo.");
    expect(erros({ ...base, tipos: [] }).tipos).toBe("Marque o tipo do aditivo.");
    expect(erros({ ...base, tipos: ["PRAZO"], linhas: [] }).prazoNovo).toBe("Informe o novo prazo final.");
    expect(erros({ ...base, tipos: ["PRAZO"], prazoNovo: "2027-06-30" }).tipos).toBe("Marque Escopo ou Valor para lançar itens.");
    expect(erros({ ...base, linhas: [] }).linhas).toBe("Lance ao menos um item novo ou uma alteração de quantidade.");
    expect(erros({ ...base, linhas: [{ tipo: "NOVO", capitulo: "Dutos", descricao: "", quantidade: "0" }] })).toMatchObject({ "linhas.0.descricao": "Informe a descrição.", "linhas.0.quantidade": "Informe a quantidade." });
    expect(erros({ ...base, linhas: [{ tipo: "NOVO", capitulo: "", descricao: "x", quantidade: "abc" }] })).toMatchObject({ "linhas.0.capitulo": "Informe o capítulo.", "linhas.0.quantidade": "Informe a quantidade." });
    expect(erros({ ...base, linhas: [{ tipo: "ALTERACAO", itemId: "i1", quantidade: 1 }, { tipo: "ALTERACAO", itemId: "i1", quantidade: 2 }] })["linhas.1.itemId"]).toBe("O item já está neste aditivo. Escolha outro.");
    expect(erros({ ...base, linhas: [{ tipo: "NOVO", capitulo: "D", descricao: "x", quantidade: 1, valorUnitario: "-1" }] })["linhas.0.valorUnitario"]).toBe("Preço inválido. Confira o campo.");
  });
  it("os textos", () => {
    expect(tiposDe("PRAZO,ESCOPO,XX")).toEqual(["ESCOPO", "PRAZO"]);
    expect(textoTipos(["ESCOPO", "VALOR", "PRAZO"])).toBe("Escopo, Valor e Prazo");
    expect(resumoAditivo({ valor: -33.33, prazoNovo: "2027-06-30", linhas: 1 })).toBe("−R$ 33,33; prazo final 30/06/2027; 1 item");
    expect(mensagemAditivo({ obra: "OBR-1 Sede", numero: 2, valor: 1758.24, prazoNovo: "2027-06-30", url: "https://x/obra/aditivo/t", empresa: "Ventura" }))
      .toBe("Olá.\n\nSegue o aditivo 2 da obra OBR-1 Sede, no valor de R$ 1.758,24 e com novo prazo final em 30/06/2027, para conferência e aprovação:\nhttps://x/obra/aditivo/t\n\nAtenciosamente,\nVentura");
  });
});
