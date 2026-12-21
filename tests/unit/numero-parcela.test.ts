/**
 * Número da parcela (pedido do Edione, 18/12): toda conta de uma série mostra a posição dela, como no Conta Azul
 * ("2/3 - Venda 235830"). Parcelado e repetição pelo número gravado; contrato pela vigência e pela competência; contrato
 * sem fim, só o número. Nada digitado, e a parcela cancelada não renumera as outras.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { descricaoParaCobranca, mensagemBoletoDaConta, numeroNoConjunto, resumoDoLancamento, rotuloNaCobranca } from "@/lib/financeiro/parcelas";
import { serieDaConta, serieDoContrato } from "@/lib/financeiro/serie";
import { parcelaDe } from "@/lib/financeiro/extrato";

const ler = (rel: string) => readFileSync(join(__dirname, "..", "..", rel), "utf8");
const anual = { dataInicio: "2026-01-10", dataFim: "2026-12-31", periodicidade: "MENSAL" };
const doContrato = (ano: number, mes: number, contrato: { dataInicio: string; dataFim: string | null; periodicidade: string } = anual) =>
  ({ descricao: "Contrato CT-41 - 07/2026", contratoId: "ct1", refAno: ano, refMes: mes, contrato });

describe("a cobrança do contrato é uma parcela da série", () => {
  it("a competência dá a posição e a vigência dá o total: julho de um contrato de 12 meses é 7/12", () => {
    expect(serieDoContrato(doContrato(2026, 7))).toEqual({ contratoParcela: 7, contratoParcelaTotal: 12 });
    expect(numeroNoConjunto(serieDaConta(doContrato(2026, 1)))).toBe("1/12");
    expect(numeroNoConjunto(serieDaConta(doContrato(2026, 12)))).toBe("12/12");
  });

  it("contrato sem fim mostra só o número", () => {
    expect(numeroNoConjunto(serieDaConta(doContrato(2027, 7, { ...anual, dataFim: null })))).toBe("19");
  });

  it("a periodicidade conta: o trimestral de um ano tem 4 parcelas", () => {
    expect(numeroNoConjunto(serieDaConta(doContrato(2026, 7, { ...anual, periodicidade: "TRIMESTRAL" })))).toBe("3/4");
  });

  it("o número vem da competência, não da ordem das contas vivas: a parcela cancelada não renumera as outras", () => {
    // Sem a de junho (cancelada ou excluída), julho continua 7/12
    expect(numeroNoConjunto(serieDaConta(doContrato(2026, 7)))).toBe("7/12");
  });

  it("fora da série, nada: a conta sem competência (a fatura adicional), sem contrato ou fora da vigência", () => {
    expect(serieDoContrato({ ...doContrato(2026, 7), refMes: null })).toBeNull();
    expect(serieDoContrato({ ...doContrato(2026, 7), contratoId: null })).toBeNull();
    expect(serieDoContrato(doContrato(2025, 12))).toBeNull();
    expect(serieDoContrato(doContrato(2027, 1))).toBeNull();
    expect(numeroNoConjunto(serieDaConta({}))).toBeNull();
  });

  it("a parcela do parcelado e a ocorrência da repetição continuam na frente", () => {
    expect(numeroNoConjunto(serieDaConta({ ...doContrato(2026, 7), parcelaNumero: 2, parcelaTotal: 3 }))).toBe("2/3");
    expect(numeroNoConjunto(serieDaConta({ ...doContrato(2026, 7), recorrenciaNumero: 5, recorrencia: { ocorrencias: 12 } }))).toBe("5/12");
  });
});

describe("onde o número aparece", () => {
  const c = doContrato(2026, 7);
  it("lista, portal e relatórios: '7/12 - descrição', como no Conta Azul", () => {
    expect(resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) })).toBe("7/12 - Contrato CT-41 - 07/2026");
  });
  it("boleto e cobrança: o texto livre que já existe leva o número", () => {
    expect(rotuloNaCobranca(serieDaConta(c))).toBe("Parcela 7/12");
    expect(mensagemBoletoDaConta(serieDaConta(c), "Obrigado")).toBe("Parcela 7/12. Obrigado");
    expect(descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) })).toBe("Contrato CT-41 - 07/2026 — 7/12");
  });
  it("extrato: o '2/3' da linha vale também sem total (repetição e contrato sem fim)", () => {
    expect(parcelaDe({ parcelaNumero: 2, parcelaTotal: 3 })).toBe("2/3");
    expect(parcelaDe(doContrato(2027, 7, { ...anual, dataFim: null }))).toBe("19");
    expect(parcelaDe({ recorrenciaNumero: 4, recorrencia: { ocorrencias: 6 } })).toBe("4/6");
  });
  it("as telas e saídas ligadas à regra única", () => {
    expect(ler("app/(dashboard)/financeiro/contas-receber/page.tsx")).toContain("...serieDoContrato(c)");
    expect(ler("lib/financeiro/conta-receber-server.ts")).toContain("...serieDoContrato(conta)");
    expect(ler("components/financeiro/detalhe/detalhe-conta-receber.tsx")).toContain('rotulo="Parcela do contrato"');
    expect(ler("app/(portal)/portal/(protegido)/financeiro/page.tsx")).toContain("resumo(b)");
    expect(ler("lib/financeiro/boleto-server.ts")).toContain("mensagemBoletoDaConta(serieDaConta(conta), o.mensagem)");
    expect(ler("lib/financeiro/extrato-server.ts")).toContain("await numerarDespesas(empresaId, extrato.linhas, db)");
    expect(ler("lib/nfse/emissao-server.ts")).toContain("referencia: referenciaDaNota(c)");
    expect(ler("lib/financeiro/relacao-contas-server.ts")).toContain("numerosDaRepeticao(empresaId, pagar)");
    expect(ler("app/api/contas-receber/exportar/route.ts")).toContain("numeroNoConjunto(serieDaConta(c))");
  });
});
