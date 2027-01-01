/**
 * Formação de preço do serviço, regras puras: a conta aberta fecha no centavo; custo que falta deixa o preço em branco e
 * diz o que falta; peça cobrada à parte fica fora; visitas em branco = 1 e zero tira o deslocamento.
 */
import { describe, expect, it } from "vitest";
import { custoDaVisita, formarPreco, margemDoPreco, type EntradaDoPreco } from "@/lib/servicos/formacao-preco";
import type { MaterialEfetivo } from "@/lib/estoque/composicao";

const material = (id: string, quantidade: number, o: Partial<MaterialEfetivo> = {}): MaterialEfetivo => ({
  produtoId: id, nome: `Produto ${id}`, unidade: "un", quantidade, comportamento: "INCLUSO_NO_SERVICO", origem: { tipo: "solto" }, inativo: false, ...o,
});
const CONFIG = { margemPct: 30, impostosPct: 10, custoKm: 1.5, custoVisita: 20, custoHora: null, kmVisita: 20 };
const entrada = (o: Partial<EntradaDoPreco> = {}): EntradaDoPreco => ({
  horas: 3, pessoas: 2, visitas: null, materiais: [material("a", 2), material("b", 1.5)], custos: new Map([["a", 10], ["b", 4]]), config: CONFIG, custoHora: 38, ...o,
});
const linha = (r: ReturnType<typeof formarPreco>, chave: string) => r.linhas.find((l) => l.chave === chave)!;
const limpo = (t: string) => t.replace(/\s/g, " ");

describe("formação de preço", () => {
  it("soma hora, materiais e deslocamento; impostos e margem saem do preço, e a conta fecha no centavo", () => {
    const r = formarPreco(entrada());
    expect(r.linhas.map((l) => l.valor)).toEqual([228, 26, 50]);
    expect(r.custo).toBe(304);
    expect(r.preco).toBe(506.67);
    expect(r.impostos).toBe(50.67);
    expect(Math.round((r.custo! + r.impostos! + r.margem!) * 100)).toBe(50667);
    expect(limpo(linha(r, "HORA").conta)).toBe("3 h × 2 pessoas × R$ 38,00");
    expect(limpo(linha(r, "DESLOCAMENTO").conta)).toBe("1 visita × (R$ 20,00 + 20 km × R$ 1,50)");
    expect(r.faltas).toEqual([]);
  });
  it("a conta é de UMA unidade: a quantidade vendida multiplica na linha do orçamento, nunca aqui", () => {
    // Metro adicional: em cada metro, 1 m de tubo (12,00), 0,2 de fita (10,00) e 0,5 de presilha cobrada à parte
    const metro = formarPreco(entrada({
      horas: 0.5, pessoas: 1, visitas: 0, custos: new Map([["tubo", 12], ["fita", 10], ["presilha", 4]]),
      materiais: [material("tubo", 1), material("fita", 0.2), material("presilha", 0.5, { comportamento: "VENDA_A_PARTE" })],
    }));
    expect(metro.linhas.map((l) => l.valor)).toEqual([19, 14, 0]);
    expect([metro.custo, metro.preco, metro.aParte]).toEqual([33, 55, 1]);
    // Cinco metros vendidos: 5 × 55,00 na linha cobre o material de cinco metros (5 × 14,00), uma vez só
    const vendidos = 5, materialDaLinha = vendidos * (1 * 12 + 0.2 * 10);
    expect(linha(metro, "MATERIAIS").valor! * vendidos).toBe(materialDaLinha);
    expect(margemDoPreco(vendidos * metro.preco!, vendidos * metro.custo!, CONFIG.impostosPct)).toBe(CONFIG.margemPct);
  });
  it("empresa sem nenhum custo: preço em branco e a lista do que falta, sem inventar valor", () => {
    const r = formarPreco(entrada({ custos: new Map(), custoHora: null, config: { margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null } }));
    expect([r.custo, r.preco, r.impostos, r.margem]).toEqual([null, null, null, null]);
    expect(r.semCusto.map((p) => p.id)).toEqual(["a", "b"]);
    expect(r.faltas).toEqual([
      { onde: "EMPRESA", texto: "Custo da hora por pessoa" }, { onde: "PRODUTO", texto: "Produto a" }, { onde: "PRODUTO", texto: "Produto b" },
      { onde: "EMPRESA", texto: "Custo por visita ou por km" }, { onde: "EMPRESA", texto: "Margem padrão" },
    ]);
  });
  it("cada custo que falta, sozinho, deixa o preço em branco", () => {
    for (const o of [
      { horas: null }, { custoHora: null }, { custos: new Map([["a", 10]]) }, { config: { ...CONFIG, custoKm: null, custoVisita: null } },
      { config: { ...CONFIG, kmVisita: null } }, { config: { ...CONFIG, margemPct: 0 } },
    ] as Partial<EntradaDoPreco>[]) {
      const r = formarPreco(entrada(o));
      expect(r.preco, JSON.stringify(o)).toBeNull();
      expect(r.faltas, JSON.stringify(o)).toHaveLength(1);
    }
  });
  it("custo zero ou negativo de produto conta como sem custo", () => {
    for (const c of [0, -3]) expect(formarPreco(entrada({ custos: new Map([["a", 10], ["b", c]]) })).faltas).toEqual([{ onde: "PRODUTO", texto: "Produto b" }]);
  });
  it("peça cobrada à parte fica fora da conta e não precisa de custo", () => {
    const r = formarPreco(entrada({ materiais: [material("a", 2), material("peca", 1, { comportamento: "VENDA_A_PARTE" })] }));
    expect(linha(r, "MATERIAIS").valor).toBe(20);
    expect(r.aParte).toBe(1);
    expect(r.preco).toBe(496.67);
  });
  it("visitas: em branco conta 1; fração divide; zero tira o deslocamento mesmo sem configuração", () => {
    expect(linha(formarPreco(entrada({ visitas: 0.25 })), "DESLOCAMENTO").valor).toBe(12.5);
    const r = formarPreco(entrada({ visitas: 0, config: { ...CONFIG, custoKm: null, custoVisita: null } }));
    expect(linha(r, "DESLOCAMENTO")).toMatchObject({ valor: 0, conta: "Fora do preço" });
    expect(r.preco).toBe(423.33);
  });
  it("pessoas em branco conta 1; sem material, a linha dos materiais é zero", () => {
    const r = formarPreco(entrada({ pessoas: null, materiais: [] }));
    expect(linha(r, "HORA").valor).toBe(114);
    expect(linha(r, "MATERIAIS")).toMatchObject({ valor: 0, conta: "Nenhum material incluso" });
  });
  it("custo da visita: só o fixo, só o km, os dois, ou nada", () => {
    expect(custoDaVisita({ ...CONFIG, custoKm: null, kmVisita: null })).toBe(20);
    expect(custoDaVisita({ ...CONFIG, custoVisita: null })).toBe(30);
    expect(custoDaVisita(CONFIG)).toBe(50);
    expect(custoDaVisita({ ...CONFIG, custoKm: null, custoVisita: null })).toBeNull();
    // Zero digitado é resposta: a empresa não tem esse custo
    expect(custoDaVisita({ ...CONFIG, custoKm: null, custoVisita: 0 })).toBe(0);
  });
  it("a margem do preço já cadastrado, com os custos de hoje", () => {
    expect(margemDoPreco(506.67, 304, 10)).toBe(30);
    expect(margemDoPreco(300, 304, 10)).toBe(-11.3);
    expect(margemDoPreco(null, 304, 10)).toBeNull();
    expect(margemDoPreco(500, null, 10)).toBeNull();
  });
});
