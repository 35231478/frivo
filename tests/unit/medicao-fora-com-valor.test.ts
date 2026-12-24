/**
 * Relatório da OS grande (24/12): a medição fora da faixa sai no resumo com o valor lido e o esperado, depois do que o
 * técnico escreveu; antes, "Pressão de sucção fora do esperado" abria a lista e o "Compressor não parte" ficava no fim.
 */
import { describe, expect, it } from "vitest";
import { encontradoNoEquipamento } from "@/lib/relatorio-os/resumo-equipamentos";
import { conclusaoAutomatica } from "@/lib/relatorio-os/conclusao-automatica";
import { textoFaixa } from "@/lib/checklist/faixas";

const item = (texto: string, extra: object) => ({ texto, status: null, observacao: null, medicao: null, ...extra });
const fora = (valor: number, unidade: string, min: number | null, max: number | null) => ({ valor, unidade, faixa: { min, max }, fora: true });
const b = {
  checklistTipo: [{ itens: [
    item("Pressão de sucção", { medicao: fora(62, "psi", 110, 135) }),
    item("Corrente do compressor", { medicao: { valor: 5, unidade: "A", faixa: { min: 3, max: 6 }, fora: false } }),
    item("Teste de funcionamento", { status: "ATENCAO", observacao: "Não liga: compressor em curto" }),
    item("Temperatura de insuflamento", { medicao: fora(24.5, "°C", null, 14), observacao: "Ar quente na saída" }),
  ] }],
  observacoes: ["Compressor não parte."],
} as unknown as Parameters<typeof encontradoNoEquipamento>[0];

describe("medição fora do esperado no resumo", () => {
  it("primeiro o que o técnico escreveu; a medição por último, com o valor e a faixa; a que está na faixa não entra", () => {
    expect(encontradoNoEquipamento(b, "PARADO")).toEqual([
      "Não liga: compressor em curto", "Ar quente na saída", "Compressor não parte.", "Pressão de sucção: 62 psi (esperado 110–135 psi)",
    ]);
  });

  it("no texto curto da mensagem ao cliente, sem os números e na ordem de antes", () => {
    expect(encontradoNoEquipamento(b, "PARADO", false)).toEqual(["Pressão de sucção fora do esperado", "Não liga: compressor em curto", "Ar quente na saída", "Compressor não parte."]);
  });

  it("a conclusão automática diz o defeito, não a primeira medição", () => {
    const linha = { id: "a", sala: "Secretaria", setor: null, equipamento: "Split", qr: null, situacao: "PARADO" as const, encontrado: encontradoNoEquipamento(b, "PARADO"), precisa: null, defeito: true };
    expect(conclusaoAutomatica([linha], {}, ["equipamento atendido", "equipamentos atendidos"])!.texto).toContain("1 parado: Secretaria, não liga: compressor em curto.");
  });

  it("faixa com número negativo usa 'a' no lugar do traço", () => {
    expect(textoFaixa({ min: -2, max: 4 }, "°C")).toBe("-2 a 4 °C");
    expect(textoFaixa({ min: 110, max: 135 }, "psi")).toBe("110–135 psi");
  });
});
