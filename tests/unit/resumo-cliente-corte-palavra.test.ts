/**
 * Varredura do app (22/12): o resumo da conclusão, que vai ao cliente, cortava o que o técnico encontrou no meio da
 * palavra ("…recomendada a troca do filtro na próxim…)"). O corte é no fim de uma palavra.
 */
import { describe, expect, it } from "vitest";
import { textoResumoCliente } from "@/lib/relatorio-os/resumo-cliente";
import type { EquipamentoDoResumo } from "@/lib/relatorio-os/resumo-equipamentos";

const LONGO = "Filtro de ar com acúmulo de poeira e fungos, rasgado no canto inferior direito; recomendada a troca do filtro na próxima visita preventiva do contrato";
const eq = (): EquipamentoDoResumo => ({
  id: "e1", local: { principal: "Sala B01", complemento: "Bloco B", unidade: null }, titulo: "Split Sala B01", descricao: "Split Hi-Wall (parede) 12.000 BTU/h",
  fabricante: "Midea", tag: null, numeroSerie: null, qr: null, situacao: "COM_RESTRICAO", necessidade: LONGO, observacoes: [],
  checklistTipo: [{ itens: [{ texto: "Limpeza dos filtros", status: "OK", observacao: null, medicao: null }] }],
} as unknown as EquipamentoDoResumo);

describe("o resumo ao cliente corta o texto longo no fim de uma palavra", () => {
  it("a última palavra antes do '…' é uma palavra inteira do que o técnico escreveu", () => {
    const texto = textoResumoCliente({ servico: "Manutenção corretiva", atendidos: [eq()] });
    const trecho = texto.match(/(\S+)…/);
    expect(trecho, texto).not.toBeNull();
    const ultima = trecho![1].replace(/[;,.]$/, "");
    const palavras = LONGO.toLowerCase().split(/\s+/).map((p) => p.replace(/[;,.]$/, ""));
    expect(palavras).toContain(ultima.toLowerCase());
  });
});
