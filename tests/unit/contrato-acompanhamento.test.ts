/**
 * Item 5 dos contratos (Visualização como no Field): o Acompanhamento, derivado das OS.
 *  - prevista (do plano) e ocorrência (fora do plano), feitas de quantas; a cancelada não conta;
 *  - prazos de atendimento: dentro, em risco ou violado, a partir das regras de lib/atendimento/prazo.
 */
import { describe, expect, it } from "vitest";
import { acompanhamentoDoContrato, percentualConcluido, situacaoDoPrazo, type OsParaAcompanhar } from "@/lib/contratos/acompanhamento";

const AGORA = new Date("2026-12-16T12:00:00Z");
const h = (horas: number) => new Date(AGORA.getTime() + horas * 3600_000);
const chamado = (o: Partial<OsParaAcompanhar>): OsParaAcompanhar => ({
  status: "ABERTA", origem: "PORTAL_CLIENTE", contratoId: "ct1", prevista: false, chamadoAbertoEm: h(-10), ...o,
});

describe("situacaoDoPrazo", () => {
  it("sem chamado (a preventiva) não tem prazo", () => {
    expect(situacaoDoPrazo({ status: "ABERTA", contratoId: "ct1", prevista: true, origem: "RECORRENTE", chamadoAbertoEm: h(-1), atendimentoResolverAte: h(5) }, AGORA)).toBeNull();
    expect(situacaoDoPrazo({ status: "ABERTA", contratoId: "ct1", prevista: false }, AGORA)).toBeNull();
  });

  it("dentro, em risco e violado", () => {
    expect(situacaoDoPrazo(chamado({ atendimentoResolverAte: h(30) }), AGORA)).toBe("DENTRO");
    // falta 1 hora de 40: dentro dos 20% finais = em risco
    expect(situacaoDoPrazo(chamado({ atendimentoResolverAte: h(1) }), AGORA)).toBe("EM_RISCO");
    expect(situacaoDoPrazo(chamado({ atendimentoComparecerAte: h(-2), atendimentoResolverAte: h(30) }), AGORA)).toBe("VIOLADO");
    // concluída depois do limite de resolver = violado; antes = dentro
    expect(situacaoDoPrazo(chamado({ status: "CONCLUIDA", atendimentoResolverAte: h(-5), dataConclusao: h(-1) }), AGORA)).toBe("VIOLADO");
    expect(situacaoDoPrazo(chamado({ status: "CONCLUIDA", atendimentoResolverAte: h(-1), dataConclusao: h(-5) }), AGORA)).toBe("DENTRO");
  });

  it("cancelada sem registro não afirma nada", () => {
    expect(situacaoDoPrazo(chamado({ status: "CANCELADA", atendimentoResolverAte: h(30) }), AGORA)).toBeNull();
  });
});

describe("acompanhamentoDoContrato", () => {
  it("conta previstas e ocorrências (sem as canceladas) e os prazos", () => {
    const r = acompanhamentoDoContrato([
      { status: "CONCLUIDA", prevista: true },
      { status: "AGENDADA", prevista: true },
      { status: "CANCELADA", prevista: true },
      chamado({ status: "CONCLUIDA", atendimentoResolverAte: h(-1), dataConclusao: h(-5) }),
      chamado({ atendimentoComparecerAte: h(-2) }),
      chamado({ atendimentoResolverAte: h(1) }),
      { status: "ABERTA", prevista: false, contratoId: "ct1" },
    ], AGORA);
    expect(r.previstas).toEqual({ total: 2, concluidas: 1 });
    expect(r.ocorrencias).toEqual({ total: 4, concluidas: 1 });
    expect(r.prazos).toEqual({ DENTRO: 1, EM_RISCO: 1, VIOLADO: 1 });
    expect(percentualConcluido(r.previstas)).toBe(50);
    expect(percentualConcluido({ total: 0, concluidas: 0 })).toBeNull();
  });
});
