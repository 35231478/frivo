/** Folha do mês, regras puras (lib/folha/mes): a situação sai da conta, as colunas, os totais, o mês que abre e o aviso */
import { describe, expect, it } from "vitest";
import { configPadrao, montarPrevia, type ContaDaFolha, type FotoDoColaborador, type LinhaDaFolha } from "@/lib/folha/financeiro";
import { aPagarDaLinha, colunasDaPessoa, mesDoAviso, mesQueAbre, situacaoDaLinha, temAGerar, totaisDoMes, vencimentoDoSalario } from "@/lib/folha/mes";

const config = configPadrao([{ id: "k", nome: "Salários", tipo: "DESPESA", ativo: true }], "SIMPLES_NACIONAL");
const foto = (extra: Partial<FotoDoColaborador> = {}): FotoDoColaborador => ({
  colaboradorId: "a", nome: "Ana", regime: "CLT", base: 2000, adicional: 0, horasExtras: 0, bonus: 0, descontos: 0, encargos: [],
  beneficios: { vt: 0, va: 0, plano: 0, outros: 0 }, custoTotal: 2000, ...extra,
});
const conta = (status: string, valor = 2000): ContaDaFolha => ({ id: "c", numero: "CP-1", valor, status, paga: status.startsWith("PAGO") });
const vale = (valor: number) => ({ id: "v", colaboradorId: "a", data: "2026-02-10", valor, competencia: "2026-02", meses: 1, descontos: [] });
const linha = (o: { conta?: ContaDaFolha; manuais?: ContaDaFolha[]; vale?: number } = {}): LinhaDaFolha =>
  montarPrevia({
    competencia: "2026-02", config, fotos: [foto()], ...(o.vale && { vales: [vale(o.vale)] }),
    ...(o.conta && { lancadas: [{ chave: "SALARIO:a", valorFolha: 2000, conta: o.conta }] }),
    ...(o.manuais && { manuais: o.manuais.map((m, i) => ({ ...m, id: `m${i}`, tecnicoId: "a", categoriaId: "k" })) }),
  }).linhas.find((l) => l.item === "SALARIO")!;

describe("situação: sai da conta a pagar", () => {
  it("a gerar, em aberto, pago parcial e pago", () => {
    expect(situacaoDaLinha(linha())).toBe("A_GERAR");
    expect(situacaoDaLinha(linha({ conta: conta("PENDENTE") }))).toBe("EM_ABERTO");
    expect(situacaoDaLinha(linha({ conta: conta("VENCIDO") }))).toBe("EM_ABERTO");
    expect(situacaoDaLinha(linha({ conta: conta("PAGO_PARCIAL") }))).toBe("PAGO_PARCIAL");
    expect(situacaoDaLinha(linha({ conta: conta("PAGO_TOTAL") }))).toBe("PAGO");
    expect(situacaoDaLinha(null)).toBeNull();
  });
  it("lançada à mão por inteiro segue as contas à mão; faltando completar, a gerar", () => {
    expect(situacaoDaLinha(linha({ manuais: [conta("PAGO_TOTAL")] }))).toBe("PAGO");
    expect(situacaoDaLinha(linha({ manuais: [conta("PENDENTE", 1000), conta("PAGO_TOTAL", 1000)] }))).toBe("PAGO_PARCIAL");
    expect(situacaoDaLinha(linha({ manuais: [conta("PAGO_TOTAL", 500)] }))).toBe("A_GERAR");
  });
  it("vale que cobre o salário inteiro: a gerar até o desconto ser gravado, depois pago", () => {
    const l = linha({ vale: 2500 });
    expect(aPagarDaLinha(l)).toBe(0);
    expect(situacaoDaLinha(l)).toBe("A_GERAR");
    expect(situacaoDaLinha(l, true)).toBe("PAGO");
    expect(temAGerar([l], new Set())).toBe(true);
    expect(temAGerar([l], new Set(["a"]))).toBe(false);
  });
});

describe("colunas e totais", () => {
  it("pró-labore é salário; assiduidade, hora extra e bônus são extras", () => {
    const fixos = [{ nome: "Pró-labore", valor: 5000, categoriaId: null }, { nome: "Assiduidade", valor: 150.1, categoriaId: null }];
    expect(colunasDaPessoa(foto({ base: 0, adicional: 100, horasExtras: 20.2, bonus: 30, descontos: 9, fixos }))).toEqual({ salario: 5100, extras: 200.3, descontos: 9 });
  });
  it("soma em centavos", () => expect(totaisDoMes([{ aPagar: 0.1 }, { aPagar: 0.2 }], [{ aPagar: 0.3 }])).toEqual({ pessoas: 0.3, contas: 0.3, total: 0.6 }));
});

describe("o mês que abre e o aviso", () => {
  const vence = vencimentoDoSalario("2026-02", config); // 5º dia útil de março
  it("o passado enquanto falta gerar e o salário não venceu; depois, o atual", () => {
    expect(vence).toBe("2026-03-06");
    expect(mesQueAbre({ atual: "2026-03", hoje: "2026-03-06", config, geradoAnterior: false })).toBe("2026-02");
    expect(mesQueAbre({ atual: "2026-03", hoje: "2026-03-07", config, geradoAnterior: false })).toBe("2026-03");
    expect(mesQueAbre({ atual: "2026-03", hoje: "2026-03-02", config, geradoAnterior: true })).toBe("2026-03");
  });
  it("avisa dentro dos dias da configuração; 0 dias, nunca", () => {
    const c = { ...config, diasAviso: 3 };
    expect(mesDoAviso("2026-03", "2026-03-02", c)).toBeNull();
    expect(mesDoAviso("2026-03", "2026-03-03", c)).toEqual({ competencia: "2026-02", vencimento: vence, dias: 3 });
    expect(mesDoAviso("2026-03", vence, c)).toMatchObject({ dias: 0 });
    expect(mesDoAviso("2026-03", "2026-03-07", c)).toBeNull();
    expect(mesDoAviso("2026-03", vence, { ...config, diasAviso: 0 })).toBeNull();
  });
});
