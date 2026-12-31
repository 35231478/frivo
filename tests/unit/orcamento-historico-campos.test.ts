/**
 * O histórico do orçamento por campo (Field, linha 87): o que mudou, com o antes e o depois. Regras puras.
 */
import { describe, expect, it } from "vitest";
import { detalheDasMudancas, motivoDoEvento, mudancasDoEvento, mudancasDoOrcamento, trechoQueMudou, type ItemDoRetrato, type RetratoDoOrcamento } from "@/lib/orcamentos/historico-campos";

const item = (grupo: ItemDoRetrato["grupo"], descricao: string, valor: string, extra: Partial<ItemDoRetrato> = {}): ItemDoRetrato => ({ grupo, descricao, valor, ...extra });
const R = (campos: RetratoDoOrcamento["campos"], itens: ItemDoRetrato[] = []): RetratoDoOrcamento => ({ campos, itens });

describe("o que mudou no orçamento", () => {
  it("campo mudado, preenchido, apagado e que só existe num dos lados; o igual (mesmo com espaço a mais) fica fora", () => {
    expect(mudancasDoOrcamento(
      R([["Nome", "Split"], ["Validade", "10/11/2026"], ["Descrição", null], ["Contato", "Ana"], ["Local", "Bloco  A "]]),
      R([["Nome", "Split"], ["Validade", "30/11/2026"], ["Descrição", "Térreo"], ["Contato", ""], ["Local", "Bloco A"], ["Vigência", "12 meses"]]),
    )).toEqual([
      { campo: "Validade", antes: "10/11/2026", depois: "30/11/2026" }, { campo: "Descrição", antes: "", depois: "Térreo" },
      { campo: "Contato", antes: "Ana", depois: "" }, { campo: "Vigência", antes: "", depois: "12 meses" },
    ]);
  });

  it("itens: preço do mesmo item, item trocado no lugar, incluído e retirado; mudar só a ordem não é mudança", () => {
    const a = [item("Serviço", "Limpeza", "2 × R$ 100,00"), item("Serviço", "Carga de gás", "1 × R$ 80,00"), item("Produto", "Filtro", "1 × R$ 50,00")];
    expect(mudancasDoOrcamento(R([], a), R([], [a[1], a[0], a[2]]))).toEqual([]);
    expect(mudancasDoOrcamento(R([], a), R([], [
      item("Serviço", "Limpeza", "3 × R$ 100,00", { observacao: "À noite" }), item("Serviço", "Carga de gás R410A", "1 × R$ 90,00"), item("Despesa", "Frete", "1 × R$ 40,00"),
    ]))).toEqual([
      { campo: "Produto", antes: "Filtro · 1 × R$ 50,00", depois: "" },
      { campo: "Serviço: Limpeza", antes: "2 × R$ 100,00", depois: "3 × R$ 100,00" }, { campo: "Observação: Limpeza", antes: "", depois: "À noite" },
      { campo: "Serviço", antes: "Carga de gás · 1 × R$ 80,00", depois: "Carga de gás R410A · 1 × R$ 90,00" },
      { campo: "Despesa", antes: "", depois: "Frete · 1 × R$ 40,00" },
    ]);
  });

  it("descrição repetida: a linha idêntica casa com a idêntica, e só a outra aparece", () => {
    const a = [item("Serviço", "Limpeza", "1 × R$ 100,00"), item("Serviço", "Limpeza", "1 × R$ 200,00")];
    expect(mudancasDoOrcamento(R([], a), R([], [a[1], item("Serviço", "Limpeza", "1 × R$ 150,00")]))).toEqual([{ campo: "Serviço: Limpeza", antes: "1 × R$ 100,00", depois: "1 × R$ 150,00" }]);
  });

  it("o mesmo item em vários ambientes: tirar um não troca o ambiente dos outros, e o histórico diz qual saiu e qual mudou", () => {
    const grelha = (onde: string, valor = "2 × R$ 213,77") => item("Produto", "Grelha de insuflamento", valor, { observacao: onde });
    const a = [grelha("Subsolo · Garagem"), grelha("Subsolo · Depósito"), grelha("Térreo · Recepção"), grelha("Térreo · Loja 1")];
    // Saiu a primeira; a última mudou de quantidade. As do meio, com o mesmo valor da que saiu, não aparecem
    expect(mudancasDoOrcamento(R([], a), R([], [a[1], a[2], grelha("Térreo · Loja 1", "5 × R$ 213,77")]))).toEqual([
      { campo: "Produto: Grelha de insuflamento (Térreo · Loja 1)", antes: "2 × R$ 213,77", depois: "5 × R$ 213,77" },
      { campo: "Produto", antes: "Grelha de insuflamento (Subsolo · Garagem) · 2 × R$ 213,77", depois: "" },
    ]);
    // Só a ordem mudou: nada a registrar
    expect(mudancasDoOrcamento(R([], a), R([], [...a].reverse()))).toEqual([]);
  });

  it("o mesmo item em vários pavimentos: mudar o preço de um não troca os outros de andar, e o nome diz qual mudou", () => {
    const cassete = (pavimento: string, valor = "1 × R$ 6.980,00") => item("Produto", "Cassete 24.000 BTU/h", valor, { pavimento, observacao: "Painel branco" });
    const a = [cassete("Térreo · Recepção"), cassete("1º pavimento · Sala 101"), cassete("2º pavimento · Sala 201")];
    const nova = cassete("Térreo · Recepção", "1 × R$ 5.190,00");
    const so = [{ campo: "Produto: Cassete 24.000 BTU/h (Térreo · Recepção)", antes: "1 × R$ 6.980,00", depois: "1 × R$ 5.190,00" }];
    expect(mudancasDoOrcamento(R([], a), R([], [nova, a[1], a[2]]))).toEqual(so);
    // O preço novo é o que o vizinho já tinha: continua sendo só um
    const b = [a[0], cassete("1º pavimento · Sala 101", "1 × R$ 5.190,00"), a[2]];
    expect(mudancasDoOrcamento(R([], b), R([], [nova, b[1], b[2]]))).toEqual(so);
    // A linha que troca mesmo de pavimento continua no histórico
    expect(mudancasDoOrcamento(R([], a), R([], [a[0], a[1], cassete("Cobertura")]))).toEqual([
      { campo: "Pavimento: Cassete 24.000 BTU/h (2º pavimento · Sala 201)", antes: "2º pavimento · Sala 201", depois: "Cobertura" },
    ]);
  });

  it("texto longo: aparece o pedaço que mudou, não o começo igual", () => {
    const comum = "Instalação dos equipamentos do prédio administrativo. ".repeat(8);
    const [antes, depois] = trechoQueMudou(`${comum}Prazo de 5 dias.`, `${comum}Prazo de 9 dias.`);
    expect(antes).toMatch(/^….*5 dias\.$/);
    expect(depois).toMatch(/^….*9 dias\.$/);
    expect(antes.length).toBeLessThanOrEqual(161);
  });

  it("vai e volta do banco: o detalhe gravado vira as mesmas linhas; nada mudou = nada gravado", () => {
    const m = [{ campo: "Validade", antes: "10/11/2026", depois: "" }, { campo: "Serviço: Limpeza", antes: "", depois: "1 × R$ 100,00" }];
    expect(mudancasDoEvento("CAMPOS", detalheDasMudancas(m))).toEqual(m);
    expect(detalheDasMudancas([])).toBeNull();
    const muitas = Array.from({ length: 65 }, (_, i) => ({ campo: `C${i}`, antes: "a", depois: "b" }));
    const lidas = mudancasDoEvento("CAMPOS", detalheDasMudancas(muitas));
    expect(lidas).toHaveLength(61);
    expect(lidas[60].campo).toBe("Mais 5 alterações");
  });

  it("eventos antigos com o antes e o depois na frase viram linhas; os que não são de campo ficam como estavam", () => {
    expect(mudancasDoEvento("VALOR", "Total: R$ 100,00 → R$ 90,00")).toEqual([{ campo: "Total", antes: "R$ 100,00", depois: "R$ 90,00" }]);
    expect(mudancasDoEvento("VENDEDOR", "Ana → Bruno. Motivo: férias")).toEqual([{ campo: "Vendedor", antes: "Ana", depois: "Bruno" }]);
    expect(motivoDoEvento("VENDEDOR", "Ana → Bruno. Motivo: férias")).toBe("férias");
    for (const [tipo, d] of [["STATUS", "Cancelado"], ["ENVIADO_EMAIL", "a → b"], ["VALOR", null]] as const) expect(mudancasDoEvento(tipo, d)).toEqual([]);
  });
});
