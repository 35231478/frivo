/**
 * Item 5 dos contratos (Visualização como no Field): o Acompanhamento, derivado das OS.
 *  - prevista (do plano) e ocorrência (fora do plano), feitas de quantas; a cancelada não conta;
 *  - prazos de atendimento: dentro, em risco ou violado, a partir das regras de lib/atendimento/prazo.
 */
import { describe, expect, it } from "vitest";
import { acompanhamentoDoContrato, filtrarOsContrato, percentualConcluido, SEM_FILTRO, situacaoDoPrazo, visitaDaLista, type OsParaAcompanhar } from "@/lib/contratos/acompanhamento";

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
    // como no Field: a concluída é resultado, não pendência (concluído no prazo ou com violação)
    expect(situacaoDoPrazo(chamado({ status: "CONCLUIDA", atendimentoResolverAte: h(-5), dataConclusao: h(-1) }), AGORA)).toBe("CONCLUIDO_COM_VIOLACAO");
    expect(situacaoDoPrazo(chamado({ status: "CONCLUIDA", atendimentoResolverAte: h(-1), dataConclusao: h(-5) }), AGORA)).toBe("CONCLUIDO_NO_PRAZO");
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
    expect(r.prazos).toEqual({ DENTRO: 0, EM_RISCO: 1, VIOLADO: 1, CONCLUIDO_NO_PRAZO: 1, CONCLUIDO_COM_VIOLACAO: 0 });
    expect(percentualConcluido(r.previstas)).toBe(50);
    expect(percentualConcluido({ total: 0, concluidas: 0 })).toBeNull();
  });
});

describe("as listas de OS do contrato", () => {
  const v = (id: string, status: string, dia: string | null) => ({ id, status, dataAgendada: dia ? new Date(`${dia}T13:00:00Z`) : null });
  it("a visita da linha: a próxima por fazer; tudo feito, a última; a cancelada só sozinha", () => {
    expect(visitaDaLista([v("b", "AGENDADA", "2026-12-20"), v("a", "CONCLUIDA", "2026-12-10")])?.id).toBe("b");
    expect(visitaDaLista([v("a", "CONCLUIDA", "2026-12-10"), v("b", "CONCLUIDA", "2026-12-12"), v("c", "CANCELADA", "2026-12-30")])?.id).toBe("b");
    expect(visitaDaLista([v("c", "CANCELADA", "2026-12-30")])?.id).toBe("c");
    expect(visitaDaLista([])).toBeNull();
  });
  it("o filtro: sem situação, todas menos as canceladas (a mesma conta dos números)", () => {
    const o = (id: string, status: string, tipo: string | null, prazo: "VIOLADO" | null = null) => ({ id, status, tipo, prazo });
    const oss = [o("1", "CONCLUIDA", "Corretiva"), o("2", "AGENDADA", "Instalação", "VIOLADO"), o("3", "CANCELADA", "Corretiva")];
    const ids = (f: Partial<typeof SEM_FILTRO>) => filtrarOsContrato(oss, { ...SEM_FILTRO, ...f }).map((x) => x.id);
    expect(ids({})).toEqual(["1", "2"]);
    expect(ids({ situacao: "CANCELADA" })).toEqual(["3"]);
    expect(ids({ tipo: "Corretiva" })).toEqual(["1"]);
    expect(ids({ prazo: "VIOLADO" })).toEqual(["2"]);
  });
});
