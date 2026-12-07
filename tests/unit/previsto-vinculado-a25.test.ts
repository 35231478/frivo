/**
 * A25 (segunda rodada, item 7): PREVISTO x VINCULADO. Regras puras: o aviso, o previsto que vem do orçamento, o que o
 * campo aceita, o cartão da OS e o relatório pela mesma conta.
 */
import { describe, expect, it } from "vitest";
import {
  avisoPrevistoVinculado, equipamentosVinculados, lerPrevistoDigitado, previstoDoOrcamento, previstoExecutado, PREVISTO_MAXIMO,
} from "@/lib/os/previsto-executado";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO, configRelatorioSchema, mesclarConfigRelatorio, mostraSecao } from "@/lib/relatorio-os/config";

const eq = (id: string, nome: string) => ({ id, nome, marca: null, modelo: null, patrimonio: null });
const vinc = (id: string, feito = false) => ({ feito, equipamentoId: id, equipamento: eq(id, `Split ${id}`) });

describe("aviso previsto x vinculado", () => {
  it("o texto do item: 'Previstos 16, vinculados 15'; singular quando é 1", () => {
    expect(avisoPrevistoVinculado(16, 15)).toBe("Previstos 16, vinculados 15");
    expect(avisoPrevistoVinculado(1, 0)).toBe("Previsto 1, vinculados 0");
    expect(avisoPrevistoVinculado(3, 1)).toBe("Previstos 3, vinculado 1");
    expect(avisoPrevistoVinculado(2, 5)).toBe("Previstos 2, vinculados 5"); // vinculado a mais também avisa
  });
  it("sem previsto (nulo ou ausente) ou igual aos vinculados: nenhum aviso", () => {
    expect(avisoPrevistoVinculado(null, 15)).toBeNull();
    expect(avisoPrevistoVinculado(undefined, 0)).toBeNull();
    expect(avisoPrevistoVinculado(15, 15)).toBeNull();
  });
});

describe("vinculados: uma conta só", () => {
  it("distintos, sem visita cancelada, com o equipamento principal", () => {
    const v = equipamentosVinculados({
      equipamentoId: "p", equipamento: eq("p", "Principal"),
      atividades: [
        { status: "AGENDADA", equipamentos: [vinc("a"), vinc("b")] },
        { status: "CONCLUIDA", equipamentos: [vinc("b", true), vinc("c", true)] },
        { status: "CANCELADA", equipamentos: [vinc("x")] },
      ],
    });
    expect([...v.keys()]).toEqual(["a", "b", "c", "p"]);
  });
});

describe("previsto que vem do orçamento", () => {
  it("os equipamentos cobertos da proposta, quando há (sem repetir)", () => {
    expect(previstoDoOrcamento({ equipamentosCobertos: ["a", "b", "b", "c"], servicos: [{ quantidade: 40 }] })).toBe(3);
  });
  it("sem cobertos: a soma das quantidades inteiras dos serviços (16 limpezas e 1 visita dão 17; 3,5 h não contam)", () => {
    expect(previstoDoOrcamento({ equipamentosCobertos: [], servicos: [{ quantidade: 16 }, { quantidade: "1" }, { quantidade: "3.5" }] })).toBe(17);
    expect(previstoDoOrcamento({ servicos: [{ quantidade: { toString: () => "16" } }] })).toBe(16); // Decimal do Prisma
  });
  it("orçamento que não diz quantos: a OS nasce sem previsto; o número nunca passa do limite do campo", () => {
    expect(previstoDoOrcamento({ servicos: [] })).toBeNull();
    expect(previstoDoOrcamento({ servicos: [{ quantidade: "2.5" }, { quantidade: 0 }] })).toBeNull();
    expect(previstoDoOrcamento({ servicos: [{ quantidade: 99999 }] })).toBe(PREVISTO_MAXIMO);
  });
});

describe("o que o campo 'Equipamentos previstos' aceita", () => {
  it("inteiro de 1 a 9999 (número ou texto); vazio = não informado; o resto é inválido", () => {
    expect(lerPrevistoDigitado(16)).toBe(16);
    expect(lerPrevistoDigitado(" 16 ")).toBe(16);
    expect(lerPrevistoDigitado("9999")).toBe(9999);
    expect(lerPrevistoDigitado(null)).toBeNull();
    expect(lerPrevistoDigitado("")).toBeNull();
    expect(lerPrevistoDigitado("  ")).toBeNull();
    for (const v of [0, "0", -1, 1.5, "1,5", "16a", 10000, "abc", true, {}]) expect(lerPrevistoDigitado(v), String(v)).toBeUndefined();
  });
});

