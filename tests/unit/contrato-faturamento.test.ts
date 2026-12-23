import { describe, expect, it } from "vitest";
import { camposDaCobranca, mudancasDaCobranca, mudouClassificacao, vencimentoDaCompetencia, type CobrancaContrato } from "@/lib/financeiro/contrato-previsao";
import { discriminacaoPadrao } from "@/lib/nfse/nota";

const base: CobrancaContrato = {
  numero: "CT-1", periodicidade: "MENSAL", nfseReferencia: "CORRENTE", dataInicio: new Date(Date.UTC(2026, 10, 1)), dataFim: null, valorMensal: 1000,
  diaFaturamento: 10, diaFixoMes: null, diaVencimento: null, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 5, ajusteFinsDeSemana: "MANTER",
};
const chave = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

describe("Contratos PR2 — regras do faturamento como no CA (puro)", () => {
  it("1º vencimento: só a competência do início usa a data escolhida; as outras seguem a regra", () => {
    const c = { ...base, primeiroVencimento: new Date(Date.UTC(2026, 10, 28)) };
    expect(chave(vencimentoDaCompetencia(c, 2026, 11))).toBe("2026-11-28");
    expect(chave(vencimentoDaCompetencia(c, 2026, 12))).toBe("2026-12-15");
    // sem 1º vencimento: a regra de sempre (dia 10 + 5 dias)
    expect(chave(vencimentoDaCompetencia(base, 2026, 11))).toBe("2026-11-15");
  });

  it("trocar o 1º vencimento conta como mudança de vencimento (as previsões abertas acompanham)", () => {
    expect(mudancasDaCobranca(base, { ...base, primeiroVencimento: new Date(Date.UTC(2026, 10, 28)) }).vencimento).toBe(true);
    expect(mudancasDaCobranca(base, { ...base }).vencimento).toBe(false);
  });

  it("campos da cobrança: a categoria do contrato vence a padrão; vazio fica vazio; observação sem espaços sobrando", () => {
    expect(camposDaCobranca({}, "catPadrao")).toEqual({ categoriaId: "catPadrao", centroCustoId: null, contaBancariaId: null, formaPagamento: null, observacao: null });
    expect(camposDaCobranca({ categoriaId: "cat1", centroCustoId: "cc", contaBancariaId: "cb", formaPagamento: "PIX", observacoesPagamento: "  Pix  " }, "catPadrao"))
      .toEqual({ categoriaId: "cat1", centroCustoId: "cc", contaBancariaId: "cb", formaPagamento: "PIX", observacao: "Pix" });
    expect(camposDaCobranca({ observacoesPagamento: "   " }, null).observacao).toBeNull();
  });

  it("mudou a classificação: só compara o que a versão de antes traz", () => {
    expect(mudouClassificacao({ centroCustoId: "a" }, { centroCustoId: "b" })).toBe(true);
    expect(mudouClassificacao({ centroCustoId: "a" }, { centroCustoId: "a" })).toBe(false);
    expect(mudouClassificacao({}, { centroCustoId: "b" })).toBe(false);
  });

  it("observação da nota: no fim da discriminação, numa linha só; sem ela, o texto de sempre", () => {
    const g = { itens: [{ item: { id: "i", tipo: "SERVICO" as const, descricao: "Contrato CT-1 — mensalidade", quantidade: 1, valorTotal: 1000, servico: null }, desconto: 0 }] };
    const sem = discriminacaoPadrao(g as any, { medicaoNumero: "MED-1" });
    expect(sem).toBe("Contrato CT-1 — mensalidade — R$ 1.000,00 | Ref.: Medição MED-1");
    expect(discriminacaoPadrao(g as any, { medicaoNumero: "MED-1", observacao: "Contrato de\nmanutenção " })).toBe(`${sem} | Contrato de manutenção`);
    expect(discriminacaoPadrao(g as any, { medicaoNumero: "MED-1", observacao: "  " })).toBe(sem);
  });
});
