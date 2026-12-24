/**
 * Cobrança C6 — a fatura do cartão: as regras puras (lib/financeiro/fatura-cartao).
 *  - o ciclo de cada fatura (fechamento antes ou depois do vencimento no mês, mês curto, virada de ano);
 *  - em que fatura cai cada dia (o dia do fechamento ainda é da atual, como no Conta Azul) e qual fatura um pagamento paga;
 *  - a montagem: débitos somam, créditos descontam, pagamentos abatem; a situação em cada momento;
 *  - as faturas sem lançamento entre duas com lançamento também aparecem; o limite corta as mais antigas.
 */
import { dividirEmParcelas } from "@/lib/financeiro/parcelas";
import { describe, expect, it } from "vitest";
import {
  cartaoComDias, cicloDaFatura, diaNoMes, faturaDoDia, faturaPagaNoDia, faturasDoCartao, rotuloMesFatura, situacaoDaFatura, somarMeses,
  type MovimentoCartao, diasDoCartao, parcelasNasFaturas, vencimentoNoCartao,
} from "@/lib/financeiro/fatura-cartao";

const D5_V12 = { diaFechamento: 5, diaVencimento: 12 };
const D25_V5 = { diaFechamento: 25, diaVencimento: 5 };

const mov = (id: string, dia: string, valor: number, o: Partial<MovimentoCartao> = {}): MovimentoCartao => ({
  id, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor, descricao: `Compra ${id}`, nome: "Posto Sol", numero: id.toUpperCase(), href: `/x/${id}`,
  categoriaId: null, parcela: null, ...o,
});

describe("as datas da fatura", () => {
  it("meses e dias: soma de meses com virada de ano; o dia 31 vira o último dia do mês", () => {
    expect(somarMeses("2027-01", -1)).toBe("2026-12");
    expect(somarMeses("2026-12", 2)).toBe("2027-02");
    expect(diaNoMes("2027-02", 31)).toBe("2027-02-28");
    expect(diaNoMes("2028-02", 30)).toBe("2028-02-29");
    expect(diaNoMes("2027-04", 31)).toBe("2027-04-30");
    expect(rotuloMesFatura("2027-02")).toBe("fev/2027");
  });

  it("os dias do cartão: os dois de 1 a 31", () => {
    expect(cartaoComDias(D5_V12)).toBe(true);
    expect(cartaoComDias({ diaFechamento: null, diaVencimento: 10 })).toBe(false);
    expect(cartaoComDias({ diaFechamento: 0, diaVencimento: 10 })).toBe(false);
    expect(cartaoComDias({ diaFechamento: 5, diaVencimento: 32 })).toBe(false);
  });

  it("fecha no dia 5 e vence no 12: a fatura de fevereiro fecha em 05/02 e pega de 06/01 a 05/02", () => {
    expect(cicloDaFatura("2027-02", D5_V12)).toEqual({ mes: "2027-02", inicio: "2027-01-06", fim: "2027-02-05", fechamento: "2027-02-05", vencimento: "2027-02-12" });
    expect(faturaDoDia("2027-01-06", D5_V12)).toBe("2027-02");
    // O dia do fechamento ainda é da atual; o dia seguinte já é da próxima
    expect(faturaDoDia("2027-02-05", D5_V12)).toBe("2027-02");
    expect(faturaDoDia("2027-02-06", D5_V12)).toBe("2027-03");
    expect(faturaDoDia("2026-12-31", D5_V12)).toBe("2027-01");
  });

  it("fecha no dia 25 e vence no 5: a fatura de fevereiro fecha em 25/01 (vence no mês seguinte ao fechamento)", () => {
    expect(cicloDaFatura("2027-02", D25_V5)).toEqual({ mes: "2027-02", inicio: "2026-12-26", fim: "2027-01-25", fechamento: "2027-01-25", vencimento: "2027-02-05" });
    expect(faturaDoDia("2027-01-25", D25_V5)).toBe("2027-02");
    expect(faturaDoDia("2027-01-26", D25_V5)).toBe("2027-03");
    expect(faturaDoDia("2026-12-26", D25_V5)).toBe("2027-02");
  });

  it("fecha no dia 31: em fevereiro fecha no último dia, e o ciclo não perde nem repete dia", () => {
    const d = { diaFechamento: 31, diaVencimento: 10 };
    expect(cicloDaFatura("2027-03", d)).toMatchObject({ inicio: "2027-02-01", fim: "2027-02-28", fechamento: "2027-02-28" });
    expect(cicloDaFatura("2027-04", d)).toMatchObject({ inicio: "2027-03-01", fim: "2027-03-31", fechamento: "2027-03-31" });
    expect(faturaDoDia("2027-02-28", d)).toBe("2027-03");
    expect(faturaDoDia("2027-03-01", d)).toBe("2027-04");
    // Cada dia de um ano cai na fatura cujo ciclo o contém
    for (let t = Date.parse("2027-01-01T00:00:00Z"); t < Date.parse("2028-01-01T00:00:00Z"); t += 86_400_000) {
      const dia = new Date(t).toISOString().slice(0, 10);
      for (const dd of [D5_V12, D25_V5, d]) {
        const c = cicloDaFatura(faturaDoDia(dia, dd), dd);
        expect(dia >= c.inicio && dia <= c.fim, `${dia} ${JSON.stringify(dd)}`).toBe(true);
      }
    }
  });

  it("o pagamento paga a fatura que fechou por último até o dia dele", () => {
    expect(faturaPagaNoDia("2027-02-10", D5_V12)).toBe("2027-02"); // fechou 05/02, vence 12/02
    expect(faturaPagaNoDia("2027-02-06", D5_V12)).toBe("2027-02");
    expect(faturaPagaNoDia("2027-02-05", D5_V12)).toBe("2027-01"); // antes de fechar: paga a anterior
    expect(faturaPagaNoDia("2027-02-03", D25_V5)).toBe("2027-02"); // fechou 25/01, vence 05/02
  });
});

