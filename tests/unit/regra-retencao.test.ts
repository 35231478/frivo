/**
 * 17/12, item 3: regra automática de retenção pelo regime do cliente (limites do Conta Azul). O "reter" do serviço
 * continua valendo como exceção manual.
 */
import { describe, expect, it } from "vitest";
import {
  combinarRetencoes, lerRegra, REGRA_PADRAO, regimeDoCliente, retencoesAutomaticas, sugestaoComRegra, validarRegra, type RegraRetencao,
} from "@/lib/financeiro/regra-retencao";
import { retencoesDosServicos } from "@/lib/financeiro/retencoes";
import { aliquotasSugeridasAvulsa, avisoRegraDesligada, sugestaoAvulsaComRegra } from "@/lib/financeiro/retencao-avulsa";

const LIGADA: RegraRetencao = { ...REGRA_PADRAO, ativa: true };
const auto = (base: number, regime: Parameters<typeof retencoesAutomaticas>[1], regra = LIGADA, servico = {}) => retencoesAutomaticas(base, regime, regra, servico).retencoes;

describe("regime do cliente", () => {
  it("órgão público › Simples › regime normal", () => {
    expect(regimeDoCliente({ optanteSimples: true, orgaoPublico: true })).toBe("ORGAO_PUBLICO");
    expect(regimeDoCliente({ optanteSimples: true })).toBe("SIMPLES");
    expect(regimeDoCliente({ optanteSimples: null })).toBe("NORMAL");
    expect(regimeDoCliente(null)).toBe("NORMAL");
  });
});

describe("pessoa física e estrangeiro não retêm", () => {
  const sempre = { ...REGRA_PADRAO, ativa: true, csrf: { modo: "SEMPRE" as const, limite: 0 }, irrf: { modo: "SEMPRE" as const, limite: 0 } };
  it("nem pela regra, nem pela marca do serviço; a empresa sem tipo gravado segue como antes", () => {
    expect(regimeDoCliente({ tipoPessoa: "FISICA", optanteSimples: false })).toBe("NAO_RETEM");
    expect(regimeDoCliente({ tipoPessoa: "ESTRANGEIRA", orgaoPublico: true })).toBe("NAO_RETEM");
    expect(regimeDoCliente({ tipoPessoa: "JURIDICA" })).toBe("NORMAL");
    expect(regimeDoCliente({})).toBe("NORMAL");
    expect(retencoesAutomaticas(5000, "NAO_RETEM", sempre)).toEqual({ retencoes: {}, motivos: ["Pessoa física e estrangeiro não retêm imposto na fonte."] });
    expect(sugestaoComRegra({ retencoes: { iss: 5, ir: 1.5 }, aliquotas: { iss: 5, ir: 1.5 } }, 5000, "NAO_RETEM", REGRA_PADRAO)).toMatchObject({ retencoes: {}, aliquotas: { iss: 5, ir: 1.5 }, automaticas: {} });
  });
});

describe("limites do Conta Azul", () => {
  it("desligada (o padrão de quem já usa): nada", () => {
    expect(REGRA_PADRAO.ativa).toBe(false);
    expect(auto(100_000, "NORMAL", REGRA_PADRAO)).toEqual({});
  });

  it("PIS/COFINS/CSLL só com a nota acima de R$ 215,05 (até ela, nada)", () => {
    expect(auto(215.05, "NORMAL")).toEqual({});
    expect(auto(215.06, "NORMAL")).toEqual({ pis: 0.65, cofins: 3, csll: 1 });
  });

  it("IRRF só quando o imposto passa de R$ 10,00 (1,5%: R$ 10,00 numa nota de R$ 666,67 não retém)", () => {
    expect(auto(666.67, "NORMAL").ir).toBeUndefined();
    expect(auto(667.34, "NORMAL").ir).toBe(1.5); // 10,01
  });

  it("cliente do Simples: sem PIS/COFINS/CSLL; o IRRF segue a regra", () => {
    expect(auto(5000, "SIMPLES")).toEqual({ ir: 1.5 });
    expect(retencoesAutomaticas(5000, "SIMPLES", LIGADA).motivos[0]).toBe("Cliente do Simples: sem PIS, COFINS e CSLL.");
  });

  it("órgão público: IRRF de 4,80% (passa de R$ 10,00 a partir de R$ 208,44)", () => {
    expect(auto(5000, "ORGAO_PUBLICO")).toEqual({ pis: 0.65, cofins: 3, csll: 1, ir: 4.8 });
    expect(auto(208.43, "ORGAO_PUBLICO").ir).toBeUndefined(); // R$ 10,00
    expect(auto(208.44, "ORGAO_PUBLICO").ir).toBe(4.8); // R$ 10,01
  });

  it("sempre e nunca", () => {
    const sempre = { ...LIGADA, csrf: { modo: "SEMPRE" as const, limite: 215.05 }, irrf: { modo: "SEMPRE" as const, limite: 10 } };
    expect(auto(50, "NORMAL", sempre)).toEqual({ pis: 0.65, cofins: 3, csll: 1, ir: 1.5 });
    const nunca = { ...LIGADA, csrf: { modo: "NUNCA" as const, limite: 0 }, irrf: { modo: "NUNCA" as const, limite: 0 } };
    expect(auto(50_000, "ORGAO_PUBLICO", nunca)).toEqual({});
  });

  it("a alíquota do serviço, quando ele tem, vale no lugar da regra (o IRRF de órgão público, não)", () => {
    expect(auto(5000, "NORMAL", LIGADA, { ir: 1, csll: 2 })).toEqual({ pis: 0.65, cofins: 3, csll: 2, ir: 1 });
    expect(auto(5000, "ORGAO_PUBLICO", LIGADA, { ir: 1 }).ir).toBe(4.8);
  });
});

