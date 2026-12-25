/**
 * O relógio do teste num dia útil fixo, a partir das 12h de Brasília. Para o teste que confere o que o sistema faz num dia
 * de trabalho (régua de cobrança, expediente do colaborador): com a data real, ele falhava em fim de semana e em feriado,
 * porque a regra pula esses dias. Muda só o `Date` do teste; a data que o banco preenche continua a real.
 *
 * O relógio anda ao milissegundo, como o real. O `shouldAdvanceTime` do vitest anda de 20 em 20 ms, e as rotinas comparam
 * "a falha foi antes desta rodada": duas rodadas no mesmo salto empatavam, e o teste falhava de vez em quando.
 *
 * Vale antes dos imports do arquivo, para a data lida na carga já ser a fixa:
 *   await vi.hoisted(async () => (await import("../util/dia-util")).relogioEmDiaUtil());
 */

/** Quarta-feira, longe de feriado, de fim de semana e da virada do mês */
export const DIA_UTIL = "2026-11-11";

export function relogioEmDiaUtil() {
  const Real = Date, agoraReal = Date.now.bind(Date), diferenca = Date.parse(`${DIA_UTIL}T15:00:00Z`) - agoraReal();
  const agora = () => agoraReal() + diferenca;
  globalThis.Date = class extends Real {
    constructor(...a: unknown[]) { super(...((a.length ? a : [agora()]) as [number])); }
    static now() { return agora(); }
    // A data criada antes da troca (Prisma, Node) continua sendo uma data
    static [Symbol.hasInstance](x: unknown) { return x instanceof Real; }
  } as unknown as DateConstructor;
}
