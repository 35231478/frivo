/**
 * Teste de campo 05/12, R3 (5): conferência da OS, PREVISTO x EXECUTADO (regra pura).
 */
import { describe, expect, it } from "vitest";
import { previstoExecutado, type EntradaPrevisto } from "@/lib/os/previsto-executado";
import { contarEquipamentosAtendidos } from "@/lib/os/equipamentos-atendidos";

const eq = (id: string, nome: string, patrimonio: string | null = null) => ({ id, nome, marca: null, modelo: null, patrimonio });
const vinc = (e: ReturnType<typeof eq>, feito: boolean) => ({ feito, equipamentoId: e.id, equipamento: e });
const A = eq("a", "Split Recepção", "AC-01"), B = eq("b", "Split Sala 2"), C = eq("c", "Chiller"), D = eq("d", "Fancoil");

describe("previstoExecutado", () => {
  // A25: o que era "previstos" aqui é a conta dos VINCULADOS (o previsto agora é a quantidade informada na OS)
  it("vinculados distintos; atendidos; não atendidos com o nome (e o patrimônio)", () => {
    const os: EntradaPrevisto = {
      status: "EM_ANDAMENTO",
      atividades: [
        { status: "CONCLUIDA", equipamentos: [vinc(A, true), vinc(B, false)] },
        { status: "AGENDADA", equipamentos: [vinc(B, true), vinc(C, false)] },
      ],
    };
    const r = previstoExecutado(os)!;
    expect(r).toEqual({ previsto: null, vinculados: 3, atendidos: 2, naoAtendidos: [{ id: "c", nome: "Chiller" }], aviso: null, orcamento: null });
    // a mesma conta de atendidos do relatório e do cabeçalho
    expect(r.atendidos).toBe(contarEquipamentosAtendidos(os.atividades!.map((a) => ({ status: a.status, equipamentos: a.equipamentos!.map((v) => ({ feito: v.feito, equipamento: { id: v.equipamentoId! } })) }))));
  });

  it("visita cancelada não vincula nem atende; o equipamento principal entra nos vinculados", () => {
    const r = previstoExecutado({
      status: "EM_ANDAMENTO", equipamentoId: "d", equipamento: D,
      atividades: [{ status: "CANCELADA", equipamentos: [vinc(C, true)] }, { status: "AGENDADA", equipamentos: [vinc(A, false)] }],
    })!;
    expect(r.vinculados).toBe(2);
    expect(r.atendidos).toBe(0);
    expect(r.naoAtendidos.map((e) => e.nome)).toEqual(["Split Recepção (AC-01)", "Fancoil"]);
  });

  it("OS antiga concluída sem vínculo: o principal conta como atendido (regra de sempre)", () => {
    const r = previstoExecutado({ status: "CONCLUIDA", equipamentoId: "d", equipamento: D, atividades: [{ status: "CONCLUIDA", equipamentos: [] }] })!;
    expect(r).toMatchObject({ vinculados: 1, atendidos: 1, naoAtendidos: [] });
  });

  it("veio de orçamento: itens de serviço (soma das quantidades), equipamentos cobertos e quantos ficaram fora da OS", () => {
    const r = previstoExecutado({
      status: "EM_ANDAMENTO",
      atividades: [{ status: "AGENDADA", equipamentos: [vinc(A, true)] }],
      orcamentoOrigem: { codigo: "ORC-7", servicos: [{ quantidade: 2 }, { quantidade: "1.5" }], equipamentosCobertos: ["a", "b", "c", "c"] },
    })!;
    expect(r.orcamento).toEqual({ codigo: "ORC-7", servicos: 3.5, equipamentos: 3, foraDaOs: 2 });
  });

  it("sem equipamento e sem orçamento: nada a mostrar; só orçamento: mostra o orçamento", () => {
    expect(previstoExecutado({ status: "ABERTA", atividades: [{ status: "AGENDADA", equipamentos: [] }] })).toBeNull();
    expect(previstoExecutado({ status: "ABERTA", orcamentoOrigem: { codigo: "ORC-1", servicos: [{ quantidade: 1 }], equipamentosCobertos: [] } }))
      .toEqual({ previsto: null, vinculados: 0, atendidos: 0, naoAtendidos: [], aviso: null, orcamento: { codigo: "ORC-1", servicos: 1, equipamentos: 0, foraDaOs: 0 } });
  });
});
