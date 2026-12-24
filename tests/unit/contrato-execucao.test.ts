/**
 * Execução do contrato com órgão público ou Sistema S (lib/contratos/execucao): contratado, faturado, glosa, retido e
 * saldo, parcela a parcela; e o quadro na visualização, que o contrato particular não tem.
 * Massa fictícia: um ano com glosa, aditivo no meio, prorrogação e encerramento.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { execucaoDoContrato, type ParcelaDaExecucao } from "@/lib/contratos/execucao";
import { ExecucaoDoContrato } from "@/components/contratos/execucao-contrato";

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);
const faturada = (mes: number, liquido: number, retencoes = 0, desconto = 0, status = "RECEBIDO"): ParcelaDaExecucao =>
  ({ ano: 2027, mes, status, valor: Math.round((liquido - retencoes) * 100) / 100, fatura: { liquido, retencoes, desconto } });
const prevista = (mes: number, valor: number, ano = 2027): ParcelaDaExecucao => ({ ano, mes, status: "PREVISTO", valor, fatura: null });
const base = { status: "ATIVO", periodicidade: "MENSAL", dataInicio: dia("2027-01-11"), dataFim: dia("2028-01-10"), valorMensal: 1000, descontoMensal: 0, recebido: 0, aReceber: 0 };
const meses = (de: number, ate: number, v: number) => Array.from({ length: ate - de + 1 }, (_, i) => prevista(de + i, v));

describe("execucaoDoContrato", () => {
  it("contrato novo: tudo é saldo", () => {
    expect(execucaoDoContrato({ ...base, parcelas: meses(1, 12, 1000) })).toMatchObject({ contratado: 12000, faturado: 0, saldo: 12000, percentual: 0, parcelas: { faturadas: 0, total: 12 } });
  });

  it("a glosa não some do contratado: volta para o saldo; o retido na fonte não é glosa", () => {
    const e = execucaoDoContrato({ ...base, recebido: 700, parcelas: [faturada(1, 900, 200, 100), ...meses(2, 12, 1000)] });
    expect(e).toMatchObject({ contratado: 12000, faturado: 900, glosa: 100, retido: 200, recebido: 700, saldo: 11100, percentual: 7.5 });
  });

  it("fatura aprovada e ainda sem nota (a conta segue prevista): a glosa e a retenção não diminuem o contratado", () => {
    const e = execucaoDoContrato({ ...base, parcelas: [faturada(1, 900, 200, 100, "PREVISTO"), ...meses(2, 12, 1000)] });
    expect(e).toMatchObject({ contratado: 12000, faturado: 0, glosa: 0, retido: 0, saldo: 12000, parcelas: { faturadas: 0, total: 12 } });
  });

  it("o desconto do próprio contrato não conta como glosa", () => {
    expect(execucaoDoContrato({ ...base, descontoMensal: 50, parcelas: [faturada(1, 1000, 0, 50), ...meses(2, 12, 1000)] })).toMatchObject({ glosa: 0, faturado: 1000 });
  });

  it("aditivo de valor no meio do ano: o que já foi faturado fica com o valor de antes", () => {
    const e = execucaoDoContrato({ ...base, valorMensal: 1200, parcelas: [...[1, 2, 3, 4].map((m) => faturada(m, 1000)), ...meses(5, 12, 1200)] });
    expect(e.contratado).toBe(4 * 1000 + 8 * 1200); // o "valor de agora x parcelas" daria 14.400
    expect(e.saldo).toBe(8 * 1200);
  });

  it("previsão que ainda não nasceu e a cancelada à mão valem o valor do contrato; repetição a cada 3 meses conta 4", () => {
    expect(execucaoDoContrato({ ...base, parcelas: [faturada(1, 1000), { ...prevista(2, 1000), status: "CANCELADO" }] }).contratado).toBe(12000);
    expect(execucaoDoContrato({ ...base, periodicidade: "TRIMESTRAL", parcelas: [] })).toMatchObject({ contratado: 4000, parcelas: { faturadas: 0, total: 4 } });
  });

  it("encerrado antes do fim: o saldo é o que não foi executado, com o mês proporcional pelo valor cheio", () => {
    const e = execucaoDoContrato({ ...base, status: "ENCERRADO", parcelas: [...[1, 2, 3].map((m) => faturada(m, 1000)), prevista(4, 400), ...meses(5, 12, 1000).map((p) => ({ ...p, status: "CANCELADO" }))] });
    expect(e).toMatchObject({ contratado: 12000, faturado: 3000, saldo: 9000, encerrado: true });
  });

  it("sem data de término não há contratado nem saldo; a fatura de dois contratos conta só a parte deste", () => {
    const e = execucaoDoContrato({ ...base, dataFim: null, parcelas: [{ ano: 2027, mes: 1, status: "A_RECEBER", valor: 400, fatura: { liquido: 1000, retencoes: 200, desconto: 0 } }] });
    expect(e).toMatchObject({ contratado: null, saldo: null, percentual: null, faturado: 500, retido: 100, parcelas: { faturadas: 1, total: null } });
  });
});

describe("o quadro", () => {
  const html = (x: Parameters<typeof execucaoDoContrato>[0]) => renderToStaticMarkup(createElement(ExecucaoDoContrato, { e: execucaoDoContrato(x) })).replace(/\u00a0/g, " ");
  it("mostra saldo, glosa e percentual; sem glosa nem retenção, as linhas não aparecem", () => {
    const h = html({ ...base, parcelas: [faturada(1, 900, 200, 100), ...meses(2, 12, 1000)] });
    expect(h).toContain("Saldo a executar"); expect(h).toContain("R$ 11.100,00"); expect(h).toContain("7,5% do contrato faturado"); expect(h).toContain("Glosa");
    const limpo = html({ ...base, parcelas: meses(1, 12, 1000) });
    expect(limpo).not.toContain("Glosa"); expect(limpo).not.toContain("Retido na fonte");
    expect(html({ ...base, status: "ENCERRADO", parcelas: [] })).toContain("Saldo não executado");
  });
});