describe("a situação da fatura", () => {
  const f = { total: 100, pago: 0, fechamento: "2027-02-05", vencimento: "2027-02-12" };
  it("aberta até o dia do fechamento; fechada até o vencimento; vencida depois; paga em parte; paga; sem lançamentos", () => {
    expect(situacaoDaFatura(f, "2027-02-05")).toBe("ABERTA");
    expect(situacaoDaFatura(f, "2027-02-06")).toBe("FECHADA");
    expect(situacaoDaFatura(f, "2027-02-12")).toBe("FECHADA");
    expect(situacaoDaFatura(f, "2027-02-13")).toBe("VENCIDA");
    expect(situacaoDaFatura({ ...f, pago: 40 }, "2027-02-20")).toBe("PAGA_PARCIAL");
    expect(situacaoDaFatura({ ...f, pago: 100 }, "2027-02-20")).toBe("PAGA");
    expect(situacaoDaFatura({ ...f, total: 0 }, "2027-02-20")).toBe("SEM_LANCAMENTOS");
  });
});

describe("as faturas do cartão", () => {
  const movimentos: MovimentoCartao[] = [
    mov("a", "2026-12-20", 100.1),
    mov("b", "2027-01-04", 200.2),
    mov("c", "2027-01-06", 50),
    // Estorno da compra no cartão (entrou no cartão): desconta
    mov("e", "2027-01-10", 20, { origem: "RECEBIMENTO", tipo: "ENTRADA" }),
    // Transferência que saiu do cartão (saque): soma
    mov("s", "2027-01-11", 30, { origem: "TRANSFERENCIA", tipo: "SAIDA", numero: "", href: "" }),
    // O pagamento da fatura de janeiro (transferência que entrou no cartão)
    mov("p", "2027-01-10", 300.3, { origem: "TRANSFERENCIA", tipo: "ENTRADA", descricao: "Pagamento da fatura", nome: "Inter PJ", numero: "", href: "" }),
  ];

  it("débitos somam, créditos descontam, pagamentos abatem; da mais nova para a mais antiga, até a aberta de hoje", () => {
    const fs = faturasDoCartao(movimentos, D5_V12, "2027-01-20");
    expect(fs.map((f) => f.mes)).toEqual(["2027-02", "2027-01"]);
    const [fev, jan] = fs;
    expect(jan).toMatchObject({ total: 300.3, pago: 300.3, aPagar: 0, situacao: "PAGA", fechamento: "2027-01-05", vencimento: "2027-01-12" });
    expect(jan.lancamentos.map((l) => l.id)).toEqual(["a", "b"]);
    expect(jan.pagamentos.map((p) => p.id)).toEqual(["p"]);
    expect(fev).toMatchObject({ total: 60, pago: 0, aPagar: 60, situacao: "ABERTA" });
    expect(fev.lancamentos.map((l) => [l.id, l.sinal])).toEqual([["c", 1], ["e", -1], ["s", 1]]);
  });

  it("pago a menos: paga em parte; o que falta é o total menos o pago; pago a mais não fica negativo", () => {
    const parcial = faturasDoCartao([mov("a", "2027-01-02", 100), mov("p", "2027-01-08", 40, { origem: "TRANSFERENCIA", tipo: "ENTRADA" })], D5_V12, "2027-01-20");
    expect(parcial.find((f) => f.mes === "2027-01")).toMatchObject({ total: 100, pago: 40, aPagar: 60, situacao: "PAGA_PARCIAL" });
    const amais = faturasDoCartao([mov("a", "2027-01-02", 100), mov("p", "2027-01-08", 150, { origem: "TRANSFERENCIA", tipo: "ENTRADA" })], D5_V12, "2027-01-20");
    expect(amais.find((f) => f.mes === "2027-01")).toMatchObject({ aPagar: 0, situacao: "PAGA" });
  });

  it("sem pagamento depois do vencimento: vencida; as faturas do meio sem lançamento aparecem; o limite corta as antigas", () => {
    const fs = faturasDoCartao([mov("a", "2026-10-01", 10), mov("b", "2027-01-02", 20)], D5_V12, "2027-01-20");
    expect(fs.map((f) => [f.mes, f.situacao])).toEqual([
      // Os 10,00 de outubro passam de fatura em fatura até a última fechada (saldo anterior)
      ["2027-02", "ABERTA"], ["2027-01", "VENCIDA"], ["2026-12", "PASSOU"], ["2026-11", "PASSOU"], ["2026-10", "PASSOU"],
    ]);
    expect(faturasDoCartao([mov("a", "2026-10-01", 10)], D5_V12, "2027-01-20", 2).map((f) => f.mes)).toEqual(["2027-02", "2027-01"]);
  });

  it("sem movimento: só a fatura aberta de hoje, sem lançamentos", () => {
    expect(faturasDoCartao([], D5_V12, "2027-01-20")).toMatchObject([{ mes: "2027-02", total: 0, situacao: "ABERTA", lancamentos: [] }]);
  });
});

