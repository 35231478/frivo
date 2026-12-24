/**
 * Reajuste do mês: as regras puras novas (prévia pelos itens, de que cobrança em diante vale, o que falta, o índice do
 * Banco Central com a resposta simulada) e a sincronização das previsões que respeita a data e o valor combinado.
 */
import { describe, expect, it, vi } from "vitest";
import {
  desdeDoReajuste, diferencaJaCobrada, inicioDoReajuste, sugestaoReajuste, textoCompetencias, textoIndice, textoJaCobradas, valorNovoDe, type ContratoReajuste, type PreparoReajuste,
} from "@/lib/contratos/reajuste";
import { reajustarItens, totaisDoContrato } from "@/lib/contratos/itens";
import { acumuladoDoIndice, acumular, lerSerie, SERIE_BCB } from "@/lib/contratos/indice-reajuste";
import { lerPercentual, marcadosDoIndice, textoConfirmacaoLote, textoDoLote } from "@/lib/contratos/reajuste-lote";
import { planoSincronizacao } from "@/lib/financeiro/contrato-previsao";

const sp = (t: string) => t.replace(/\u00a0/g, " ");
const DEZ = { ano: 2026, mes: 12, dia: 23 }, JAN = { ano: 2027, mes: 1, dia: 10 };
const base: ContratoReajuste = {
  status: "ATIVO", dataInicio: new Date("2026-01-05T00:00:00Z"), dataFim: null, valorMensal: 1000, reajusteAtivo: true, reajusteIndice: "IPCA", reajustePercentual: null, reajusteMesAniversario: null, periodicidade: "MENSAL",
};
const preparo = (o: Partial<PreparoReajuste> = {}): PreparoReajuste => ({ ano: 2027, indice: "IPCA", percentual: 4.46, cartaEm: null, cartaEmail: null, cartaValorNovo: null, aceiteEm: null, aceiteNome: null, aceiteValorNovo: null, ...o });

describe("prévia", () => {
  it("é o que os itens somam depois do percentual (o que fica gravado), em 5.000 contratos sorteados", () => {
    let semente = 7;
    const sorte = (n: number) => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
    for (let i = 0; i < 5000; i++) {
      const itens = Array.from({ length: 1 + (i % 3) }, () => ({ servicoId: null, descricao: "a", quantidade: 1 + sorte(12), valorUnitario: (100 + sorte(90000)) / 100 }));
      const desconto = i % 4 === 0 ? { tipo: "VALOR" as const, valor: 1 } : i % 4 === 1 ? { tipo: "PERCENTUAL" as const, valor: 10 } : { tipo: null, valor: null };
      const valorMensal = totaisDoContrato(itens, desconto).liquido;
      if (valorMensal <= 0) continue;
      const pct = (1 + sorte(1500)) / 100;
      const previa = valorNovoDe({ valorMensal, itens, desconto }, pct);
      const gravado = reajustarItens(itens, desconto, Math.round(Math.round(valorMensal * 100) * (100 + pct) / 100) / 100);
      expect(totaisDoContrato(gravado.itens, gravado.desconto).liquido).toBe(previa);
    }
  });
});

