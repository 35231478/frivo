/** "Configurar cobrança" em vários contratos: o que muda, o que fica e o que falta em cada um. Regra pura. */
import { describe, expect, it } from "vitest";
import { NADA_A_MUDAR, SO_SUSPENSO, cobrancaLoteSchema, planoDaCobranca, temEscolha, textoResultadoCobranca, type ContratoDaCobranca } from "@/lib/contratos/cobranca-lote";

const importado: ContratoDaCobranca = {
  status: "SUSPENSO", valorMensal: 480, diaFaturamento: null, diaVencimento: 15, tipoVencimento: null, diaFixoMes: null, formaPagamento: null, contaBancariaId: null,
  faturamentoAutomatico: false, aprovacaoAutomatica: false, emitirNfseAuto: false, emitirBoletoAuto: false, servicos: [null],
};
const tudo = { diaFaturamento: 1, servicoId: "s1", formaPagamento: "BOLETO" as const, contaBancariaId: "b1", faturamentoAutomatico: true, aprovacaoAutomatica: true, emitirNfseAuto: true, emitirBoletoAuto: true };

describe("planoDaCobranca", () => {
  it("contrato que veio da planilha: preenche tudo e o vencimento dele vira dia fixo", () => {
    const p = planoDaCobranca(importado, tudo, { servico: "Manutenção preventiva", conta: "Banco Sul" });
    expect(p.dados).toEqual({
      diaFaturamento: 1, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 15, formaPagamento: "BOLETO", contaBancariaId: "b1",
      faturamentoAutomatico: true, aprovacaoAutomatica: true, emitirNfseAuto: true, emitirBoletoAuto: true,
    });
    expect([p.servico, p.avisos, p.motivo]).toEqual([true, [], null]);
    expect(p.mudancas).toEqual(["Geração: dia 1", "Vencimento: sempre no dia 15", "Serviço: Manutenção preventiva", "Pagamento: Boleto", "Conta: Banco Sul",
      "Faturamento automático", "Aprovação sem o cliente", "NFS-e sozinha", "Boleto sozinho"]);
  });
  it("em branco não muda nada; o que já estava igual também não", () => {
    expect(planoDaCobranca(importado, { formaPagamento: "PIX" }).dados).toEqual({ formaPagamento: "PIX" });
    const igual = { ...importado, diaFaturamento: 1, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 15 };
    expect(planoDaCobranca(igual, { diaFaturamento: 1 })).toMatchObject({ motivo: NADA_A_MUDAR, dados: {} });
    expect(temEscolha({})).toBe(false);
    expect(temEscolha({ faturamentoAutomatico: false, diaFaturamento: null })).toBe(false);
  });
  it("só o contrato suspenso entra", () => {
    for (const status of ["ATIVO", "ENCERRADO", "CANCELADO", "AGUARDANDO_ASSINATURA", "EM_RENOVACAO"]) expect(planoDaCobranca({ ...importado, status }, tudo)).toMatchObject({ motivo: SO_SUSPENSO, dados: {}, servico: false });
  });
  it("o vencimento escolhido na ficha e o serviço de cada item ficam", () => {
    const p = planoDaCobranca({ ...importado, tipoVencimento: "DIAS_APOS_FATURAMENTO", servicos: ["outro"] }, tudo);
    expect([p.dados.tipoVencimento, p.dados.diaFixoMes, p.servico]).toEqual([undefined, undefined, false]);
  });
  it("as etapas só ligam com o faturamento automático", () => {
    expect(planoDaCobranca(importado, { emitirNfseAuto: true, emitirBoletoAuto: true })).toMatchObject({ motivo: NADA_A_MUDAR });
    expect(planoDaCobranca({ ...importado, faturamentoAutomatico: true }, { emitirBoletoAuto: true }).dados).toEqual({ emitirBoletoAuto: true });
  });
  it("avisa o que ainda falta", () => {
    const auto = { faturamentoAutomatico: true, emitirNfseAuto: true };
    expect(planoDaCobranca({ ...importado, valorMensal: null }, auto).avisos).toEqual(["Sem valor: nada será cobrado.", "Sem dia da geração: a cobrança sai no dia do vencimento.", "Sem serviço do catálogo: a NFS-e fica pendente."]);
    expect(planoDaCobranca({ ...importado, diaVencimento: 5 }, { diaFaturamento: 20 }).avisos).toEqual(["A cobrança já sai vencida: o vencimento cai antes do dia da geração."]);
  });
  it("o pedido tem limite e só os campos conhecidos", () => {
    expect(cobrancaLoteSchema.safeParse({ ids: ["a"], diaFaturamento: 32 }).success).toBe(false);
    expect(cobrancaLoteSchema.safeParse({ ids: ["a"], valorMensal: 1 }).success).toBe(false);
    expect(cobrancaLoteSchema.safeParse({ ids: Array.from({ length: 101 }, (_, i) => `c${i}`) }).success).toBe(false);
    expect([textoResultadoCobranca(1, 0), textoResultadoCobranca(38, 1)]).toEqual(["1 contrato configurado.", "38 contratos configurados. 1 não mudou."]);
  });
});