describe("cartão Previsto x executado com o previsto", () => {
  it("previsto informado e diferente: o aviso e os números", () => {
    const r = previstoExecutado({ status: "EM_ANDAMENTO", quantidadePrevista: 3, atividades: [{ status: "AGENDADA", equipamentos: [vinc("a", true), vinc("b")] }] })!;
    expect(r).toMatchObject({ previsto: 3, vinculados: 2, atendidos: 1, aviso: "Previstos 3, vinculados 2" });
  });
  it("previsto igual aos vinculados: sem aviso; OS só com o previsto (nada vinculado ainda) aparece e avisa", () => {
    expect(previstoExecutado({ status: "ABERTA", quantidadePrevista: 2, atividades: [{ status: "AGENDADA", equipamentos: [vinc("a"), vinc("b")] }] })!.aviso).toBeNull();
    expect(previstoExecutado({ status: "ABERTA", quantidadePrevista: 16, atividades: [] })).toMatchObject({ previsto: 16, vinculados: 0, aviso: "Previstos 16, vinculados 0" });
  });
});

describe("relatório da OS", () => {
  const equip = (id: string) => ({ id, tipo: "SPLIT", marca: "", modelo: "", numeroSerie: null, patrimonio: null, nome: `Split ${id}`, capacidade: null, setor: null, localizacao: null });
  const atividade = (status: string, ids: string[]) => ({
    id: `at-${status}`, titulo: "Preventiva", status, criadoEm: new Date("2026-11-01T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null,
    respostas: [], respostasEquipamento: [], equipamentos: ids.map((id) => ({ feito: true, equipamento: equip(id) })),
  });
  const os = (quantidadePrevista: number | null | undefined, atividades = [atividade("CONCLUIDA", ["a", "b"]), atividade("CANCELADA", ["c"])]): OsParaRelatorio => ({
    numero: "OS-1", status: "CONCLUIDA", descricao: "Preventiva", observacoes: null, criadoEm: new Date("2026-11-01T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
    quantidadePrevista, empresa: { nome: "Clima Fictícia" } as OsParaRelatorio["empresa"], cliente: { nome: "Cliente Fictício" } as OsParaRelatorio["cliente"],
    unidade: null, contrato: null, equipamento: null, atividades,
  });

  it("a mesma conta da OS (visita cancelada fora): 'Previstos 3, vinculados 2'", () => {
    expect(montarRelatorioOs(os(3), null).previstoVinculado).toEqual({ previsto: 3, vinculados: 2, aviso: "Previstos 3, vinculados 2" });
  });
  it("sem previsto, OS antiga (sem o campo) ou previsto igual: nada", () => {
    expect(montarRelatorioOs(os(null), null).previstoVinculado).toBeNull();
    expect(montarRelatorioOs(os(undefined), null).previstoVinculado).toBeNull();
    expect(montarRelatorioOs(os(2), null).previstoVinculado).toBeNull();
  });
  it("seção configurável: padrão ligada e só na versão interna; a empresa desliga ou mostra ao cliente", () => {
    expect(CONFIG_RELATORIO_PADRAO.previstoVinculado).toEqual({ ativo: true, cliente: false });
    expect(mostraSecao(CONFIG_RELATORIO_PADRAO, "previstoVinculado", "interna")).toBe(true);
    expect(mostraSecao(CONFIG_RELATORIO_PADRAO, "previstoVinculado", "cliente")).toBe(false);
    const desligada = mesclarConfigRelatorio({ previstoVinculado: { ativo: false, cliente: false } });
    expect(mostraSecao(desligada, "previstoVinculado", "interna")).toBe(false);
    expect(mostraSecao(mesclarConfigRelatorio({ previstoVinculado: { ativo: true, cliente: true } }), "previstoVinculado", "cliente")).toBe(true);
  });
  it("configuração salva antes do A25 (sem a seção) continua válida e fica com o padrão", () => {
    const { previstoVinculado: _p, ...antiga } = CONFIG_RELATORIO_PADRAO;
    expect(configRelatorioSchema.safeParse(antiga).success).toBe(true);
    expect(mesclarConfigRelatorio(antiga).previstoVinculado).toEqual({ ativo: true, cliente: false });
  });
});
