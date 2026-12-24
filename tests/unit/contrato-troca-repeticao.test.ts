/** Contrato que troca de repetição no meio da vigência: nenhum mês fica sem cobrança nem é cobrado duas vezes (regra pura). */
import { describe, expect, it } from "vitest";
import { contratoNaCompetencia, mesesDaTroca, mesesDoRef, textoDaTroca, type ContaDaTroca } from "@/lib/contratos/troca-repeticao";
import { rotuloReferencia } from "@/lib/financeiro/contrato-previsao";

const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const conta = (ano: number, mes: number, passo: number, o: Partial<ContaDaTroca> = {}): ContaDaTroca =>
  ({ refAno: ano, refMes: mes, descricao: `Contrato CT-1 — Ref. ${rotuloReferencia(ano, mes, passo)}`, status: "PREVISTO", medicaoId: null, ...o });
const paga = (ano: number, mes: number, passo: number) => conta(ano, mes, passo, { status: "RECEBIDO", medicaoId: "m" });
const i = (ano: number, mes: number) => ano * 12 + mes - 1;
const agosto = { dataInicio: dia("2026-08-01"), dataFim: dia("2027-07-31") };
const outubro = { dataInicio: dia("2026-10-01"), dataFim: dia("2028-09-30") };

describe("mesesDoRef", () => {
  it.each([
    ["Contrato CT-1 — Ref. 01/2027", 1], ["Contrato CT-1 — Ref. jan–mar/2027", 3], ["Plano da loja — Ref. nov/2026–jan/2027", 3],
    ["Contrato CT-1 — Ref. jan–dez/2027", 12], ["Aluguel do galpão", null], ["", null], [null, null],
  ])("%s → %s", (d, n) => expect(mesesDoRef(d)).toBe(n));
  it("lê o que o rótulo escreve, em qualquer intervalo e virada de ano", () => {
    for (const passo of [1, 2, 3, 4, 6, 12, 24]) for (let mes = 1; mes <= 12; mes++) expect(mesesDoRef(conta(2027, mes, passo).descricao)).toBe(passo);
  });
});

describe("mensal → trimestral", () => {
  const c = { ...agosto, periodicidade: "TRIMESTRAL", intervaloMeses: null };
  const contas = [paga(2027, 1, 1), paga(2027, 2, 1), paga(2027, 3, 1), conta(2027, 4, 1), conta(2027, 5, 1), conta(2027, 6, 1)];
  it("abril, entre a última cobrança feita e a primeira trimestral (maio), segue com a cobrança do mês", () => {
    expect([...mesesDaTroca(c, contas).avulsos]).toEqual([[i(2027, 4), 1]]);
    expect(contratoNaCompetencia(c, contas, 2027, 4)).toMatchObject({ periodicidade: "MENSAL", intervaloMeses: null });
    expect(contratoNaCompetencia(c, contas, 2027, 5)).toBe(c);
  });
  it("faturado abril, não sobra nada fora da grade", () => {
    const depois = contas.map((x) => (x.refMes === 4 ? paga(2027, 4, 1) : x));
    expect(mesesDaTroca(c, depois).avulsos.size).toBe(0);
  });
  it("a que a suspensão cancelou só volta com a retomada", () => {
    const paradas = contas.map((x) => (x.refMes === 4 ? { ...x, status: "CANCELADO" } : x));
    expect(mesesDaTroca(c, paradas).avulsos.size).toBe(0);
    expect(mesesDaTroca(c, paradas, { comCanceladas: true }).avulsos.size).toBe(1);
  });
  it("sem nada cobrado ainda, vale só a grade nova", () => {
    expect(mesesDaTroca(c, [conta(2026, 9, 1), conta(2026, 10, 1)]).avulsos.size).toBe(0);
  });
});

describe("trimestral → mensal", () => {
  const c = { ...outubro, periodicidade: "MENSAL", intervaloMeses: null };
  const contas = [paga(2027, 1, 3), conta(2027, 3, 1), conta(2027, 4, 1)];
  it("fevereiro e março já estão no trimestre jan–mar pago: não cobram de novo", () => {
    expect([...mesesDaTroca(c, contas).cobertos.keys()]).toEqual([i(2027, 2), i(2027, 3)]);
    expect(contratoNaCompetencia(c, contas, 2027, 3)).toBeNull();
    expect(contratoNaCompetencia(c, contas, 2027, 4)).toBe(c);
  });
  it("a cobrança do trimestre cancelada não cobre mês nenhum", () => {
    expect(mesesDaTroca(c, [conta(2027, 1, 3, { status: "CANCELADO", medicaoId: "m" })]).cobertos.size).toBe(0);
  });
});

it("sem troca, nada muda: o contrato volta o mesmo em todo mês", () => {
  for (const [periodicidade, passo] of [["MENSAL", 1], ["TRIMESTRAL", 3], ["ANUAL", 12]] as const) {
    const c = { ...outubro, periodicidade, intervaloMeses: null };
    const contas = [paga(2026, 10, passo), conta(2027, 10, passo)];
    for (let mes = 1; mes <= 12; mes++) expect(contratoNaCompetencia(c, contas, 2027, mes)).toBe(c);
  }
});
it("intervalos que não se encaixam (2 e 3 meses) ficam com a grade nova", () => {
  const c = { ...outubro, periodicidade: "TRIMESTRAL", intervaloMeses: null };
  expect(mesesDaTroca(c, [paga(2026, 12, 2), conta(2027, 2, 2)])).toEqual({ cobertos: new Map(), avulsos: new Map() });
});
it("o Histórico diz o que aconteceu com os meses do meio", () => {
  expect(textoDaTroca([], [i(2027, 4)])).toBe("04/2027 segue com a cobrança de antes");
  expect(textoDaTroca([i(2027, 3), i(2027, 2)], [])).toBe("02/2027, 03/2027 já estão numa cobrança feita e não saem de novo");
  expect(textoDaTroca([], [])).toBeNull();
});
