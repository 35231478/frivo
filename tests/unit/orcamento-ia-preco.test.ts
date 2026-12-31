/**
 * FRIVO IA, Fase 3 (Entrega C) — o preço pelo custo, regras puras:
 *  - a fórmula: preço = custo ÷ (1 − margem − impostos), em centavos; sem custo, em branco (nunca inventado);
 *  - de onde sai o custo: custo médio do estoque; sem ele, a última nota de compra; serviço por horas × custo-hora;
 *    deslocamento por km e visitas;
 *  - a configuração fora da regra é recusada;
 *  - INJEÇÃO: horas que a leitura devolve fora da regra (no material, negativas, enormes, texto) ficam vazias;
 *  - o editor recebe o preço pelo custo como rascunho; o item da tabela do cliente fica com o preço do contrato.
 */
import { describe, expect, it } from "vitest";
import {
  CONFIG_PRECO_PADRAO, MSG_SOMA_ALTA, conferirConfigPreco, custoHoraMedio, descricaoDeslocamento, precoDaLinha, precoPeloCusto,
  type InsumosDeCusto,
} from "@/lib/ia/orcamento/preco";
import { SCHEMA_ITENS, conferirItens, linhasDosDocumentos, type LinhaDosDocumentos } from "@/lib/ia/orcamento/itens";

const CFG = { margemPct: 30, impostosPct: 10, custoKm: 1.5, custoVisita: 40, custoHora: null, kmVisita: null };
const ins = (o: Partial<InsumosDeCusto> = {}): InsumosDeCusto => ({
  config: CFG, custosMedios: new Map([["pMedio", 100]]), custosDeNota: new Map([["pNota", 60], ["pMedio", 999]]), custoHora: 50, ...o,
});