it("a compra no dia do fechamento entra na fatura atual, que só fecha no dia seguinte", () => {
  const ms = [mov("a", "2027-01-20", 100), mov("b", "2027-02-05", 88.88), mov("c", "2027-02-06", 10)];
  const no = (hoje: string) => faturasDoCartao(ms, D5_V12, hoje).find((f) => f.mes === "2027-02")!;
  expect(no("2027-02-05")).toMatchObject({ total: 188.88, situacao: "ABERTA", inicio: "2027-01-06", fim: "2027-02-05" });
  expect(no("2027-02-06")).toMatchObject({ total: 188.88, aPagar: 188.88, situacao: "FECHADA" });
});

describe("o pagamento sem a fatura escolhida vai para a fatura certa (aviso do caçador de defeitos)", () => {
  // Fecha no dia 3 e vence no dia 10. A transferência comum para o cartão (feita fora do "Pagar fatura") não traz a fatura
  const D3_V10 = { diaFechamento: 3, diaVencimento: 10 };
  const pag = (id: string, dia: string, valor: number, faturaMes?: string) =>
    mov(id, dia, valor, { origem: "TRANSFERENCIA", tipo: "ENTRADA", descricao: "Pagamento", faturaMes: faturaMes ?? null });
  const por = (fs: ReturnType<typeof faturasDoCartao>) => Object.fromEntries(fs.map((f) => [f.mes, f]));

  it("pago com atraso: o pagamento de 04/03 quita fevereiro (que vencia em 10/02), não março", () => {
    const f = por(faturasDoCartao([
      mov("fev", "2027-01-10", 100), // fatura de fev: fecha 03/02, vence 10/02
      mov("mar", "2027-02-10", 50), // fatura de mar: fecha 03/03, vence 10/03
      pag("p1", "2027-03-04", 100), // paga fevereiro com atraso, um dia depois de março fechar
    ], D3_V10, "2027-03-20"));
    expect(f["2027-02"]).toMatchObject({ pago: 100, aPagar: 0, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ pago: 0, aPagar: 50, situacao: "VENCIDA" });
  });

  it("com o crédito da fatura paga a mais (C7): a transferência paga só o que falta depois do crédito", () => {
    const f = por(faturasDoCartao([
      mov("jan", "2026-12-10", 100), pag("p0", "2027-01-08", 150, "2027-01"), // janeiro pago a mais: 50 de crédito
      mov("fev", "2027-01-10", 100), // fevereiro: 100, com 50 de crédito falta 50
      mov("mar", "2027-02-10", 80),
      pag("p1", "2027-03-04", 100), // depois de março fechar: 50 em fevereiro, 50 em março
    ], D3_V10, "2027-03-20"));
    expect(f["2027-02"]).toMatchObject({ creditoAnterior: 50, pago: 50, aPagar: 0, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ pago: 50, aPagar: 30 });
    expect(f["2027-03"].pagamentos[0]).toMatchObject({ valor: 50, valorTransferencia: 100 });
  });

  it("pago adiantado: antes do fechamento, com a anterior já paga, o pagamento vai para a fatura aberta", () => {
    const f = por(faturasDoCartao([
      mov("fev", "2027-01-10", 100), pag("p1", "2027-02-08", 100), // fevereiro paga em dia
      mov("mar", "2027-02-10", 50), pag("p2", "2027-02-25", 50), // março pago antes de fechar (03/03)
    ], D3_V10, "2027-03-05"));
    expect(f["2027-02"]).toMatchObject({ pago: 100, aPagar: 0, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ pago: 50, aPagar: 0, situacao: "PAGA" });
  });

  it("um pagamento que cobre duas faturas atrasadas: quita a mais antiga e o resto vai para a seguinte", () => {
    const f = por(faturasDoCartao([
      mov("fev", "2027-01-10", 100), mov("mar", "2027-02-10", 50), pag("p1", "2027-03-04", 120),
    ], D3_V10, "2027-03-20"));
    expect(f["2027-02"]).toMatchObject({ pago: 100, aPagar: 0, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ pago: 20, aPagar: 30, situacao: "PAGA_PARCIAL" });
    // O pagamento aparece nas duas, com a parte de cada uma e o valor inteiro da transferência
    expect(f["2027-02"].pagamentos).toEqual([expect.objectContaining({ id: "p1", valor: 100, valorTransferencia: 120 })]);
    expect(f["2027-03"].pagamentos).toEqual([expect.objectContaining({ id: "p1", valor: 20, valorTransferencia: 120 })]);
  });

  it("a fatura escolhida no Pagar fatura continua valendo e é contada antes dos pagamentos sem fatura", () => {
    const f = por(faturasDoCartao([
      mov("fev", "2027-01-10", 100), mov("mar", "2027-02-10", 50),
      pag("p1", "2027-03-04", 50, "2027-03"), // Pagar fatura de março
      pag("p2", "2027-03-05", 100), // transferência comum: vai para fevereiro, que ainda deve
    ], D3_V10, "2027-03-20"));
    expect(f["2027-03"]).toMatchObject({ pago: 50, situacao: "PAGA" });
    expect(f["2027-02"]).toMatchObject({ pago: 100, situacao: "PAGA" });
  });

  it("pagamento em dia, com as anteriores pagas: igual a antes (a fatura que acabou de fechar)", () => {
    const f = por(faturasDoCartao([mov("fev", "2027-01-10", 100), pag("p1", "2027-02-08", 100)], D3_V10, "2027-02-20"));
    expect(f["2027-02"]).toMatchObject({ pago: 100, situacao: "PAGA" });
  });
});

