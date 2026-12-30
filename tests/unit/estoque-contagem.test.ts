/**
 * ESTOQUE-CONTAGEM (parte 1) — as regras puras: a fila do celular, a busca, o próximo a contar, a conta da conferência,
 * a hora da contagem e a operação nova do razão. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { confirmar, enfileirar, filtrarItens, itemDoCodigo, lerQuantidade, loteDaFila, ordemDeContar, progresso, proximoAContar, quantidadeVista, type ItemParaContar } from "@/lib/estoque/contagem-fila";
import { abrirContagemSchema, comHoraAcertada, diferencaDoItem, horaDaContagem, registrarContagemSchema, resumoConferencia, rotuloLocal, valorDaDiferenca } from "@/lib/estoque/contagem";
import { calcularMovimento } from "@/lib/estoque/regras";
import { PERMISSOES_DE_CAMPO, destinoModoTecnico, ehTecnicoPuro } from "@/lib/tecnico/modo";
import { montarPermissoes, moduloDaRota } from "@/lib/permissoes";

const item = (produtoId: string, nome: string, extra: Partial<ItemParaContar> = {}): ItemParaContar => ({ produtoId, nome, codigo: null, gtin: null, unidade: "un", quantidade: null, ...extra });
const ITENS = [
  item("p1", "Capacitor 35uF", { codigo: 12 }),
  item("p2", "Gás R-410A", { unidade: "kg", quantidade: 3 }),
  item("p3", "Tubo de cobre 1/4", { unidade: "kg", gtin: "7891234567895" }),
];

describe("a fila do celular", () => {
  it("recontar o mesmo produto substitui; confirmar só tira o que não foi contado de novo", () => {
    let f = enfileirar({}, { produtoId: "p1", quantidade: 4, contadoEm: "2027-01-01T10:00:00.000Z" });
    f = enfileirar(f, { produtoId: "p3", quantidade: 1.5, contadoEm: "2027-01-01T10:01:00.000Z" });
    const lote = loteDaFila(f);
    expect(lote.map((l) => l.produtoId)).toEqual(["p1", "p3"]);
    // Enquanto o lote ia, o p1 foi recontado: ele fica na fila
    f = enfileirar(f, { produtoId: "p1", quantidade: 5, contadoEm: "2027-01-01T10:02:00.000Z" });
    expect(confirmar(f, lote)).toEqual({ p1: { produtoId: "p1", quantidade: 5, contadoEm: "2027-01-01T10:02:00.000Z" } });
  });

  it("a tela mostra o da fila (mais novo) ou o do servidor; progresso e o próximo não contado (dá a volta)", () => {
    const f = enfileirar({}, { produtoId: "p1", quantidade: 0, contadoEm: "x" });
    expect(quantidadeVista(ITENS[0], f)).toBe(0); // zero contado é contado
    expect(quantidadeVista(ITENS[1], f)).toBe(3);
    expect(progresso(ITENS, f)).toEqual({ contados: 2, total: 3, faltam: 1 });
    expect(proximoAContar(ITENS, f, "p1")?.produtoId).toBe("p3");
    expect(proximoAContar(ITENS, f, "p3")).toBeNull();
    expect(proximoAContar(ITENS, {}, "p3")?.produtoId).toBe("p1");
  });

  it("a ordem de contar: pelo lugar e pelo nome, com os números na ordem dos números; sem lugar, no fim", () => {
    const l = [item("a", "Cabo 10 mm", { onde: "A10" }), item("b", "Fita"), item("c", "Cabo 10 mm", { onde: "A2" }), item("d", "Cabo 2,5 mm", { onde: "A2" }), item("e", "Abraçadeira", { onde: null })];
    expect([...l].sort(ordemDeContar).map((i) => i.produtoId)).toEqual(["d", "c", "a", "e", "b"]);
  });

  it("busca sem acento por palavras, pelo código e pelo código de barras", () => {
    expect(filtrarItens(ITENS, "gas r410").map((i) => i.produtoId)).toEqual([]);
    expect(filtrarItens(ITENS, "gás R-410").map((i) => i.produtoId)).toEqual(["p2"]);
    expect(filtrarItens(ITENS, "cobre tubo").map((i) => i.produtoId)).toEqual(["p3"]);
    expect(filtrarItens(ITENS, "12").map((i) => i.produtoId)).toEqual(["p1"]);
    expect(itemDoCodigo(ITENS, " 7891234567895 ")?.produtoId).toBe("p3");
    expect(itemDoCodigo(ITENS, "12")?.produtoId).toBe("p1");
    expect(itemDoCodigo(ITENS, "999")).toBeNull();
    // O SKU do cadastro: inteiro no leitor, um pedaço na busca, sem diferença de maiúsculas
    const comSku = [{ ...ITENS[0], produtoId: "sku", codigo: "CAP-35" }, ...ITENS];
    expect(itemDoCodigo(comSku, "cap-35")?.produtoId).toBe("sku");
    expect(filtrarItens(comSku, "ap-3").map((i) => i.produtoId)).toEqual(["sku"]);
  });

  it("a quantidade digitada: vírgula, milhar, até 3 casas, nunca negativa", () => {
    expect(lerQuantidade("2,5")).toBe(2.5);
    expect(lerQuantidade("1.234,5")).toBe(1234.5);
    expect(lerQuantidade("0")).toBe(0);
    expect(lerQuantidade("-1")).toBeNull();
    expect(lerQuantidade("1,2345")).toBeNull();
    expect(lerQuantidade("abc")).toBeNull();
    expect(lerQuantidade("")).toBeNull();
  });
});

describe("a conta da conferência", () => {
  it("diferença e valor (contas à mão): tubo 7,5 − 10 = −2,5 kg × R$ 50 = −R$ 125; capacitor 8 − 6 = +2 × R$ 20 = +R$ 40", () => {
    const tubo = { quantidade: 7.5, saldoSistema: 10, custoUnitario: 50 };
    const cap = { quantidade: 8, saldoSistema: 6, custoUnitario: 20 };
    const gas = { quantidade: 2, saldoSistema: 3, custoUnitario: null };
    const igual = { quantidade: 4, saldoSistema: 4, custoUnitario: 1 };
    const nao = { quantidade: null, saldoSistema: null, custoUnitario: 5 };
    expect([diferencaDoItem(tubo), valorDaDiferenca(tubo)]).toEqual([-2.5, -125]);
    expect([diferencaDoItem(gas), valorDaDiferenca(gas)]).toEqual([-1, null]);
    expect(diferencaDoItem(nao)).toBeNull();
    expect(resumoConferencia([tubo, cap, gas, igual, nao])).toEqual({
      contados: 4, naoContados: 1, iguais: 1, sobras: 1, faltas: 2, semCusto: 1, valorSobra: 40, valorFalta: -125, valorLiquido: -85,
    });
  });

  it("a hora da contagem: a do aparelho entre a abertura e agora; fora disso, agora", () => {
    const aberta = new Date("2027-01-01T08:00:00Z"), agora = new Date("2027-01-01T12:00:00Z");
    expect(horaDaContagem("2027-01-01T09:00:00Z", aberta, agora).toISOString()).toBe("2027-01-01T09:00:00.000Z");
    expect(horaDaContagem("2026-12-31T09:00:00Z", aberta, agora)).toBe(agora);
    expect(horaDaContagem("2027-01-02T09:00:00Z", aberta, agora)).toBe(agora);
    expect(horaDaContagem(undefined, aberta, agora)).toBe(agora);
  });

  it("com o relógio do celular errado, vale há quanto tempo foi contado", () => {
    const agora = new Date("2027-01-01T12:00:00Z");
    // contado há 2 horas, num celular 3 h atrasado e noutro um dia adiantado
    for (const [contadoEm, noAparelho] of [["2027-01-01T07:00:00Z", "2027-01-01T09:00:00Z"], ["2027-01-02T10:00:00Z", "2027-01-02T12:00:00Z"]]) {
      expect(comHoraAcertada([{ produtoId: "p", quantidade: 1, contadoEm }], noAparelho, agora)[0].contadoEm).toBe("2027-01-01T10:00:00.000Z");
    }
    const antigo = [{ produtoId: "p", quantidade: 1, contadoEm: "2027-01-01T10:00:00Z" }];
    expect(comHoraAcertada(antigo, undefined, agora)).toBe(antigo);
  });

  it("a diferença aprovada é lançada com sinal, como AJUSTE de inventário (não leva o saldo a um valor)", () => {
    expect(calcularMovimento("DIFERENCA_CONTAGEM", 15, -2.5)).toEqual({ tipo: "AJUSTE", origem: "INVENTARIO", delta: -2.5 });
    expect(calcularMovimento("DIFERENCA_CONTAGEM", 0, 2)).toEqual({ tipo: "AJUSTE", origem: "INVENTARIO", delta: 2 });
  });
});

describe("formulários, local e o app do técnico", () => {
  it("veículo exige o veículo; quantidade aceita vírgula; lote até 200", () => {
    expect(abrirContagemSchema.safeParse({ localTipo: "VEICULO", responsavelId: "u", descricao: "Geral" }).success).toBe(false);
    expect(abrirContagemSchema.safeParse({ localTipo: "VEICULO", veiculoId: "v", responsavelId: "u", descricao: "Geral" }).success).toBe(true);
    expect(registrarContagemSchema.parse({ itens: [{ produtoId: "p", quantidade: "2,5" }] }).itens[0].quantidade).toBe(2.5);
    expect(registrarContagemSchema.safeParse({ itens: [{ produtoId: "p", quantidade: -1 }] }).success).toBe(false);
    expect(registrarContagemSchema.safeParse({ itens: Array.from({ length: 201 }, () => ({ produtoId: "p", quantidade: 1 })) }).success).toBe(false);
    expect(rotuloLocal("VEICULO", "ABC1D23")).toBe("Veículo ABC1D23");
    expect(rotuloLocal("ALMOXARIFADO")).toBe("Almoxarifado");
  });

  it("contar estoque não tira o técnico do app; as contagens abrem no app e passam pelo portão da própria página", () => {
    expect(PERMISSOES_DE_CAMPO).toEqual(["estoque.contar"]);
    const tecnicoQueConta = montarPermissoes({ ordens: ["visualizar", "criar", "editar", "concluir"], estoque: ["contar"] });
    expect(ehTecnicoPuro("OPERADOR", tecnicoQueConta)).toBe(true);
    expect(ehTecnicoPuro("OPERADOR", montarPermissoes({ ordens: ["visualizar"], estoque: ["contar", "aprovarContagem"] }))).toBe(false);
    expect(destinoModoTecnico("/estoque/contagens")).toBeNull();
    expect(destinoModoTecnico("/estoque/contagens/c1/contar")).toBeNull();
    expect(destinoModoTecnico("/estoque")).toBe("/tecnico?aviso=restrito");
    expect(moduloDaRota("/estoque/contagens")).toBeNull();
    expect(moduloDaRota("/estoque/contagens/c1")).toBeNull();
    expect(moduloDaRota("/estoque/c1")).toBe("estoque");
  });
});