describe("o \"reter\" do serviço é a exceção manual", () => {
  it("o que o serviço marca fica (mesmo abaixo do limite ou cliente do Simples); o resto vem da regra", () => {
    expect(combinarRetencoes({ iss: 5, pis: 0.65, ir: null }, { ir: 1.5, pis: 1, cofins: 3 })).toEqual({ iss: 5, pis: 0.65, ir: 1.5, cofins: 3 });
    const servico = { retPis: true, aliquotaPIS: 0.65, retCofins: true, aliquotaCOFINS: 3, retCsll: true, aliquotaCSLL: 1 };
    const s = sugestaoComRegra(retencoesDosServicos([{ valorTotal: 100, servico }], null), 100, "SIMPLES", LIGADA);
    expect([s.retencoes.pis, s.retencoes.cofins, s.retencoes.csll, s.retencoes.ir]).toEqual([0.65, 3, 1, null]);
  });

  it("sugestão: a regra pré-marca o que o serviço não marca e explica", () => {
    const s = sugestaoComRegra(retencoesDosServicos([{ valorTotal: 3000, servico: { issRetido: false } }], 5), 3000, "NORMAL", LIGADA);
    expect(s.retencoes).toMatchObject({ iss: null, ir: 1.5, pis: 0.65, cofins: 3, csll: 1 });
    expect(s.motivos).toEqual(["PIS, COFINS e CSLL: nota acima de R$ 215,05.", "IRRF: imposto de R$ 45,00, acima de R$ 10,00."]);
    expect(sugestaoComRegra(retencoesDosServicos([{ valorTotal: 3000, servico: {} }], 5), 3000, "NORMAL", REGRA_PADRAO).motivos).toEqual([]);
  });
});

describe("gravar a regra", () => {
  it("lê o vazio como o padrão (desligada) e valida o que chega da tela", () => {
    expect(lerRegra(null)).toEqual(REGRA_PADRAO);
    const v = validarRegra({ ativa: true, csrf: { modo: "SEMPRE", limite: "" }, irrf: { modo: "ACIMA_LIMITE", limite: "12,5" }, aliquotas: { ir: "1,2", irOrgaoPublico: "4,8" } });
    expect(v).toEqual({ ok: true, regra: { ...REGRA_PADRAO, ativa: true, csrf: { modo: "SEMPRE", limite: 215.05 }, irrf: { modo: "ACIMA_LIMITE", limite: 12.5 }, aliquotas: { ...REGRA_PADRAO.aliquotas, ir: 1.2 } } });
    expect(validarRegra({ csrf: { modo: "AS_VEZES" } })).toEqual({ ok: false, erro: "Escolha quando reter PIS/COFINS/CSLL." });
    expect(validarRegra({ irrf: { limite: "-1" } })).toEqual({ ok: false, erro: "Limite de IRRF inválido." });
    expect(validarRegra({ aliquotas: { pis: "0" } })).toEqual({ ok: false, erro: "Alíquota de PIS deve ser maior que 0 e até 100%." });
  });
});

describe("receita avulsa: a grade sugerida pela regra (17/12, item 3 + item 5)", () => {
  const regra = { ...REGRA_PADRAO, ativa: true };
  it("sem regra ligada ou sem o regime do cliente: as alíquotas usuais, nada marcado (como antes)", () => {
    const antes = { retencoes: {}, parciais: [], aliquotas: aliquotasSugeridasAvulsa(5), motivos: [] };
    expect(sugestaoAvulsaComRegra(1000, "NORMAL", null, 5)).toEqual(antes);
    expect(sugestaoAvulsaComRegra(1000, "NORMAL", REGRA_PADRAO, 5)).toEqual(antes);
    expect(sugestaoAvulsaComRegra(1000, null, regra, 5)).toEqual(antes);
  });
  it("regime normal, R$ 1.000: IR, PIS, COFINS e CSLL marcados com as alíquotas da regra; ISS e INSS só oferecidos", () => {
    const s = sugestaoAvulsaComRegra(1000, "NORMAL", { ...regra, aliquotas: { ...regra.aliquotas, ir: 1.2 } }, 5);
    expect(s.retencoes).toEqual({ ir: 1.2, pis: 0.65, cofins: 3, csll: 1 });
    expect(s.aliquotas).toEqual({ iss: 5, ir: 1.2, pis: 0.65, cofins: 3, csll: 1, inss: 11 });
    expect(s.motivos).toHaveLength(2);
  });
  it("órgão público: IRRF de órgão público (marcado e oferecido); Simples: só IRRF", () => {
    expect(sugestaoAvulsaComRegra(1000, "ORGAO_PUBLICO", regra, null).retencoes.ir).toBe(4.8);
    expect(sugestaoAvulsaComRegra(100, "ORGAO_PUBLICO", regra, null)).toMatchObject({ retencoes: {}, aliquotas: { ir: 4.8 } });
    expect(sugestaoAvulsaComRegra(1000, "SIMPLES", regra, null).retencoes).toEqual({ ir: 1.5 });
  });
  it("aviso com a chave desligada: lista o que a regra reteria", () => {
    expect(avisoRegraDesligada({ ir: 1.5, pis: 0.65, cofins: 3, csll: 1 })).toContain("retenção de IR, PIS, COFINS e CSLL nesta nota");
    expect(avisoRegraDesligada({ ir: 1.5 })).toContain("retenção de IR nesta nota");
    expect(avisoRegraDesligada({})).toBeNull();
  });
});