describe("o saldo anterior (padrão Conta Azul): o que falta soma na fatura seguinte", () => {
  const pag = (id: string, dia: string, valor: number, faturaMes: string | null = null) => mov(id, dia, valor, { origem: "TRANSFERENCIA", tipo: "ENTRADA", faturaMes });
  const por = (fs: ReturnType<typeof faturasDoCartao>) => Object.fromEntries(fs.map((f) => [f.mes, f]));
  const cent = (n: number) => Math.round(n * 100);
  // O exemplo da ajuda: paga 100 de 300; no mês seguinte, 200 + os lançamentos
  const M = [mov("a", "2026-12-20", 300), pag("p", "2027-01-12", 100, "2027-01"), mov("b", "2027-01-20", 80.55)];

  it("antes de a seguinte fechar, a dívida fica na fatura; depois, passa inteira e só se paga na nova", () => {
    const antes = por(faturasDoCartao(M, D5_V12, "2027-01-30"));
    expect(antes["2027-01"]).toMatchObject({ aPagar: 200, passou: 0, situacao: "PAGA_PARCIAL" });
    expect(antes["2027-02"]).toMatchObject({ saldoAnterior: 0, total: 80.55, aPagar: 80.55, situacao: "ABERTA" });
    const depois = por(faturasDoCartao(M, D5_V12, "2027-02-06"));
    expect(depois["2027-01"]).toMatchObject({ aPagar: 0, passou: 200, situacao: "PASSOU" });
    expect(depois["2027-02"]).toMatchObject({ saldoAnterior: 200, total: 280.55, aPagar: 280.55, situacao: "FECHADA" });
  });

  it("pagar a nova inteira quita tudo; a transferência comum depois disso não procura a antiga", () => {
    const f = por(faturasDoCartao([...M, pag("q", "2027-02-10", 280.55, "2027-02"), mov("c", "2027-02-20", 10), pag("r", "2027-03-08", 10)], D5_V12, "2027-03-20"));
    expect(f["2027-02"]).toMatchObject({ aPagar: 0, credito: 0, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ pago: 10, aPagar: 0, situacao: "PAGA" });
    expect(f["2027-01"].pagamentos.map((p) => p.id)).toEqual(["p"]);
  });

  it("o saldo inicial do cartão: negativo entra como saldo anterior da primeira fatura; positivo, como crédito", () => {
    const deve = por(faturasDoCartao([mov("a", "2027-01-20", 50)], D5_V12, "2027-02-06", undefined, { dia: "2027-01-10", saldo: -250 }));
    expect(deve["2027-02"]).toMatchObject({ saldoAnterior: 250, total: 300, aPagar: 300 });
    const novo = faturasDoCartao([], D5_V12, "2027-01-20", undefined, { dia: "2027-01-10", saldo: -250 });
    expect(novo).toMatchObject([{ mes: "2027-02", saldoAnterior: 250, aPagar: 250, situacao: "ABERTA" }]);
    const credito = por(faturasDoCartao([mov("a", "2027-01-20", 50)], D5_V12, "2027-02-06", undefined, { dia: "2027-01-10", saldo: 20 }));
    expect(credito["2027-02"]).toMatchObject({ creditoAnterior: 20, total: 50, aPagar: 30 });
    // O pagamento sem fatura escolhida também quita o saldo inicial
    const pago = por(faturasDoCartao([mov("a", "2027-01-20", 50), pag("p", "2027-02-06", 300)], D5_V12, "2027-02-07", undefined, { dia: "2027-01-10", saldo: -250 }));
    expect(pago["2027-02"]).toMatchObject({ aPagar: 0, situacao: "PAGA" });
  });

  it("o que se deve em todas as faturas é sempre o saldo do cartão, no centavo", () => {
    for (let s = 1; s <= 60; s++) {
      let x = s * 7919; const n = (k: number) => (x = (x * 1103515245 + 12345) & 0x7fffffff) % k;
      const abertura = { dia: "2026-10-01", saldo: (n(60000) - 40000) / 100 };
      const ms: MovimentoCartao[] = []; let saldo = cent(abertura.saldo);
      for (let i = 0; i < 25; i++) {
        const dia = new Date(Date.parse("2026-10-01T00:00:00Z") + n(150) * 86_400_000).toISOString().slice(0, 10), v = (1 + n(30000)) / 100, t = n(10);
        const mes = faturaDoDia(dia, D5_V12);
        ms.push(t < 7 ? mov(`m${i}`, dia, v) : t === 7 ? mov(`m${i}`, dia, v, { tipo: "ENTRADA", origem: "RECEBIMENTO" }) : pag(`m${i}`, dia, v, t === 8 && mes > "2026-11" ? somarMeses(mes, -1) : null));
        saldo += (t < 7 ? -1 : 1) * cent(v);
      }
      const fs = faturasDoCartao(ms, D5_V12, "2027-03-10", undefined, abertura);
      const devendo = fs.reduce((a, f) => a + cent(f.aPagar), 0);
      // Com dívida na fechada e crédito na aberta (pagamento adiantado a mais), os dois aparecem; a diferença é o saldo
      expect(cent(fs[0].credito) - devendo, `semente ${s}`).toBe(saldo);
    }
  });
});

