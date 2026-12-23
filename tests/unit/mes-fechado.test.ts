/** MÊS FECHADO — regras puras: a situação do mês pelos atos, o que uma gravação mexe e os textos. */
import { describe, expect, it } from "vitest";
import { mesesMexidos, msgMesFechado, situacaoDoMes, type AtoFechamento } from "@/lib/financeiro/mes-fechado";

const ato = (acao: AtoFechamento["acao"], em: string, extra: Partial<AtoFechamento> = {}): AtoFechamento => ({ acao, em, quem: "Ana", ...extra });
const foto = (o: Record<string, [string, string]>) => new Map(Object.entries(o).map(([k, [mes, valor]]) => [k, { mes, valor }]));
const FECHADOS = new Set(["2026-02"]);

describe("situação do mês", () => {
  it("vale o ato mais recente, em qualquer ordem de chegada", () => {
    expect(situacaoDoMes("2026-02", []).fechado).toBe(false);
    const atos = [ato("REABRIR", "2026-03-10T12:00:00Z"), ato("FECHAR", "2026-03-05T12:00:00Z")];
    expect(situacaoDoMes("2026-02", atos).fechado).toBe(false);
    expect(situacaoDoMes("2026-02", [...atos, ato("FECHAR", "2026-03-11T12:00:00Z", { envio: true })]).fechado).toBe(true);
    expect(situacaoDoMes("2026-02", atos).historico.map((a) => a.acao)).toEqual(["REABRIR", "FECHAR"]);
  });
  it("no mesmo instante, reabrir vale", () => {
    const em = "2026-03-10T12:00:00Z";
    expect(situacaoDoMes("2026-02", [ato("FECHAR", em), ato("REABRIR", em)]).fechado).toBe(false);
  });
});

describe("o que a gravação mexe", () => {
  const conta = foto({ "c:1": ["2026-02", "1000"] });
  it("nada mudou: aceita", () => expect(mesesMexidos(conta, foto({ "c:1": ["2026-02", "1000"] }), FECHADOS)).toEqual([]));
  it("valor, saída, entrada e troca de mês são do mês fechado", () => {
    expect(mesesMexidos(conta, foto({ "c:1": ["2026-02", "1100"] }), FECHADOS)).toEqual(["2026-02"]);
    expect(mesesMexidos(conta, foto({}), FECHADOS)).toEqual(["2026-02"]);
    expect(mesesMexidos(foto({}), conta, FECHADOS)).toEqual(["2026-02"]);
    expect(mesesMexidos(conta, foto({ "c:1": ["2026-03", "1000"] }), FECHADOS)).toEqual(["2026-02"]);
    expect(mesesMexidos(foto({ "c:1": ["2026-03", "1000"] }), conta, FECHADOS)).toEqual(["2026-02"]);
  });
  it("mês aberto muda livre", () => expect(mesesMexidos(foto({ "c:1": ["2026-03", "1"] }), foto({ "c:1": ["2026-04", "2"] }), FECHADOS)).toEqual([]));
});

it("a mensagem diz o mês, o problema e onde reabrir", () => {
  expect(msgMesFechado(["2026-02"])).toBe("Fevereiro de 2026 está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês.");
  expect(msgMesFechado(["2026-03", "2026-02", "2026-02"])).toContain("Fevereiro de 2026, Março de 2026");
});