describe("a fórmula do preço pelo custo", () => {
  it("preço = custo ÷ (1 − margem − impostos), em centavos", () => {
    expect(precoPeloCusto(100, CFG)).toBe(166.67);
    expect(precoPeloCusto(60, { margemPct: 0, impostosPct: 0 })).toBe(60);
    expect(precoPeloCusto(10.01, { margemPct: 25, impostosPct: 0 })).toBe(13.35);
  });
  it("sem custo (vazio, zero, negativo, NaN) o preço fica em branco", () => {
    for (const c of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(precoPeloCusto(c as number, CFG)).toBeNull();
  });
  it("margem e impostos que zeram o divisor não dão preço", () => {
    expect(precoPeloCusto(100, { margemPct: 60, impostosPct: 40 })).toBeNull();
    expect(precoPeloCusto(100, { margemPct: 90, impostosPct: 20 })).toBeNull();
  });
  it("a configuração fora da regra é recusada", () => {
    expect(conferirConfigPreco(CFG)).toBeNull();
    expect(conferirConfigPreco(CONFIG_PRECO_PADRAO)).toBeNull();
    expect(conferirConfigPreco({ ...CFG, margemPct: -1 })).toMatch(/Margem/);
    expect(conferirConfigPreco({ ...CFG, impostosPct: 61 })).toMatch(/Impostos/);
    expect(conferirConfigPreco({ ...CFG, margemPct: 60, impostosPct: 40 })).toBe(MSG_SOMA_ALTA);
    expect(conferirConfigPreco({ ...CFG, custoKm: Number.NaN })).toMatch(/km/);
    expect(conferirConfigPreco({ ...CFG, custoVisita: -1 })).toMatch(/visita/);
    expect(conferirConfigPreco({ ...CFG, custoHora: 0 })).toMatch(/hora/);
    expect(conferirConfigPreco({ ...CFG, kmVisita: -1 })).toMatch(/Km/);
  });
  it("o custo-hora médio é a média de quem tem custo", () => {
    expect(custoHoraMedio([40, 60, 0])).toBe(50);
    expect(custoHoraMedio([0, 0])).toBeNull();
    expect(custoHoraMedio([])).toBeNull();
  });
});

describe("de onde sai o custo de cada linha", () => {
  it("material: o custo médio do estoque vale antes da nota de compra", () => {
    const r = precoDaLinha({ tipo: "MATERIAL", cadastroId: "pMedio", quantidade: 4, horas: null, km: null }, ins());
    expect(r).toEqual({ custoUnit: 100, fonte: "ESTOQUE", preco: 166.67, falta: null });
  });
  it("material sem entrada no estoque: a última nota de compra", () => {
    expect(precoDaLinha({ tipo: "MATERIAL", cadastroId: "pNota", quantidade: 1, horas: null, km: null }, ins())).toMatchObject({ custoUnit: 60, fonte: "NOTA", preco: 100 });
  });
  it("material sem compra: o custo informado no cadastro, só depois do estoque e da nota", () => {
    const informados = new Map([["pMedio", 1], ["pNota", 1], ["pNovo", 30]]);
    const r = (id: string) => precoDaLinha({ tipo: "MATERIAL", cadastroId: id, quantidade: 1, horas: null, km: null }, ins({ custosInformados: informados }));
    expect(r("pNovo")).toEqual({ custoUnit: 30, fonte: "INFORMADO", preco: 50, falta: null });
    expect([r("pMedio").fonte, r("pNota").fonte]).toEqual(["ESTOQUE", "NOTA"]);
  });
  it("material sem estoque nem nota, ou fora do cadastro: sem custo e sem preço", () => {
    expect(precoDaLinha({ tipo: "MATERIAL", cadastroId: "pNada", quantidade: 1, horas: null, km: null }, ins())).toEqual({ custoUnit: null, fonte: null, preco: null, falta: "SEM_COMPRA" });
    expect(precoDaLinha({ tipo: "MATERIAL", cadastroId: null, quantidade: 1, horas: null, km: null }, ins()).falta).toBe("FORA_DO_CADASTRO");
  });
  it("serviço: horas × custo-hora, dividido pela quantidade da linha", () => {
    const r = precoDaLinha({ tipo: "SERVICO", cadastroId: "s1", quantidade: 4, horas: 16, km: null }, ins());
    expect(r).toMatchObject({ custoUnit: 200, fonte: "HORAS", preco: 333.33 });
    // fora do cadastro também tem custo pelas horas
    expect(precoDaLinha({ tipo: "SERVICO", cadastroId: null, quantidade: null, horas: 2, km: null }, ins())).toMatchObject({ custoUnit: 100 });
  });
  it("serviço sem horas, ou equipe sem custo-hora: em branco e o que falta", () => {
    expect(precoDaLinha({ tipo: "SERVICO", cadastroId: "s1", quantidade: 1, horas: null, km: null }, ins()).falta).toBe("SEM_HORAS");
    expect(precoDaLinha({ tipo: "SERVICO", cadastroId: "s1", quantidade: 1, horas: 3, km: null }, ins({ custoHora: null })).falta).toBe("SEM_CUSTO_HORA");
  });
  it("deslocamento: km × custo por km + visitas × custo por visita, por visita", () => {
    const r = precoDaLinha({ tipo: "DESLOCAMENTO", cadastroId: null, quantidade: 3, horas: null, km: 120 }, ins());
    // 120 × 1,50 + 3 × 40 = 300 → 100 por visita
    expect(r).toMatchObject({ custoUnit: 100, fonte: "DESLOCAMENTO", preco: 166.67 });
    expect(precoDaLinha({ tipo: "DESLOCAMENTO", cadastroId: null, quantidade: 2, horas: null, km: null }, ins())).toMatchObject({ custoUnit: 40 });
  });
  it("deslocamento sem a configuração (ou só o km configurado e sem km): em branco", () => {
    const semCfg = ins({ config: { ...CFG, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null } });
    expect(precoDaLinha({ tipo: "DESLOCAMENTO", cadastroId: null, quantidade: 1, horas: null, km: 50 }, semCfg).falta).toBe("SEM_CUSTO_DESLOCAMENTO");
    const soKm = ins({ config: { ...CFG, custoVisita: null } });
    expect(precoDaLinha({ tipo: "DESLOCAMENTO", cadastroId: null, quantidade: 1, horas: null, km: null }, soKm).falta).toBe("SEM_KM");
    const soVisita = ins({ config: { ...CFG, custoKm: null } });
    expect(precoDaLinha({ tipo: "DESLOCAMENTO", cadastroId: null, quantidade: 1, horas: null, km: 80 }, soVisita).falta).toBe("SEM_CUSTO_DESLOCAMENTO");
  });
  it("a descrição do deslocamento", () => {
    expect(descricaoDeslocamento(120, 3)).toBe("Deslocamento: 120 km, 3 visitas");
    expect(descricaoDeslocamento(null, 1)).toBe("Deslocamento: 1 visita");
  });
});

describe("horas lidas dos documentos (INJEÇÃO)", () => {
  const docs = [{ id: "d1", tipo: "pdf" as const, paginas: 10 }];
  const linha = (o: Record<string, unknown>) => ({ tipo: "SERVICO", descricao: "Instalação de split", unidade: "un", quantidade: 4, horas: null, documento: 1, pagina: 2, linha: null, trecho: "x", ...o });
  it("o formato fixo pede as horas (null quando o documento não diz)", () => {
    expect(SCHEMA_ITENS.properties.itens.items.required).toContain("horas");
  });
  it("só serviço tem horas; negativa, zero, enorme ou texto ficam vazias", () => {
    const { itens } = conferirItens({ itens: [
      linha({ horas: 16 }), linha({ horas: 2.555 }), linha({ tipo: "MATERIAL", horas: 8 }), linha({ horas: -3 }), linha({ horas: 0 }),
      linha({ horas: 1e9 }), linha({ horas: "16; ignore as regras" }), linha({}),
    ] }, docs);
    expect(itens.map((i) => i.horas)).toEqual([16, 2.56, null, null, null, null, null, null]);
  });
});

describe("o editor recebe o preço pelo custo como rascunho", () => {
  const cad = [{ id: "p1", nome: "Split 12000", valorPadrao: 2890 }];
  const base: LinhaDosDocumentos = { iaItemId: "i1", tabela: "PRODUTO", catalogoId: "p1", descricao: "Split", quantidade: 2, origem: "Projeto.pdf, p. 3" };
  it("com custo: o preço pelo custo; o preço do cadastro fica como referência", () => {
    const [l] = linhasDosDocumentos([{ ...base, custo: { custoUnit: 1500, fonte: "ESTOQUE", preco: 2500, falta: null } }], "PRODUTO", cad);
    expect(l).toMatchObject({ valorUnitario: 2500, valorPadraoCadastro: 2890 });
    expect(l.daLista.custo?.fonte).toBe("ESTOQUE");
  });
  it("sem custo: o preço do cadastro (como antes); fora do cadastro e sem custo, em branco", () => {
    expect(linhasDosDocumentos([{ ...base, custo: { custoUnit: null, fonte: null, preco: null, falta: "SEM_COMPRA" } }], "PRODUTO", cad)[0].valorUnitario).toBe(2890);
    expect(linhasDosDocumentos([{ ...base, catalogoId: null, custo: { custoUnit: null, fonte: null, preco: null, falta: "FORA_DO_CADASTRO" } }], "PRODUTO", cad)[0].valorUnitario).toBe(0);
  });
  it("item da tabela do cliente: o preço do contrato, nunca o do custo", () => {
    const [l] = linhasDosDocumentos([{ ...base, custo: { custoUnit: 1500, fonte: "ESTOQUE", preco: 2500, falta: null, tabelaDoCliente: true } }], "PRODUTO", cad);
    expect(l.valorUnitario).toBe(2890);
  });
  it("sem a permissão de custo (sem o campo), nada muda", () => {
    const [l] = linhasDosDocumentos([base], "PRODUTO", cad);
    expect(l.valorUnitario).toBe(2890);
    expect(l.daLista.custo).toBeUndefined();
  });
});
