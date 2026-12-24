/**
 * Nota fiscal da mensalidade (regras puras): em branco nunca vira zero nem valor padrão; o que falta é dito na ordem da
 * tela; o que vai para o Asaas sai só da configuração, com os impostos completos e emissão depois do pagamento.
 */
import { describe, expect, it } from "vitest";
import {
  CONFIG_NOTA_VAZIA, corpoDaConfiguracao, corpoDaCorrecao, corpoDaNotaAvulsa, faltasDaNota, lerConfigNota, lerNota, notaSubstitui, servicoMudou, situacaoDaNota,
} from "@/lib/assinatura/nota-regras";
import { lerAviso } from "@/lib/assinatura/regras";

// Valores fictícios: não são os do Frivo
const cheia = {
  servicoNome: "Serviço fictício", servicoCodigo: "99.99", regime: "SIMPLES", aliquotaIss: "2,5", issRetido: "nao",
  retencaoPis: "0", retencaoCofins: "0", retencaoCsll: "0", retencaoInss: "0", retencaoIr: "1,5",
};
const ler = (extra: object = {}) => { const r = lerConfigNota({ ...cheia, ...extra }); if (!r.ok) throw new Error(JSON.stringify(r.erros)); return r.dados; };

describe("nota da mensalidade: a configuração", () => {
  it("vazia: nada vem preenchido e tudo o que é obrigatório falta, na ordem da tela", () => {
    const r = lerConfigNota({});
    expect(r).toEqual({ ok: true, dados: CONFIG_NOTA_VAZIA });
    expect(Object.values(CONFIG_NOTA_VAZIA).every((v) => v === null)).toBe(true);
    expect(faltasDaNota(CONFIG_NOTA_VAZIA).map((f) => f.campo)).toEqual([
      "servicoNome", "servicoCodigo", "regime", "aliquotaIss", "issRetido", "retencaoPis", "retencaoCofins", "retencaoCsll", "retencaoInss", "retencaoIr",
    ]);
  });
  it("em branco é diferente de zero", () => {
    expect(ler({ retencaoPis: "" }).retencaoPis).toBeNull();
    expect(faltasDaNota(ler({ retencaoPis: "" })).map((f) => f.campo)).toEqual(["retencaoPis"]);
    expect(faltasDaNota(ler())).toEqual([]);
    expect(faltasDaNota(ler({ issRetido: "" })).map((f) => f.campo)).toEqual(["issRetido"]);
  });
  it("qualquer um dos três códigos do serviço basta; o nacional tem 6 dígitos", () => {
    for (const x of [{ servicoId: "77" }, { codigoNacional: "01.05.01" }]) expect(faltasDaNota(ler({ servicoCodigo: "", ...x }))).toEqual([]);
    expect(ler({ codigoNacional: "01.05.01" }).codigoNacional).toBe("010501");
    expect(lerConfigNota({ ...cheia, codigoNacional: "0105" })).toMatchObject({ ok: false, erros: { codigoNacional: expect.any(String) } });
  });
  it("alíquota: de 0 a 100, com vírgula ou ponto; texto e negativo são recusados", () => {
    expect(ler({ aliquotaIss: "2.79" }).aliquotaIss).toBe(2.79);
    for (const v of ["101", "-1", "abc", "2,55555"]) expect(lerConfigNota({ ...cheia, aliquotaIss: v }).ok, v).toBe(false);
  });
  it("regime normal: pede a situação do PIS/COFINS e as alíquotas que ela exige; no Simples, nada disso vai", () => {
    const normal = { regime: "NORMAL" };
    expect(faltasDaNota(ler(normal)).map((f) => f.campo)).toEqual(["pisCofinsSituacao"]);
    expect(faltasDaNota(ler({ ...normal, pisCofinsSituacao: "STANDARD_TAXABLE_OPERATION" })).map((f) => f.campo)).toEqual(["operacaoPis", "operacaoCofins"]);
    expect(lerConfigNota({ ...cheia, ...normal, pisCofinsSituacao: "STANDARD_TAXABLE_OPERATION", operacaoPis: "0" })).toMatchObject({ ok: false, erros: { operacaoPis: expect.any(String) } });
    expect(lerConfigNota({ ...cheia, ...normal, pisCofinsSituacao: "NON_TAXABLE_OPERATION", operacaoPis: "1" }).ok).toBe(false);
    const c = ler({ ...normal, pisCofinsSituacao: "STANDARD_TAXABLE_OPERATION", operacaoPis: "1,1", operacaoCofins: "2,2" });
    expect(faltasDaNota(c)).toEqual([]);
    expect(corpoDaConfiguracao(c).taxes).toMatchObject({ pisCofinsTaxStatus: "STANDARD_TAXABLE_OPERATION", operationPis: 1.1, operationCofins: 2.2 });
    const simples = ler({ pisCofinsSituacao: "STANDARD_TAXABLE_OPERATION", operacaoPis: "1,1" });
    expect(simples).toMatchObject({ pisCofinsSituacao: null, operacaoPis: null });
    expect(corpoDaConfiguracao(simples).taxes).not.toHaveProperty("pisCofinsTaxStatus");
  });
});

