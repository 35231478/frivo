/**
 * Projetos / obras (O-3, PR A) — as regras puras das necessidades de material (lib/projetos/materiais). Contas à mão nos
 * comentários. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  compraDaObraSchema, fimDoHorizonte, lerHorizonte, linhaDaEtapa, necessidadesDaObra, notaObraSchema, obraAceitaCompra, observacaoDaObra, osDaReserva, pendenteDoItem, quantidadeDaReserva,
  reservaSchema, type EtapaMaterial, type ProdutoMaterial,
} from "@/lib/projetos/materiais";

const ETAPAS: EtapaMaterial[] = [
  { id: "E1", nome: "Rede frigorígena", ordem: 1, dataInicio: "2027-01-04" },
  { id: "E2", nome: "Equipamentos", ordem: 2, dataInicio: "2027-02-01" },
  { id: "E3", nome: "Dutos", ordem: 3, dataInicio: "2027-01-18" },
];
const TUBO: ProdutoMaterial = { id: "tubo", nome: "Tubo de cobre 1/4 (fictício)", unidade: "m", codigo: 10, controlaEstoque: true, saldo: 30 };
const SPLIT: ProdutoMaterial = { id: "split", nome: "Split 12.000 BTU/h (fictício)", unidade: "un", codigo: 11, controlaEstoque: true, saldo: 2 };
const GAS: ProdutoMaterial = { id: "gas", nome: "Gás R-410A (fictício)", unidade: "kg", codigo: null, controlaEstoque: false, saldo: null };

describe("necessidadesDaObra", () => {
  it("previsto por etapa, na ordem em que as etapas começam; falta coberta em ordem pelo reservado, estoque e pedidos", () => {
    // Tubo: E1 (04/01) 100 m, E3 (18/01) 40 m, E2 (01/02) 60 m = 200 m previstos.
    // Usado: 70 na E1. Restante: E1 30, E3 40, E2 60 = 130.
    // Cobertura: reservado 10 + estoque 30 + solicitado 20 + comprado 15 = 75.
    // Em ordem: E1 30 (sobra 45), E3 40 (sobra 5), E2 60 − 5 = falta 55. Falta total 55. Saldo 200 − 70 = 130.
    const [l] = necessidadesDaObra(
      [{ produtoId: "tubo", etapaId: "E1", quantidade: 100 }, { produtoId: "tubo", etapaId: "E2", quantidade: "60" }, { produtoId: "tubo", etapaId: "E3", quantidade: 40 }],
      ETAPAS, [TUBO], [{ produtoId: "tubo", reservado: 10, solicitado: 20, comprado: 15, recebido: 50, usado: { E1: 70 } }],
      { fimHorizonte: null },
    );
    expect(l.etapas.map((e) => [e.nome, e.previsto, e.usado, e.restante, e.falta])).toEqual([
      ["Rede frigorígena", 100, 70, 30, 0], ["Dutos", 40, 0, 40, 0], ["Equipamentos", 60, 0, 60, 55],
    ]);
    expect([l.previsto, l.emEstoque, l.reservado, l.solicitado, l.comprado, l.recebido, l.usado, l.saldo, l.falta, l.faltaHorizonte]).toEqual([200, 30, 10, 20, 15, 50, 70, 130, 55, 55]);
  });

  it("o horizonte olha só as etapas que começam até o fim dele (a 'Sem etapa' entra sempre)", () => {
    // Tubo: sem etapa 5 m, E1 (04/01) 20 m, E2 (01/02) 30 m; estoque 0 (saldo negativo não cobre).
    // Horizonte até 25/01: sem etapa 5 + E1 20 = 25 de falta; E2 (01/02) fora. Obra inteira: 55.
    const [l] = necessidadesDaObra(
      [{ produtoId: "tubo", etapaId: null, quantidade: 5 }, { produtoId: "tubo", etapaId: "E1", quantidade: 20 }, { produtoId: "tubo", etapaId: "E2", quantidade: 30 }],
      ETAPAS, [{ ...TUBO, saldo: -4 }], [], { fimHorizonte: "2027-01-25" },
    );
    expect(l.etapas.map((e) => [e.nome, e.falta, e.noHorizonte])).toEqual([["Sem etapa", 5, true], ["Rede frigorígena", 20, true], ["Equipamentos", 30, false]]);
    expect([l.emEstoque, l.falta, l.faltaHorizonte]).toEqual([-4, 55, 25]);
  });

  it("produto que não controla estoque: sem 'em estoque'; o recebido (pela nota da obra) cobre direto", () => {
    // Gás: 12 kg previstos; recebido 8 kg pela nota ligada à obra, usado 3 kg. Restante 9; cobre 8 → falta 1.
    const [l] = necessidadesDaObra([{ produtoId: "gas", etapaId: "E1", quantidade: 12 }], ETAPAS, [GAS], [{ produtoId: "gas", recebido: 8, usado: { E1: 3 } }], { fimHorizonte: null });
    expect([l.emEstoque, l.recebido, l.usado, l.saldo, l.falta]).toEqual([null, 8, 3, 9, 1]);
  });

  it("o recebido do produto de estoque NÃO cobre de novo (já está no saldo ou foi usado)", () => {
    // Split: 10 previstos, recebido 6 (entrou no estoque: saldo 2 porque 4 foram usados). Restante 10 − 4 = 6; cobre 2 → falta 4.
    const [l] = necessidadesDaObra([{ produtoId: "split", etapaId: "E2", quantidade: 10 }], ETAPAS, [SPLIT], [{ produtoId: "split", recebido: 6, usado: { E2: 4 } }], { fimHorizonte: null });
    expect([l.recebido, l.emEstoque, l.falta]).toEqual([6, 2, 4]);
  });

  it("o usado numa etapa que não prevê o produto (ou em OS sem etapa) abate a primeira etapa que ainda tem o que usar", () => {
    // Tubo: E1 10 m, E2 10 m. Usado: 4 na E1 e 9 numa OS sem etapa ("").
    // E1: 10 − 4 = 6, abate 6 dos 9 soltos → 0; E2: 10, abate 3 → 7. Usado total 13, saldo 7. Estoque 0 → falta 7.
    const [l] = necessidadesDaObra([{ produtoId: "tubo", etapaId: "E1", quantidade: 10 }, { produtoId: "tubo", etapaId: "E2", quantidade: 10 }], ETAPAS, [{ ...TUBO, saldo: 0 }],
      [{ produtoId: "tubo", usado: { E1: 4, "": 9 } }], { fimHorizonte: null });
    expect(l.etapas.map((e) => e.restante)).toEqual([0, 7]);
    expect([l.usado, l.saldo, l.falta]).toEqual([13, 7, 7]);
  });

  it("usou mais que o previsto: saldo negativo e nada falta", () => {
    const [l] = necessidadesDaObra([{ produtoId: "tubo", etapaId: "E1", quantidade: 10 }], ETAPAS, [{ ...TUBO, saldo: 0 }], [{ produtoId: "tubo", usado: { E1: 12.5 } }], { fimHorizonte: null });
    expect([l.saldo, l.falta]).toEqual([-2.5, 0]);
  });

  it("soma o mesmo produto em vários itens; ignora quantidade zero, produto fora da lista e etapa de outra obra", () => {
    // 2 itens do tubo na E1 (3,5 + 1,25 = 4,75); um na etapa "X" (não é desta obra) vira "Sem etapa" (2); quantidade 0 fora.
    const l = necessidadesDaObra([
      { produtoId: "tubo", etapaId: "E1", quantidade: 3.5 }, { produtoId: "tubo", etapaId: "E1", quantidade: "1.25" }, { produtoId: "tubo", etapaId: "X", quantidade: 2 },
      { produtoId: "split", etapaId: "E1", quantidade: 0 }, { produtoId: "fora", etapaId: null, quantidade: 9 },
    ], ETAPAS, [TUBO, SPLIT], [], { fimHorizonte: null });
    expect(l.map((x) => x.produtoId)).toEqual(["tubo"]);
    expect(l[0].etapas.map((e) => [e.nome, e.previsto])).toEqual([["Sem etapa", 2], ["Rede frigorígena", 4.75]]);
    expect(l[0].previsto).toBe(6.75);
  });

  it("a 'Sem etapa' usa o início da obra no horizonte", () => {
    const [l] = necessidadesDaObra([{ produtoId: "tubo", etapaId: null, quantidade: 5 }], ETAPAS, [{ ...TUBO, saldo: 0 }], [], { fimHorizonte: "2027-01-10", inicioObra: "2027-03-01" });
    expect([l.falta, l.faltaHorizonte]).toEqual([5, 0]);
  });

  it("linhaDaEtapa: o previsto, o usado e a falta da etapa; o estoque e os pedidos da obra", () => {
    const [l] = necessidadesDaObra(
      [{ produtoId: "tubo", etapaId: "E1", quantidade: 100 }, { produtoId: "tubo", etapaId: "E2", quantidade: 60 }],
      ETAPAS, [TUBO], [{ produtoId: "tubo", solicitado: 20, usado: { E1: 70 } }], { fimHorizonte: "2027-01-20" },
    );
    // E1: restante 30, cobre 50 → 0, sobra 20; E2: 60 − 20 = 40 (fora do horizonte)
    expect(linhaDaEtapa(l, "E2")).toMatchObject({ previsto: 60, usado: 0, saldo: 60, falta: 40, faltaHorizonte: 0, emEstoque: 30, solicitado: 20 });
    expect(linhaDaEtapa(l, "E1")).toMatchObject({ previsto: 100, usado: 70, saldo: 30, falta: 0 });
    expect(linhaDaEtapa(l, "E3")).toBeNull();
  });
});

describe("apoio", () => {
  it("o horizonte e o fim dele", () => {
    expect(fimDoHorizonte("2027-01-28", 2)).toBe("2027-02-11");
    expect(fimDoHorizonte("2027-01-28", 0)).toBeNull();
    expect([lerHorizonte("4"), lerHorizonte(3), lerHorizonte(null), lerHorizonte("8")]).toEqual([4, 0, 0, 8]);
  });
  it("o pendente do pedido: pedido − vinculado, nunca negativo", () => {
    expect(pendenteDoItem(10, 6)).toBe(4);
    expect(pendenteDoItem("10", 12)).toBe(0);
    expect(pendenteDoItem(2.5, 0)).toBe(2.5);
  });
  it("a obra encerrada ou cancelada não compra; a observação de origem", () => {
    expect([obraAceitaCompra("EM_EXECUCAO"), obraAceitaCompra("APROVADO"), obraAceitaCompra("ENCERRADO"), obraAceitaCompra("CANCELADO")]).toEqual([true, true, false, false]);
    expect(observacaoDaObra("OBR-7", 2)).toBe("Gerado da obra OBR-7: materiais que faltam para as próximas 2 semanas.");
    expect(observacaoDaObra("OBR-7", 0)).toBe("Gerado da obra OBR-7: materiais que faltam.");
  });
  it("os pedidos das telas", () => {
    expect(reservaSchema.safeParse({ produtoId: "p", ordemServicoId: "os", quantidade: "1.234,5" }).data?.quantidade).toBe(1234.5);
    expect(reservaSchema.safeParse({ produtoId: "p", ordemServicoId: "os", quantidade: "2,5" }).data?.quantidade).toBe(2.5);
    const z = reservaSchema.safeParse({ produtoId: "p", ordemServicoId: "", quantidade: "0" });
    expect(z.success).toBe(false);
    expect(z.error!.issues.map((i) => [i.path.join("."), i.message])).toEqual([["ordemServicoId", "Escolha a OS."], ["quantidade", "Informe a quantidade (maior que zero)."]]);
    expect(compraDaObraSchema.parse({ horizonte: "4" }).horizonte).toBe(4);
    expect(compraDaObraSchema.parse({}).horizonte).toBe(0);
    expect(notaObraSchema.parse({ itens: [{ id: "i1", projetoId: "" }, { id: "i2", projetoId: "p1" }] }).itens).toEqual([{ id: "i1", projetoId: null }, { id: "i2", projetoId: "p1" }]);
  });
});

describe("reservar para a OS: só o que a etapa dela usa", () => {
  // Evaporadoras: 4 por etapa, 3 etapas; estoque 24
  const itens = ["E1", "E2", "E3"].map((etapaId) => ({ produtoId: "split", etapaId, quantidade: 4 }));
  const linha = (mov: Record<string, unknown> = {}, saldo = 24) => necessidadesDaObra(itens, ETAPAS, [{ ...SPLIT, saldo }], [{ produtoId: "split", ...mov }], { fimHorizonte: null })[0];
  const OS = [{ id: "a", etapaId: "E1" }, { id: "b", etapaId: "E3" }, { id: "c", etapaId: "E2" }];

  it("sem nada reservado: 4 para cada OS (e não 12), a primeira pela data vem marcada", () => {
    const l = linha();
    expect(OS.map((o) => quantidadeDaReserva(l, o.etapaId))).toEqual([4, 4, 4]);
    expect(osDaReserva(l, OS, "")?.id).toBe("a");
    expect(osDaReserva(l, OS, "E2")?.id).toBe("c");
  });
  it("a etapa já separada (ou já usada) sugere zero e a próxima vem marcada", () => {
    const l = linha({ reservado: 5, reservadoPor: { E1: 4, E3: 1 } });
    expect(OS.map((o) => quantidadeDaReserva(l, o.etapaId))).toEqual([0, 3, 4]);
    expect(osDaReserva(l, OS, "")?.id).toBe("b");
    expect(quantidadeDaReserva(linha({ usado: { E1: 4 } }), "E1")).toBe(0);
  });
  it("o reservado em OS sem etapa abate as primeiras etapas; o estoque é o teto", () => {
    // 6 soltos: E1 4 → 0, E3 (18/01) 4 → 2, E2 4
    const l = linha({ reservado: 6, reservadoPor: { "": 6 } });
    expect(OS.map((o) => quantidadeDaReserva(l, o.etapaId))).toEqual([0, 2, 4]);
    expect(quantidadeDaReserva(linha({}, 3), "E1")).toBe(3);
    expect(quantidadeDaReserva(linha({}, -2), "E1")).toBe(0);
  });
  it("material previsto sem etapa vale para qualquer OS; a de etapa que não prevê o material não sugere", () => {
    const [semEtapa] = necessidadesDaObra([{ produtoId: "tubo", etapaId: null, quantidade: 25 }], ETAPAS, [TUBO], [], { fimHorizonte: null });
    expect(quantidadeDaReserva(semEtapa, "E1")).toBe(25);
    const [soE1] = necessidadesDaObra([{ produtoId: "tubo", etapaId: "E1", quantidade: 25 }], ETAPAS, [TUBO], [], { fimHorizonte: null });
    expect(quantidadeDaReserva(soE1, "E2")).toBe(0);
  });
});
