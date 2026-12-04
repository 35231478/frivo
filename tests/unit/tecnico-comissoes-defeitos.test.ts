/**
 * Teste do Edione em produção (04/12) — comissão do técnico, as regras puras:
 *  - o card do Meu dia mostra o A RECEBER (prevista + liberada ainda não paga): concluir a OS libera a comissão e o
 *    card não volta a R$ 0,00;
 *  - "Minhas comissões" vazio fala do que a pessoa faz (técnico: equipamento concluído com relatório completo);
 *  - a linha do extrato: serviço — equipamento, uma vez, sem "Não informada";
 *  - a OS sem serviço lançado avisa o escritório, quando a empresa paga comissão de técnico.
 */
import { describe, expect, it } from "vitest";
import { aReceber } from "@/lib/tecnico/comissao";
import { equipamentoNoExtrato, textoSemComissao } from "@/lib/comissoes/frase";
import { centralDaOs, type OsCentralEntrada } from "@/lib/os/central";

describe("card Comissões do Meu dia: o que tem a receber", () => {
  it("soma a prevista e a liberada; a paga não entra", () => {
    expect(aReceber({ prevista: 30, liberada: 105 })).toBe(135);
    // o gatilho padrão (conclusão da OS) passou tudo para liberada: o card continua com o valor, não zera
    expect(aReceber({ prevista: 0, liberada: 42.5 })).toBe(42.5);
    expect(aReceber({ prevista: 0.1, liberada: 0.2 })).toBe(0.3);
  });
});

describe("Minhas comissões vazio: o texto de quem executa", () => {
  it("técnico (regra de Executor) fala de equipamento feito com relatório completo; vendedor, de orçamento; os dois, um texto que serve a ambos", () => {
    expect(textoSemComissao({ vendedor: false, executor: true })).toBe("Nenhuma comissão ainda. Ela nasce quando você conclui um equipamento com o relatório completo.");
    expect(textoSemComissao({ vendedor: true, executor: false })).toBe("Nenhuma comissão ainda. Ela nasce quando um orçamento seu é aprovado.");
    const neutro = "Nenhuma comissão ainda. Ela nasce do seu trabalho: orçamento seu aprovado ou equipamento concluído com o relatório completo.";
    expect(textoSemComissao({ vendedor: true, executor: true })).toBe(neutro);
    expect(textoSemComissao(null)).toBe(neutro);
  });
});

describe("linha do extrato do técnico: o equipamento uma vez", () => {
  it("o caso de produção: marca 'Não informada' e o nome copiado no modelo", () => {
    const nome = "( LBDF ) -(Apoio) - Sala CPA - Split HW 18.000 Btu";
    const e = { nome, marca: "Não informada", modelo: "( LBDF ) - (Apoio) - Sala CPA - Split HW 18.000 Btu", tipo: "AR_CONDICIONADO_SPLIT", capacidade: null };
    expect(equipamentoNoExtrato(e)).toBe(nome);
    expect(`Limpeza — ${equipamentoNoExtrato(e)}`).not.toMatch(/Não informada/);
  });
  it("sem nome: o tipo e a marca de verdade (a de enchimento não entra)", () => {
    expect(equipamentoNoExtrato({ nome: "", marca: "Não informada", modelo: null, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamento: { nome: "Split" }, capacidade: "18000" })).toBe("Split — 18.000 BTU/h");
    expect(equipamentoNoExtrato({ nome: "", marca: "LG", modelo: "S4", tipoEquipamento: { nome: "Split" }, capacidade: null })).toBe("Split LG");
  });
});

describe("OS sem serviço lançado: o escritório fica sabendo que ela não gera comissão do técnico", () => {
  const os = (extra: Partial<OsCentralEntrada> = {}): OsCentralEntrada => ({
    status: "AGENDADA", statusManual: false, previsaoConclusao: null, medicoes: [], orcamentos: [], itensOrcamento: [],
    atividades: [{ id: "a1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: "2026-12-04T12:00:00Z", prazo: null, tecnico: { nome: "João" }, equipamentos: [] }],
    ...extra,
  });
  const lembrete = (o: OsCentralEntrada) => centralDaOs(o, new Date("2026-12-04T12:00:00Z")).falta.find((f) => f.chave === "sem-servico-comissao");

  it("com regra de Executor ativa e sem nenhuma linha de serviço: um lembrete discreto (ação, não alerta) que leva ao Comercial", () => {
    expect(lembrete(os({ comissaoExecutor: true }))).toEqual({
      chave: "sem-servico-comissao", texto: "Sem serviço lançado, esta OS não gera comissão para o técnico", aba: "comercial", nivel: "acao",
    });
    // só peça lançada também não gera
    expect(lembrete(os({ comissaoExecutor: true, itensOrcamento: [{ valorTotal: 80, tipo: "PRODUTO" }] }))).toBeDefined();
  });
  it("some com uma linha de serviço, sem comissão de técnico na empresa, na OS cancelada e na faturada", () => {
    expect(lembrete(os({ comissaoExecutor: true, itensOrcamento: [{ valorTotal: 200, tipo: "SERVICO" }] }))).toBeUndefined();
    expect(lembrete(os({ comissaoExecutor: false }))).toBeUndefined();
    expect(lembrete(os())).toBeUndefined();
    expect(lembrete(os({ comissaoExecutor: true, status: "CANCELADA" }))).toBeUndefined();
    const faturada = os({
      comissaoExecutor: true, status: "CONCLUIDA", medicoes: [{ status: "GERADA", valorTotal: 0 }],
      atividades: [{ id: "a1", titulo: "Preventiva", status: "CONCLUIDA", dataAgendada: "2026-12-04T12:00:00Z", prazo: null, tecnico: { nome: "João" }, equipamentos: [] }],
    });
    expect(centralDaOs(faturada).status.exibido).toBe("FATURADA");
    expect(lembrete(faturada)).toBeUndefined();
    // concluída e ainda não faturada: o lembrete continua (dá tempo de lançar o serviço)
    expect(lembrete({ ...faturada, medicoes: [] })).toBeDefined();
  });
});