describe("o vencimento da compra no cartão", () => {
  const d = { diaFechamento: 20, diaVencimento: 28 };
  it("é o da fatura em que o dia cai: até o dia do fechamento, a do mês; depois, a seguinte", () => {
    expect(["2026-10-19", "2026-10-20", "2026-10-21", "2026-12-25"].map((x) => vencimentoNoCartao(x, d))).toEqual(["2026-10-28", "2026-10-28", "2026-11-28", "2027-01-28"]);
    // Vence no começo do mês seguinte ao fechamento
    expect(vencimentoNoCartao("2026-10-25", { diaFechamento: 25, diaVencimento: 5 })).toBe("2026-11-05");
    expect(vencimentoNoCartao("2026-10-26", { diaFechamento: 25, diaVencimento: 5 })).toBe("2026-12-05");
  });
  it("as parcelas mensais: uma por fatura, também com vencimento 31 depois de fevereiro", () => {
    const f = { diaFechamento: 20, diaVencimento: 31 };
    const ps = dividirEmParcelas(300, 3, "2027-02-28", { tipo: "MENSAL" });
    expect(parcelasNasFaturas(ps, f).map((p) => [p.vencimento, p.valor])).toEqual([["2027-02-28", 100], ["2027-03-31", 100], ["2027-04-30", 100]]);
    // Outro 1º vencimento, escolhido pela pessoa: fica como ela pôs
    expect(parcelasNasFaturas(dividirEmParcelas(200, 2, "2027-02-10", { tipo: "MENSAL" }), f).map((p) => p.vencimento)).toEqual(["2027-02-10", "2027-03-10"]);
  });
  it("só o cartão com os dois dias", () => {
    expect(diasDoCartao({ tipo: "CARTAO_CREDITO", diaFechamento: "20", diaVencimento: 28 })).toEqual(d);
    expect([diasDoCartao(null), diasDoCartao({ tipo: "CORRENTE", ...d }), diasDoCartao({ tipo: "CARTAO_CREDITO", diaFechamento: 20 })]).toEqual([null, null, null]);
  });
});