describe("quem aparece e o que falta", () => {
  it("índice sem percentual aparece com o que falta; com o percentual do aniversário, mostra o valor novo", () => {
    expect(sugestaoReajuste(base, [], DEZ)).toMatchObject({ situacao: "EM_BREVE", falta: "PERCENTUAL", aplicavel: false, valorNovo: 1000, indice: "IPCA" });
    expect(sugestaoReajuste({ ...base, preparos: [preparo()] }, [], DEZ)).toMatchObject({ falta: null, aplicavel: true, valorNovo: 1044.6, valeDesde: { ano: 2027, mes: 1 } });
    // O percentual de outro ano não vale para este
    expect(sugestaoReajuste({ ...base, preparos: [preparo({ ano: 2026 })] }, [], DEZ)!.falta).toBe("PERCENTUAL");
  });
  it("dois meses antes não aparece; Sem reajuste no cadastro não aparece, a menos que alguém já tenha informado o percentual", () => {
    expect(sugestaoReajuste(base, [], { ano: 2026, mes: 11, dia: 30 })).toBeNull();
    const sem = { ...base, reajusteAtivo: false, reajusteIndice: null };
    for (const quando of [DEZ, JAN, { ano: 2027, mes: 2, dia: 1 }, { ano: 2027, mes: 3, dia: 1 }]) expect(sugestaoReajuste(sem, [], quando)).toBeNull();
    // O percentual já informado (carta ou aceite em andamento) segue até a decisão
    const preparado = { ...sem, preparos: [preparo()] };
    expect(sugestaoReajuste(preparado, [], DEZ)).toMatchObject({ semRegra: true, falta: null, aplicavel: true, valorNovo: 1044.6 });
    expect(sugestaoReajuste(preparado, [], { ano: 2027, mes: 3, dia: 1 })!.situacao).toBe("PENDENTE");
    expect(sugestaoReajuste(preparado, [2027], JAN)).toBeNull();
    // Com reajuste no cadastro, segue na lista até alguém decidir
    expect(sugestaoReajuste(base, [], { ano: 2027, mes: 9, dia: 1 })!.situacao).toBe("PENDENTE");
  });
  it("avisar antes com muitos dias mostra, mas só aplica a partir do mês anterior", () => {
    expect(sugestaoReajuste({ ...base, preparos: [preparo()], reajusteNotificar: true, reajusteNotificarDias: 90 }, [], { ano: 2026, mes: 11, dia: 1 })).toMatchObject({ situacao: "EM_BREVE", falta: null, aplicavel: false });
  });
  it("carta e aceite valem para o valor que mostravam", () => {
    const c = { ...base, reajusteExigeAceite: true, preparos: [preparo({ cartaEm: "2026-12-20T10:00:00.000Z", cartaValorNovo: 1044.6, aceiteEm: "2026-12-22", aceiteNome: "Carlos", aceiteValorNovo: 1044.6 })] };
    expect(sugestaoReajuste(c, [], DEZ)).toMatchObject({ falta: null, aceite: { nome: "Carlos" }, carta: { email: null } });
    expect(sugestaoReajuste({ ...c, valorMensal: 1100 }, [], DEZ)).toMatchObject({ falta: "ACEITE", aceite: null, carta: null });
  });
  it("contrato que termina antes da 1ª cobrança nova pede a renovação", () => {
    const c = { ...base, preparos: [preparo()] };
    expect(sugestaoReajuste({ ...c, dataFim: new Date("2026-12-31T00:00:00Z") }, [], DEZ)).toMatchObject({ falta: "RENOVACAO", valeDesde: null });
    expect(sugestaoReajuste({ ...c, dataFim: new Date("2027-01-31T00:00:00Z") }, [], DEZ)!.falta).toBeNull();
  });
});

describe("de que cobrança em diante", () => {
  it("período anterior começa uma cobrança depois; aplicado tarde, no mês em que foi aplicado", () => {
    const jan = { ano: 2027, mes: 1 };
    expect(inicioDoReajuste({ nfseReferencia: "CORRENTE" }, jan)).toEqual(jan);
    expect(inicioDoReajuste({ nfseReferencia: "ANTERIOR", periodicidade: "MENSAL" }, jan)).toEqual({ ano: 2027, mes: 2 });
    expect(inicioDoReajuste({ nfseReferencia: "ANTERIOR", periodicidade: "TRIMESTRAL" }, jan)).toEqual({ ano: 2027, mes: 4 });
    expect(desdeDoReajuste({}, jan, { ano: 2026, mes: 12 })).toEqual(jan);
    expect(desdeDoReajuste({}, jan, { ano: 2027, mes: 3 })).toEqual({ ano: 2027, mes: 3 });
  });
  it("os meses já cobrados no valor antigo aparecem com a diferença, só para saber", () => {
    const s = sugestaoReajuste({ ...base, preparos: [preparo()], cobradas: [{ ano: 2026, mes: 12 }, { ano: 2027, mes: 2 }, { ano: 2027, mes: 1 }] }, [], { ano: 2027, mes: 2, dia: 5 })!;
    expect(s.jaCobradas).toEqual([{ ano: 2027, mes: 1 }, { ano: 2027, mes: 2 }]);
    expect(s.valeDesde).toEqual({ ano: 2027, mes: 3 });
    expect(diferencaJaCobrada(s)).toBe(89.2);
    expect(sp(textoJaCobradas(s))).toBe("jan e fev/2027 já cobradas no valor antigo: diferença de R$ 89,20, não cobrada.");
    expect(textoCompetencias([{ ano: 2026, mes: 12 }, { ano: 2027, mes: 1 }])).toBe("dez/2026 e jan/2027");
  });
});

