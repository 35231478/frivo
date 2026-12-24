/**
 * Licitações, fase 1 (PR C): as regras puras das datas críticas — dias úteis (com os feriados nacionais), o instante
 * gravado, o texto e o tom na tela, a próxima data do cartão, a validação, o documento que vence antes da sessão, e
 * quem recebe o aviso no sino.
 */
import { describe, expect, it } from "vitest";
import {
  dataSchema, ehDiaUtil, feriadosNacionais, nomeDaData, proximaDoCartao, quandoDe, situacaoData, somarDiasUteis, venceAntesDaSessao,
} from "@/lib/licitacoes/datas";
import { escopoDoSino } from "@/lib/alertas/sino";
import { montarPermissoes, type Acao } from "@/lib/permissoes";

/** 10/03/2027 (quarta), 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");

describe("dias úteis", () => {
  it("os feriados nacionais: os fixos, o 20 de novembro (desde 2024) e a Sexta-feira Santa", () => {
    const f2027 = feriadosNacionais(2027);
    expect(["2027-01-01", "2027-04-21", "2027-05-01", "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-25"].every((d) => f2027.has(d))).toBe(true);
    expect(f2027.has("2027-03-26")).toBe(true); // Páscoa em 28/03/2027
    expect(feriadosNacionais(2026).has("2026-04-03")).toBe(true); // Páscoa em 05/04/2026
    expect(feriadosNacionais(2023).has("2023-11-20")).toBe(false);
    expect(ehDiaUtil("2027-03-10")).toBe(true);
    expect([ehDiaUtil("2027-03-13"), ehDiaUtil("2027-03-14"), ehDiaUtil("2027-03-26")]).toEqual([false, false, false]);
  });

  it("conta do dia seguinte, pula fim de semana e feriado; dado inválido dá null", () => {
    expect(somarDiasUteis("2027-03-10", 3)).toBe("2027-03-15"); // qua → qui, sex, seg
    expect(somarDiasUteis("2027-03-12", 3)).toBe("2027-03-17"); // sex → seg, ter, qua
    expect(somarDiasUteis("2027-03-13", 1)).toBe("2027-03-15"); // começou no sábado
    expect(somarDiasUteis("2027-03-24", 3)).toBe("2027-03-30"); // qui 25, (Sexta-feira Santa), seg 29, ter 30
    expect(somarDiasUteis("2026-11-19", 1)).toBe("2026-11-23"); // 20/11 é feriado (sexta)
    expect(somarDiasUteis("2027-12-23", 3)).toBe("2027-12-28"); // sex 24, seg 27, ter 28 (o Natal cai no sábado)
    expect([somarDiasUteis("2027-02-30", 3), somarDiasUteis("10/03/2027", 3), somarDiasUteis("2027-03-10", 0), somarDiasUteis("2027-03-10", 61)]).toEqual([null, null, null, null]);
  });
});

describe("o instante e o texto", () => {
  it("sem hora: o fim do dia em Brasília; com hora: a hora de Brasília; data ou hora impossíveis: null", () => {
    expect(quandoDe("2027-04-02")).toEqual({ quando: new Date("2027-04-03T02:59:00.000Z"), temHora: false });
    expect(quandoDe("2027-04-02", "09:30")).toEqual({ quando: new Date("2027-04-02T12:30:00.000Z"), temHora: true });
    expect([quandoDe("2027-02-29"), quandoDe("2027-04-02", "24:00"), quandoDe("2027-04-02", "9:30"), quandoDe("")]).toEqual([null, null, null, null]);
  });

  it("passou e hoje em vermelho, até 3 dias em atenção, depois a data; concluída é ok; curto tira a hora de longe", () => {
    const s = (dia: string, hora?: string, op = {}) => { const q = quandoDe(dia, hora)!; return situacaoData(q.quando, q.temHora, { agora: AGORA, ...op }); };
    expect(s("2027-03-10", "17:00")).toMatchObject({ texto: "Hoje 17:00", tom: "atrasado", dias: 0, passou: false });
    expect(s("2027-03-10")).toMatchObject({ texto: "Hoje", tom: "atrasado", passou: false });
    expect(s("2027-03-10", "09:00")).toMatchObject({ texto: "Passou 09:00", tom: "atrasado", passou: true });
    expect(s("2027-03-08")).toMatchObject({ texto: "Passou 08/03", tom: "atrasado", passou: true });
    expect(s("2027-03-11", "09:30")).toMatchObject({ texto: "Amanhã 09:30", tom: "atencao" });
    expect(s("2027-03-13", "10:00")).toMatchObject({ texto: "13/03 10:00", tom: "atencao" });
    expect(s("2027-03-13", "10:00", { curto: true })).toMatchObject({ texto: "13/03" });
    expect(s("2027-03-09", undefined, { curto: true })).toMatchObject({ texto: "Passou", tom: "atrasado" });
    expect(s("2027-03-20")).toMatchObject({ texto: "20/03", tom: "previsto" });
    expect(s("2027-03-08", "10:00", { concluida: true })).toMatchObject({ texto: "08/03 10:00", tom: "ok", passou: false });
    expect([nomeDaData("PROPOSTA", null), nomeDaData("OUTRA", " Prova de conceito "), nomeDaData("OUTRA", "")]).toEqual(["Proposta", "Prova de conceito", "Data"]);
  });
});

describe("a próxima data do cartão", () => {
  const data = (dia: string, tipo = "VISITA", concluida = false) => ({ tipo, descricao: null, quando: quandoDe(dia)!.quando, temHora: false, concluida });
  it("a não concluída mais cedo (a que passou vem antes), ou a sessão que ainda não passou", () => {
    const sessao = "2027-03-15T13:00:00.000Z";
    expect(proximaDoCartao(sessao, [data("2027-03-12"), data("2027-03-09", "PROPOSTA")], AGORA)).toMatchObject({ tipo: "PROPOSTA" });
    expect(proximaDoCartao(sessao, [data("2027-03-20")], AGORA)).toMatchObject({ tipo: "SESSAO", quando: sessao, temHora: true });
    expect(proximaDoCartao(sessao, [data("2027-03-11", "VISITA", true)], AGORA)).toMatchObject({ tipo: "SESSAO" });
    // a sessão passou: perde para qualquer data; sem nenhuma, continua (o "Passou" do cartão)
    expect(proximaDoCartao("2027-03-01T13:00:00.000Z", [data("2027-03-20")], AGORA)).toMatchObject({ tipo: "VISITA" });
    expect(proximaDoCartao("2027-03-01T13:00:00.000Z", [], AGORA)).toMatchObject({ tipo: "SESSAO" });
    expect(proximaDoCartao(null, [], AGORA)).toBeNull();
  });
});

describe("validação", () => {
  it("tipo e data obrigatórios; Outra pede o que é; a hora é opcional e, vindo, tem que valer", () => {
    expect(dataSchema.parse({ tipo: "PROPOSTA", dia: "2027-04-02", hora: "14:00", responsavelId: "" })).toEqual({
      tipo: "PROPOSTA", descricao: null, quando: new Date("2027-04-02T17:00:00.000Z"), temHora: true, responsavelId: null,
    });
    expect(dataSchema.parse({ tipo: "RECURSO", dia: "2027-04-02" })).toMatchObject({ temHora: false });
    const erros = (v: unknown) => { const r = dataSchema.safeParse(v); return r.success ? null : r.error.issues.map((i) => `${i.path[0]}: ${i.message}`); };
    expect(erros({})).toEqual(["tipo: Escolha o tipo.", "dia: Informe a data."]);
    expect(erros({ tipo: "SESSAO", dia: "2027-04-02" })).toEqual(["tipo: Escolha o tipo."]); // a sessão é do cartão
    expect(erros({ tipo: "OUTRA", dia: "2027-04-02" })).toEqual(["descricao: Diga que data é."]);
    expect(erros({ tipo: "VISITA", dia: "02/04/2027" })).toEqual(["dia: Data inválida. Confira o dia, o mês e o ano."]);
    expect(erros({ tipo: "VISITA", dia: "2027-04-02", hora: "25:00" })).toEqual(["hora: Hora inválida. Use o formato 00:00."]);
  });
});

describe("documento antes da sessão e o sino", () => {
  it("vence antes do DIA da sessão (no próprio dia ainda vale)", () => {
    const sessao = "2027-03-15T13:00:00.000Z"; // 15/03 10:00
    expect(venceAntesDaSessao(new Date("2027-03-14T00:00:00.000Z"), sessao)).toBe(true);
    expect(venceAntesDaSessao(new Date("2027-03-15T00:00:00.000Z"), sessao)).toBe(false);
    // sessão 23:30 de Brasília (já é o dia seguinte em UTC): o dia é o de Brasília
    expect(venceAntesDaSessao(new Date("2027-03-15T00:00:00.000Z"), "2027-03-16T02:30:00.000Z")).toBe(false);
  });

  it("o aviso vai para quem vê Licitações (nunca o escopo do técnico); o do documento pede ver os dois", () => {
    const e = (p: Record<string, Acao[]>, restrito = false) => {
      const x = escopoDoSino({ permissoes: montarPermissoes(p), role: "OPERADOR", restrito });
      return [x.licitacoes, x.licitacoesDocumentos];
    };
    expect(e({ licitacao: ["visualizar"] })).toEqual([true, false]);
    expect(e({ licitacao: ["visualizar"], documentosEmpresa: ["visualizar"] })).toEqual([true, true]);
    expect(e({ documentosEmpresa: ["visualizar"] })).toEqual([false, false]);
    expect(e({ licitacao: ["visualizar"], documentosEmpresa: ["visualizar"] }, true)).toEqual([false, false]);
  });
});
