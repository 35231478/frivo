/**
 * Frente F (item 1): a regra pura da tabela de preço que vale — vigência, rascunho, regra automática (% sobre o
 * catálogo) e os textos da tela (lib/precos/tabela-vigente). Sem banco.
 */
import { describe, expect, it } from "vitest";
import {
  avisoTabelaNaoVale, diaIso, erroVigencia, hojeBrasilia, motivoNaoVale, precoNaTabela, precoPelaRegra, regraDaTabela,
  regraValePara, situacaoDaTabela, tabelaVale, textoDaRegra, situacaoCurtaDaTabela, whereSituacaoTabela, whereTipoTabela, metodoDeAjuste,
} from "@/lib/precos/tabela-vigente";
import { CADASTROS, whereCadastro } from "@/lib/cadastros/registro";
import { camposRegraVigencia, erroRegraVigencia, regraVigenciaDoItem } from "@/components/cadastros/editores/regra-vigencia-tabela";

describe("vigência e rascunho", () => {
  const base = { ativo: true, rascunho: false, vigenciaInicio: "2027-01-01", vigenciaFim: "2027-12-31" };

  it("vale dentro da vigência, nos dois dias das pontas (datas inclusivas)", () => {
    expect(tabelaVale(base, "2027-01-01")).toBe(true);
    expect(tabelaVale(base, "2027-06-15")).toBe(true);
    expect(tabelaVale(base, "2027-12-31")).toBe(true);
  });

  it("fora da vigência não vale e diz por quê", () => {
    expect(motivoNaoVale(base, "2026-12-31")).toBe("ANTES_DA_VIGENCIA");
    expect(motivoNaoVale(base, "2028-01-01")).toBe("VIGENCIA_ENCERRADA");
  });

  it("sem datas vale sempre; inativa e rascunho não valem (inativa primeiro)", () => {
    expect(tabelaVale({ ativo: true }, "2000-01-01")).toBe(true);
    expect(motivoNaoVale({ ativo: true, rascunho: true }, "2027-01-01")).toBe("RASCUNHO");
    expect(motivoNaoVale({ ativo: false, rascunho: true }, "2027-01-01")).toBe("INATIVA");
  });

  it("a data gravada (Date da coluna DATE, meia-noite UTC) vira o mesmo dia", () => {
    expect(diaIso(new Date("2027-03-05T00:00:00.000Z"))).toBe("2027-03-05");
    expect(diaIso("2027-03-05T00:00:00.000Z")).toBe("2027-03-05");
    expect(diaIso(null)).toBeNull();
  });

  it("o dia de hoje é o de Brasília: 01h UTC ainda é o dia anterior", () => {
    expect(hojeBrasilia(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31");
    expect(hojeBrasilia(new Date("2027-01-01T04:00:00Z"))).toBe("2027-01-01");
  });

  it("aviso e situação na lista", () => {
    expect(avisoTabelaNaoVale("Hospital", "VIGENCIA_ENCERRADA", base)).toBe("A tabela “Hospital” valeu até 31/12/2027: valem os preços padrão do catálogo.");
    expect(avisoTabelaNaoVale("Hospital", "ANTES_DA_VIGENCIA", base)).toBe("A tabela “Hospital” só vale a partir de 01/01/2027: valem os preços padrão do catálogo.");
    expect(avisoTabelaNaoVale("Hospital", "RASCUNHO", base)).toContain("está em rascunho");
    expect(situacaoDaTabela(base, "2027-05-01")).toEqual({ rotulo: "Vigente até 31/12/2027", tom: "ok" });
    expect(situacaoDaTabela({ ativo: true }, "2027-05-01").rotulo).toBe("Vigente");
    expect(situacaoDaTabela({ ...base, rascunho: true }, "2027-05-01").rotulo).toBe("Rascunho");
    expect(situacaoDaTabela(base, "2028-02-01").rotulo).toBe("Encerrada em 31/12/2027");
  });

  it("fim antes do início é erro", () => {
    expect(erroVigencia("2027-05-01", "2027-04-30")).toMatch(/fim da vigência/);
    expect(erroVigencia("2027-05-01", "2027-05-01")).toBeNull();
    expect(erroVigencia(null, "2027-05-01")).toBeNull();
  });
});

describe("regra automática", () => {
  it("−20% sobre o catálogo, em centavos; nunca negativo", () => {
    expect(precoPelaRegra(100, -20)).toBe(80);
    expect(precoPelaRegra(33.33, -20)).toBe(26.66);
    expect(precoPelaRegra(10.005, 0)).toBe(10.01);
    expect(precoPelaRegra(50, 10)).toBe(55);
    expect(precoPelaRegra(50, -100)).toBe(0);
  });

  it("vale para serviços e produtos, só serviços ou só produtos", () => {
    expect(regraValePara("TODOS", "PRODUTO")).toBe(true);
    expect(regraValePara(null, "SERVICO")).toBe(true);
    expect(regraValePara("SERVICOS", "SERVICO")).toBe(true);
    expect(regraValePara("SERVICOS", "PRODUTO")).toBe(false);
    expect(regraValePara("PRODUTOS", "SERVICO")).toBe(false);
  });

  it("lê a regra gravada (Decimal vem como texto); zero ou vazio = sem regra", () => {
    expect(regraDaTabela({ regraPercentual: "-20.00", regraAplicaEm: "SERVICOS" })).toEqual({ percentual: -20, aplicaEm: "SERVICOS" });
    expect(regraDaTabela({ regraPercentual: "5", regraAplicaEm: null })).toEqual({ percentual: 5, aplicaEm: "TODOS" });
    expect(regraDaTabela({ regraPercentual: "0" })).toBeNull();
    expect(regraDaTabela({ regraPercentual: null })).toBeNull();
    expect(textoDaRegra({ percentual: -20, aplicaEm: "TODOS" })).toBe("20% de desconto em serviços e produtos");
    expect(textoDaRegra({ percentual: 7.5, aplicaEm: "PRODUTOS" })).toBe("7,5% acima em produtos");
  });

  it("a linha do item na tabela ganha da regra; sem linha, a regra; fora do alcance da regra, o catálogo", () => {
    const regra = { percentual: -20, aplicaEm: "SERVICOS" as const };
    expect(precoNaTabela({ tipo: "SERVICO", valorCatalogo: 500 }, { valorFinal: "420", tipoPreco: "VALOR_FIXO" }, regra))
      .toEqual({ valorFinal: 420, tipoPreco: "VALOR_FIXO", descontoPercent: null });
    expect(precoNaTabela({ tipo: "SERVICO", valorCatalogo: 500 }, null, regra)).toEqual({ valorFinal: 400, tipoPreco: "REGRA", descontoPercent: 20 });
    expect(precoNaTabela({ tipo: "PRODUTO", valorCatalogo: 50 }, null, regra)).toBeNull();
    expect(precoNaTabela({ tipo: "PRODUTO", valorCatalogo: 50 }, null, null)).toBeNull();
  });
});

describe("editor: regra e vigência ida e volta", () => {
  it("desconto de 20% vira −20; acréscimo vira positivo; sem sentido, sem regra", () => {
    const base = { percentual: "20", aplicaEm: "PRODUTOS" as const, inicio: "2027-01-01", fim: "" };
    expect(camposRegraVigencia({ ...base, sentido: "DESCONTO" })).toEqual({ regraPercentual: -20, regraValor: null, regraAplicaEm: "PRODUTOS", regraArredondamento: null, vigenciaInicio: "2027-01-01", vigenciaFim: null });
    expect(camposRegraVigencia({ ...base, sentido: "ACRESCIMO" }).regraPercentual).toBe(20);
    expect(camposRegraVigencia({ ...base, sentido: "" })).toMatchObject({ regraPercentual: null, regraAplicaEm: null });
  });

  it("do registro gravado para a edição", () => {
    expect(regraVigenciaDoItem({ regraPercentual: "-15.50", regraAplicaEm: "SERVICOS", vigenciaInicio: "2027-02-01T00:00:00.000Z", vigenciaFim: null }))
      .toEqual({ sentido: "DESCONTO", percentual: "15.5", aplicaEm: "SERVICOS", inicio: "2027-02-01", fim: "" });
    expect(regraVigenciaDoItem({ regraPercentual: null }).sentido).toBe("");
  });

  it("erros antes de mandar", () => {
    const ok = { sentido: "DESCONTO" as const, percentual: "20", aplicaEm: "TODOS" as const, inicio: "", fim: "" };
    expect(erroRegraVigencia(ok)).toBeNull();
    expect(erroRegraVigencia({ ...ok, percentual: "" })).toMatch(/percentual/);
    expect(erroRegraVigencia({ ...ok, percentual: "120" })).toMatch(/até 100%/);
    expect(erroRegraVigencia({ ...ok, inicio: "2027-05-02", fim: "2027-05-01" })).toMatch(/fim da vigência/);
  });
});

describe("lista: situação curta, método de ajuste e filtro Situação", () => {
  const base = { ativo: true, rascunho: false, vigenciaInicio: "2027-01-01", vigenciaFim: "2027-12-31" };
  it("uma palavra por situação (a data vai na coluna Término)", () => {
    expect(situacaoCurtaDaTabela(base, "2027-05-01")).toBe("VIGENTE");
    expect(situacaoCurtaDaTabela(base, "2026-12-31")).toBe("AGENDADA");
    expect(situacaoCurtaDaTabela(base, "2028-01-01")).toBe("VENCIDA");
    expect(situacaoCurtaDaTabela({ ...base, rascunho: true }, "2027-05-01")).toBe("RASCUNHO");
    expect(situacaoCurtaDaTabela({ ...base, ativo: false, rascunho: true }, "2027-05-01")).toBe("INATIVA");
  });
  it("método de ajuste: Manual sem regra; com regra, o sinal, o percentual e onde vale", () => {
    expect(metodoDeAjuste(null)).toBe("Manual");
    expect(metodoDeAjuste({ percentual: -20, aplicaEm: "TODOS" })).toBe("−20% em serviços e produtos");
    expect(metodoDeAjuste({ percentual: 7.5, aplicaEm: "PRODUTOS" })).toBe("+7,5% em produtos");
  });
  it("where de cada opção, no dia dado; opção desconhecida não filtra", () => {
    const hoje = new Date("2027-05-01T00:00:00.000Z");
    expect(whereSituacaoTabela("rascunhos", "2027-05-01")).toEqual({ rascunho: true });
    expect(whereSituacaoTabela("agendadas", "2027-05-01")).toEqual({ rascunho: false, vigenciaInicio: { gt: hoje } });
    expect(whereSituacaoTabela("vencidas", "2027-05-01")).toEqual({ rascunho: false, vigenciaFim: { lt: hoje } });
    expect(whereSituacaoTabela("x", "2027-05-01")).toEqual({});
  });
  it("whereCadastro: o filtro calculado entra num AND; valor fora das opções é ignorado", () => {
    const def = CADASTROS["tabelas-preco"];
    expect(whereCadastro(def, "e1", { ativo: "sim", filtros: { tipo: "ambos" } })).toEqual({ empresaId: "e1", ativo: true, AND: [whereTipoTabela("ambos")] });
    expect(whereCadastro(def, "e1", { ativo: "sim", filtros: { tipo: "ambos; drop" } })).toEqual({ empresaId: "e1", ativo: true });
  });
});