describe("previsões", () => {
  const contrato = { numero: "CT-1", dataInicio: new Date("2026-01-05T00:00:00Z"), dataFim: null, valorMensal: 1050, periodicidade: "MENSAL" } as any;
  const p = (mes: number, ano: number, valor: number) => ({ id: `${mes}`, refAno: ano, refMes: mes, valor, dataVencimento: null });
  const abertas = [p(12, 2026, 1000), p(1, 2027, 1000), p(2, 2027, 700), p(3, 2027, 1000)];
  it("reajuste: só da competência em diante, e a parcela combinada fica", () => {
    const r = planoSincronizacao(abertas, contrato, { valor: true, vencimento: false }, { ano: 2026, mes: 12 }, null, { desde: { ano: 2027, mes: 1 }, valorAnterior: 1000 });
    expect([r.atualizar.map((a) => a.id), r.preservadas]).toEqual([["1", "3"], 1]);
  });
  it("editar o valor de todas as próximas continua levando todas", () => {
    expect(planoSincronizacao(abertas, contrato, { valor: true, vencimento: false }, { ano: 2026, mes: 12 }).atualizar.map((a) => a.id)).toEqual(["12", "1", "2", "3"]);
  });
});

describe("índice do Banco Central (resposta simulada)", () => {
  const serie = (n = 12, valor = "0.40") => Array.from({ length: n }, (_, i) => { const m = 11 + i; return { data: `01/${String((m % 12) + 1).padStart(2, "0")}/${2025 + Math.floor(m / 12)}`, valor }; });
  it("o acumulado é composto e diz de que mês a que mês", async () => {
    expect(acumular([1, 1])).toBe(2.01);
    expect(lerSerie("IPCA", serie())).toEqual({ indice: "IPCA", percentual: 4.91, de: { ano: 2025, mes: 12 }, ate: { ano: 2026, mes: 11 } });
    const buscar = vi.fn(async () => new Response(JSON.stringify(serie()), { status: 200 }));
    expect((await acumuladoDoIndice("IGPM", buscar as any))!.percentual).toBe(4.91);
    expect(String((buscar.mock.calls[0] as unknown[])[0])).toContain(`sgs.${SERIE_BCB.IGPM}/`);
  });
  it("faltou mês, veio outra coisa ou não respondeu: sem sugestão", async () => {
    expect(lerSerie("IPCA", serie(11))).toBeNull();
    const furada = serie(13); furada.splice(5, 1);
    expect(lerSerie("IPCA", furada)).toBeNull();
    expect(lerSerie("IPCA", serie(12, ""))).toBeNull();
    expect(lerSerie("IPCA", { erro: 1 })).toBeNull();
    expect(await acumuladoDoIndice("IPCA", (async () => new Response("fora", { status: 503 })) as any)).toBeNull();
    expect(await acumuladoDoIndice("IPCA", (async () => { throw new Error("rede"); }) as any)).toBeNull();
  });
});

describe("textos do lote", () => {
  it("informar um índice para vários não troca o índice de quem tem outro", () => {
    const m = [{ id: 1, indice: "IPCA" }, { id: 2, indice: "INPC" }, { id: 3, indice: null }];
    expect(marcadosDoIndice(m, "INPC").map((l) => l.id)).toEqual([2, 3]);
    expect(marcadosDoIndice(m.slice(0, 1), "INPC").map((l) => l.id)).toEqual([1]); // um só: pode trocar
    expect(marcadosDoIndice(m.slice(0, 2), "IGPM")).toEqual([]);
  });
  it("percentual digitado, avisos e quem fica de fora", () => {
    expect([lerPercentual("4,46"), lerPercentual(" 5% "), lerPercentual("0"), lerPercentual("-3,32"), lerPercentual("-100"), lerPercentual("100"), lerPercentual(""), lerPercentual("abc")]).toEqual([4.46, 5, null, -3.32, null, null, null, null]);
    expect(textoDoLote({ feitos: 2, falhas: [] }, "carta enviada", "cartas enviadas")).toBe("2 cartas enviadas.");
    expect(textoDoLote({ feitos: 1, falhas: [{ numero: "CT-7", erro: "Sem e-mail." }] }, "carta enviada", "cartas enviadas")).toBe("1 carta enviada; 1 não foi. CT-7: Sem e-mail.");
    expect(sp(textoConfirmacaoLote([{ valorAtual: 1000, valorNovo: 1050 }], 2))).toMatch(/2 marcados ficam de fora: falta o percentual, o aceite ou a renovação\.$/);
    // Índice negativo: a confirmação diz que o valor diminui; altas e baixas juntas mostram a diferença
    expect(sp(textoConfirmacaoLote([{ valorAtual: 1000, valorNovo: 966.8 }], 0))).toContain("R$ 33,20 a menos por mês");
    expect(sp(textoConfirmacaoLote([{ valorAtual: 1000, valorNovo: 966.8 }, { valorAtual: 1000, valorNovo: 1050 }], 0))).toContain("R$ 16,80 a mais por mês");
    expect(textoIndice("IGPM")).toBe("IGP-M");
  });
});