describe("nota da mensalidade: o que vai para o Asaas", () => {
  it("a emissão é depois do pagamento e os impostos vão completos, só com o que foi configurado", () => {
    expect(corpoDaConfiguracao(ler())).toEqual({
      municipalServiceCode: "99.99", municipalServiceName: "Serviço fictício", effectiveDatePeriod: "ON_PAYMENT_CONFIRMATION",
      taxes: { retainIss: false, iss: 2.5, pis: 0, cofins: 0, csll: 0, inss: 0, ir: 1.5 },
    });
  });
  it("com o serviço da lista da prefeitura, o código digitado não vai junto", () => {
    const c = corpoDaConfiguracao(ler({ servicoId: "77", codigoNacional: "010501" }));
    expect(c).toMatchObject({ municipalServiceId: "77", federalServiceTaxCode: "010501" });
    expect(c).not.toHaveProperty("municipalServiceCode");
  });
  it("a correção não leva o serviço (o Asaas não deixa trocar); a nota nova leva, com a cobrança e o valor", () => {
    expect(Object.keys(corpoDaCorrecao(ler(), "2027-01-05")).some((k) => /municipal|federal/.test(k))).toBe(false);
    expect(corpoDaNotaAvulsa(ler(), { asaasCobrancaId: "pay_1", valorCentavos: 39790 }, "2027-01-05")).toMatchObject({ payment: "pay_1", value: 397.9, effectiveDate: "2027-01-05", municipalServiceCode: "99.99" });
    const nota = lerNota({ id: "inv_1", payment: "pay_1", status: "ERROR", municipalServiceCode: "11.11" })!;
    expect(servicoMudou(ler(), nota)).toBe(true);
    expect(servicoMudou(ler(), { ...nota, servicoCodigo: "99.99" })).toBe(false);
    expect(servicoMudou(ler(), { ...nota, servicoCodigo: null })).toBe(false);
  });
});

describe("nota da mensalidade: a situação", () => {
  it("só AUTHORIZED é emitida; status desconhecido não vira emitida", () => {
    expect(["SCHEDULED", "SYNCHRONIZED", "AUTHORIZED", "PROCESSING_CANCELLATION", "CANCELED", "CANCELLATION_DENIED", "ERROR", "NOVO"].map(situacaoDaNota))
      .toEqual(["AGENDADA", "PROCESSANDO", "EMITIDA", "CANCELANDO", "CANCELADA", "EMITIDA", "RECUSADA", "PROCESSANDO"]);
  });
  it("a nota velha não derruba a que a substituiu", () => {
    expect(notaSubstitui({ asaasNotaId: "b", situacao: "EMITIDA" }, { id: "a", situacao: "RECUSADA" })).toBe(false);
    expect(notaSubstitui({ asaasNotaId: "a", situacao: "RECUSADA" }, { id: "b", situacao: "AGENDADA" })).toBe(true);
    expect(notaSubstitui({ asaasNotaId: "a", situacao: "EMITIDA" }, { id: "a", situacao: "CANCELADA" })).toBe(true);
  });
  it("lê o aviso INVOICE_*; o link que não é https não passa e o motivo sai sem marcação", () => {
    const a = lerAviso({ id: "evt_1", event: "INVOICE_ERROR", invoice: { id: "inv_1", payment: "pay_1", status: "ERROR", pdfUrl: "javascript:x", statusDescription: "<b>Código</b> inválido" } });
    expect(a?.nota).toMatchObject({ id: "inv_1", cobrancaId: "pay_1", status: "ERROR", pdfUrl: null, motivo: "Código inválido" });
    expect(lerAviso({ id: "evt_2", event: "PAYMENT_RECEIVED", invoice: { id: "x" } })).not.toHaveProperty("nota");
  });
});
