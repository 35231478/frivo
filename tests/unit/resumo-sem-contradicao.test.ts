/**
 * O documento não se contradiz (24/12, decisão do Edione): com medição fora do esperado, ou com o equipamento parado ou em
 * atenção, nenhum texto do relatório diz "Funcionando normalmente após o serviço": nem o resumo, nem o da IA, nem a conclusão.
 */
import { describe, expect, it } from "vitest";
import { dadosResumoClienteIA, semContradicao, semLinhaVencida, textoResumoCliente } from "@/lib/relatorio-os/resumo-cliente";
import { resumoDosEquipamentos, type EquipamentoDoResumo } from "@/lib/relatorio-os/resumo-equipamentos";
import { conclusaoAutomatica } from "@/lib/relatorio-os/conclusao-automatica";

const medida = (valor: number, fora: boolean) => [{ itens: [{ texto: "Temperatura interna da câmara", status: null, observacao: null, medicao: { valor, unidade: "°C", faixa: { min: -22, max: -18 }, fora } }] }];
const eq = (sala: string, x: Partial<EquipamentoDoResumo> = {}): EquipamentoDoResumo => ({
  id: sala, local: { principal: sala, complemento: null, unidade: null }, titulo: `Câmara ${sala}`, descricao: "Câmara fria", fabricante: "", tag: null, numeroSerie: null, qr: null,
  situacao: "FUNCIONANDO", necessidade: null, observacoes: [], checklistTipo: medida(-20, false), ...x,
}) as EquipamentoDoResumo;
const quente = (sala: string, x: Partial<EquipamentoDoResumo> = {}) => eq(sala, { checklistTipo: medida(-5, true), ...x });
const servico = "Manutenção preventiva";
const conclusao = (...es: EquipamentoDoResumo[]) => { const r = resumoDosEquipamentos(es); return conclusaoAutomatica(r.linhas, r.nomes, ["equipamento atendido", "equipamentos atendidos"])!.texto; };

describe("medição fora do esperado ou equipamento que não ficou funcionando", () => {
  it("marcado Normal com a medição fora: a frase sai do resumo e da conclusão", () => {
    expect(textoResumoCliente({ servico, atendidos: [quente("Estoque")] })).toBe("Manutenção preventiva de 1 equipamento no local Estoque.");
    expect(conclusao(quente("Estoque"))).toBe("1 equipamento atendido.");
  });

  it("dentro do esperado: a frase continua", () => {
    expect(textoResumoCliente({ servico, atendidos: [eq("Estoque")] })).toContain("Funcionando normalmente após o serviço.");
    expect(conclusao(eq("Estoque"))).toBe("1 equipamento atendido e funcionando.");
  });

  it("vários: só conta os que ficaram funcionando, nunca 'Todos'", () => {
    const texto = textoResumoCliente({ servico, atendidos: [eq("A"), eq("B"), quente("C")] });
    expect(texto).toContain("2 equipamentos funcionando normalmente após o serviço.");
    expect(texto).not.toContain("Todos");
    expect(conclusao(eq("A"), eq("B"), quente("C"))).toBe("3 equipamentos atendidos.");
  });

  it("parado ou em atenção: sem a frase", () => {
    for (const situacao of ["PARADO", "COM_RESTRICAO"] as const) {
      expect(textoResumoCliente({ servico, atendidos: [eq("A", { situacao })] })).not.toMatch(/funcionando/i);
      expect(conclusao(eq("A", { situacao }))).not.toMatch(/funcionando/i);
    }
  });
});

describe("o texto da IA", () => {
  const dados = (...atendidos: EquipamentoDoResumo[]) => dadosResumoClienteIA({ servico, atendidos });
  it("os dados avisam, e a frase desmentida sai da resposta; o resto fica", () => {
    const d = dados(quente("Estoque"));
    expect(d).toContain("situação Normal, com medição fora da faixa");
    expect(semContradicao("Manutenção preventiva de 1 equipamento no Estoque.\nFuncionando normalmente após o serviço.\nTemperatura interna -5 °C (faixa de -22 a -18 °C).", d))
      .toBe("Manutenção preventiva de 1 equipamento no Estoque.\nTemperatura interna -5 °C (faixa de -22 a -18 °C).");
    for (const f of ["Todos funcionando sem ruído.", "O equipamento ficou em pleno funcionamento.", "A câmara está funcionando.", "Equipamento operando corretamente."]) expect(semContradicao(f, d), f).toBe("");
  });

  it("nem todos: sai o 'todos', fica a contagem; a negativa e a ressalva ficam", () => {
    const d = dados(eq("A"), eq("B"), quente("C"));
    expect(semContradicao("Todos os equipamentos ficaram funcionando.\n2 equipamentos funcionando normalmente.", d)).toBe("2 equipamentos funcionando normalmente.");
    expect(semContradicao("Nem todos ficaram funcionando.", d)).toBe("Nem todos ficaram funcionando.");
    const a = dados(eq("A", { situacao: "COM_RESTRICAO" }));
    for (const f of ["O equipamento não está funcionando.", "O equipamento ficou funcionando com restrição."]) expect(semContradicao(f, a)).toBe(f);
  });

  it("tudo funcionando: a resposta não muda", () => {
    const t = "Todos funcionando normalmente após o serviço.";
    expect(semContradicao(t, dados(eq("A"), eq("B")))).toBe(t);
  });
});

describe("o texto que o técnico já tinha", () => {
  it("sai só a linha do app que não vale mais; o que ele escreveu fica", () => {
    const antes = "Troca do ventilador.\nFuncionando normalmente após o serviço.";
    expect(semLinhaVencida(antes, "Corretiva de 1 equipamento.")).toBe("Troca do ventilador.");
    expect(semLinhaVencida(antes, "Corretiva de 1 equipamento.\nFuncionando normalmente após o serviço.")).toBe(antes);
    expect(semLinhaVencida("Funcionando normalmente após o serviço.", "Corretiva de 1 equipamento.")).toBeNull();
    expect(semLinhaVencida(null, "")).toBeNull();
  });
});
