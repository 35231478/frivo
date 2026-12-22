import { describe, expect, it } from "vitest";
import {
  contarPelaRegra, contarTrechoNoEquipamento, lerSaidaModelo, normalizarFala, numerosPorExtenso, validarDoModelo,
  type ContextoContar, type EquipamentoContar, type ItemContar,
} from "@/lib/ia/contar";

const item = (id: string, texto: string, extra: Partial<ItemContar> = {}): ItemContar => ({
  id, texto, tipoResposta: "OK_ATENCAO_NA", ativo: true, unidade: null, ...extra,
});
const itens = (): ItemContar[] => [
  item("filtros", "Limpeza dos filtros"),
  item("dreno", "Dreno e bandeja"),
  item("succao", "Pressão de sucção", { tipoResposta: "MEDICAO", unidade: "psi", grandeza: "SUCCAO", valorMin: 100, valorMax: 140 }),
  item("insuf", "Temperatura de insuflamento", { tipoResposta: "MEDICAO", unidade: "°C", grandeza: "INSUFLAMENTO", valorMin: 8, valorMax: 16 }),
  item("corrente", "Corrente do compressor", { tipoResposta: "MEDICAO", unidade: "A" }),
  item("aterramento", "Aterramento elétrico"),
];
const equip = (id: string, nome: string, extra: Partial<EquipamentoContar> = {}): EquipamentoContar => ({
  id, nome, apelidos: [nome], itens: itens(), respostas: {}, ...extra,
});
const ctx = (extra: Partial<ContextoContar> = {}): ContextoContar => ({
  equipamentos: [equip("e2", "Sala 2"), equip("e3", "Sala 3")], atualId: "e2", pmoc: false, ...extra,
});
const doEquip = (r: ReturnType<typeof contarPelaRegra>, id: string) => r.equipamentos.find((e) => e.equipamentoId === id);

describe("número falado por extenso", () => {
  it("vira algarismo, com decimal e milhar", () => {
    expect(numerosPorExtenso("vinte e dois virgula cinco graus")).toBe("22,5 graus");
    expect(numerosPorExtenso("cento e dezoito psi")).toBe("118 psi");
    expect(numerosPorExtenso("cento e vinte e cinco")).toBe("125");
    expect(numerosPorExtenso("dois mil e quinhentos")).toBe("2500");
    expect(numerosPorExtenso("mil duzentos e cinquenta")).toBe("1250");
    expect(numerosPorExtenso("dois e meio metros")).toBe("2,5 metros");
    expect(numerosPorExtenso("12 virgula 5")).toBe("12,5");
  });
  it("dois números seguidos não se somam", () => {
    expect(numerosPorExtenso("sala dois vinte graus")).toBe("sala 2 20 graus");
  });
  it("o sotaque e a fala do dia a dia normalizam", () => {
    expect(normalizarFala("O filtru tava entupidu")).toBe("o filtro estava entupido");
    expect(normalizarFala("Sala 03, tá ok")).toBe("sala 3, esta ok");
  });
});

describe("contar pela regra", () => {
  it("medição falada por extenso entra com a unidade do item", () => {
    const r = contarPelaRegra("a pressão de sucção ficou em cento e dezoito psi", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "succao", valor: 118, unidade: "psi", trecho: "a pressão de sucção ficou em cento e dezoito psi" })]);
  });

  it("decimal falado: vinte e dois vírgula cinco fora da faixa vira pergunta, não entra", () => {
    const r = contarPelaRegra("temperatura de insuflamento vinte e dois vírgula cinco graus", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.itens).toEqual([]);
    expect(e.perguntas).toEqual([expect.objectContaining({ tipo: "fora_da_faixa", itemId: "insuf", sugestao: { valor: 22.5, unidade: "°C" } })]);
  });

  it("unidade diferente da do item pergunta, não converte", () => {
    const r = contarPelaRegra("pressão de sucção oito bar", ctx());
    expect(doEquip(r, "e2")?.perguntas).toEqual([expect.objectContaining({ tipo: "unidade", itemId: "succao", sugestao: { valor: 8, unidade: "bar" } })]);
    expect(doEquip(r, "e2")?.itens).toEqual([]);
  });

  it("ruído de obra e muleta no meio: só o que foi dito entra", () => {
    const r = contarPelaRegra("ééé hã tipo assim né vrum vrum tá tá limpei os filtro tá ok", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.itens.map((i) => [i.itemId, i.status])).toEqual([["filtros", "OK"]]);
    expect(e.itens.some((i) => i.itemId === "dreno")).toBe(false);
  });

  it("sotaque: dreno tava entupidu é Atenção, com a frase como observação", () => {
    const r = contarPelaRegra("o drenu tava entupidu", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "dreno", status: "ATENCAO", observacao: "o drenu tava entupidu" })]);
  });

  it("frase cortada: o item citado sem número vira pergunta", () => {
    const r = contarPelaRegra("limpei os filtros e a pressão de sucção ficou em", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.itens.map((i) => i.itemId)).toEqual(["filtros"]);
    expect(e.perguntas).toEqual([expect.objectContaining({ tipo: "cortada", itemId: "succao" })]);
  });

  it("correção no meio do número: vale o corrigido", () => {
    const r = contarPelaRegra("pressão de sucção cento e vinte não cento e vinte e cinco", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "succao", valor: 125 })]);
  });

  it("correção do equipamento: não, foi o da sala 2", () => {
    const r = contarPelaRegra("a máquina da sala 3 ficou parada, não, foi a da sala 2", ctx({ atualId: null }));
    expect(doEquip(r, "e3")).toBeUndefined();
    expect(doEquip(r, "e2")?.parado).toBe("a máquina da sala 3 ficou parada, não, foi a da sala 2");
  });

  it("vários aparelhos: separa por equipamento", () => {
    const r = contarPelaRegra("na sala 2 limpei os filtros e o dreno está ok. Na sala 3 o dreno está sujo e a máquina ficou parada", ctx({ atualId: null }));
    expect(doEquip(r, "e2")?.itens.map((i) => [i.itemId, i.status])).toEqual([["filtros", "OK"], ["dreno", "OK"]]);
    expect(doEquip(r, "e3")?.itens.map((i) => [i.itemId, i.status])).toEqual([["dreno", "ATENCAO"]]);
    expect(doEquip(r, "e3")?.parado).toBeTruthy();
  });

  it("fim da OS sem citar equipamento: pergunta de qual é", () => {
    const r = contarPelaRegra("limpei os filtros", ctx({ atualId: null }));
    expect(r.equipamentos).toEqual([]);
    expect(r.semEquipamento).toEqual([expect.objectContaining({ tipo: "equipamento", trecho: "limpei os filtros", opcoes: [{ id: "e2", nome: "Sala 2" }, { id: "e3", nome: "Sala 3" }] })]);
    // escolhido o equipamento, o trecho entra nele
    expect(contarTrechoNoEquipamento("limpei os filtros", "e3", ctx({ atualId: null })).equipamentos[0]).toMatchObject({ equipamentoId: "e3", itens: [expect.objectContaining({ itemId: "filtros" })] });
  });

  it("nunca marca item que não foi dito; 'tudo certo' só oferece o Tudo normal", () => {
    const r = contarPelaRegra("o resto tudo certo", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.itens).toEqual([]);
    expect(e.tudoNormal).toBe("o resto tudo certo");
    expect(e.faltam.length).toBe(6);
  });

  it("item citado sem dizer como ficou: pergunta, não marca", () => {
    const r = contarPelaRegra("olhei o dreno", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([]);
    expect(doEquip(r, "e2")?.perguntas).toEqual([expect.objectContaining({ tipo: "sem_status", itemId: "dreno" })]);
  });

  it("segurança e PMOC pedem confirmação um a um", () => {
    expect(doEquip(contarPelaRegra("aterramento ok", ctx()), "e2")?.itens[0].umAUm).toBe("seguranca");
    expect(doEquip(contarPelaRegra("limpei os filtros", ctx({ pmoc: true })), "e2")?.itens[0].umAUm).toBe("pmoc");
    expect(doEquip(contarPelaRegra("limpei os filtros", ctx()), "e2")?.itens[0].umAUm).toBeNull();
  });

  it("resposta de outro técnico aparece junto (regra 6)", () => {
    const c = ctx({ equipamentos: [equip("e2", "Sala 2", { respostas: { dreno: { status: "OK", valor: null, unidade: null, observacao: null } }, outros: { dreno: "Thiago Barros" } })] });
    const r = contarPelaRegra("o dreno está sujo", c);
    expect(doEquip(r, "e2")?.itens[0]).toMatchObject({ status: "ATENCAO", atual: { texto: "OK", quem: "Thiago Barros" } });
    // a mesma resposta: nada a mostrar
    expect(doEquip(contarPelaRegra("dreno ok", c), "e2")?.itens[0].atual).toBeNull();
  });

  it("separa peças e observação", () => {
    const r = contarPelaRegra("troquei o capacitor de 35. Usei três metros de tubo de cobre. O cliente pediu para voltar semana que vem", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.pecas).toEqual([
      expect.objectContaining({ descricao: "capacitor de 35", quantidade: 1, unidade: "un" }),
      expect.objectContaining({ descricao: "tubo de cobre", quantidade: 3, unidade: "m" }),
    ]);
    expect(e.observacao).toBe("O cliente pediu para voltar semana que vem");
  });

  it("sem vazamento é OK (a negação do problema)", () => {
    const c = ctx({ equipamentos: [equip("e2", "Sala 2", { itens: [item("vaz", "Vazamentos na tubulação")] })] });
    expect(doEquip(contarPelaRegra("tubulação sem vazamento", c), "e2")?.itens[0]).toMatchObject({ itemId: "vaz", status: "OK" });
  });

  it("perguntas do formulário (modelo novo): Sim/Não e número", () => {
    const c = ctx({ equipamentos: [equip("e2", "Sala 2", { itens: [], formulario: { id: "f1", respostas: {}, campos: [
      { id: "c1", label: "Equipamento possui proteção contra surto", tipo: "SIM_NAO", obrigatorio: true, ativo: true },
      { id: "c2", label: "Tensão de alimentação", tipo: "NUMERO", ativo: true, opcoes: { unidade: "V" } },
    ] } })] });
    const r = contarPelaRegra("possui proteção contra surto sim. Tensão de alimentação duzentos e vinte volts", c);
    expect(doEquip(r, "e2")?.campos).toEqual([
      expect.objectContaining({ campoId: "c1", resposta: "Sim", umAUm: "obrigatorio" }),
      expect.objectContaining({ campoId: "c2", resposta: "220", umAUm: "seguranca" }),
    ]);
  });
});

describe("o modelo só completa", () => {
  const fala = "a corrente do compressor deu doze amperes e a serpentina tá limpa";
  it("aceita o que está na fala e cita o item; recusa o inventado", () => {
    const regra = contarPelaRegra(fala, ctx());
    const saida = lerSaidaModelo("```json\n" + JSON.stringify({ itens: [
      { equipamentoId: "e2", itemId: "dreno", status: "OK", trecho: "a serpentina esta limpa" }, // o dreno não foi dito
      { equipamentoId: "e2", itemId: "aterramento", status: "OK", trecho: "aterramento ok" }, // não está na fala
      { equipamentoId: "e9", itemId: "filtros", status: "OK", trecho: "limpa" }, // equipamento que não existe
    ] }) + "\n```");
    const r = validarDoModelo(saida, fala, ctx(), regra);
    expect(r).toBe(regra);
    expect(doEquip(r, "e2")?.itens.map((i) => i.itemId)).toEqual(["corrente"]);
  });
  it("entra onde a regra não achou, com o mesmo filtro de faixa", () => {
    const c = ctx({ equipamentos: [equip("e2", "Sala 2", { itens: [item("coxim", "Fixação dos suportes e coxins da condensadora")] })] });
    const f = "os coxins estão ok";
    const r = validarDoModelo({ itens: [{ equipamentoId: "e2", itemId: "coxim", status: "OK", trecho: "coxins estao ok" }] }, f, c, contarPelaRegra(f, c));
    expect(r.origem).toBe("regra+ia");
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "coxim", status: "OK", origem: "ia" })]);
  });
  it("número que não está no trecho não entra", () => {
    const f = "pressão de sucção normal";
    const r = validarDoModelo({ itens: [{ equipamentoId: "e2", itemId: "succao", valor: 120, trecho: "pressao de succao normal" }] }, f, ctx(), contarPelaRegra(f, ctx()));
    expect(doEquip(r, "e2")?.itens ?? []).toEqual([]);
  });
});

describe("a fala do campo (o caso dos prints)", () => {
  const itensQa = (): ItemContar[] => [
    item("filtros", "Limpeza dos filtros de ar"),
    item("dreno", "Dreno e bandeja: limpeza e verificação de vazamento de água"),
    item("gas", "Carga de gás refrigerante e verificação de vazamentos"),
    item("succao", "Pressão de sucção", { tipoResposta: "MEDICAO", unidade: "psi", grandeza: "SUCCAO", valorMin: 100, valorMax: 140 }),
  ];
  const qa = (): ContextoContar => ({
    equipamentos: [
      { id: "c1", nome: "Consultórios", apelidos: ["Split consultório 1"], itens: itensQa(), respostas: {} },
      { id: "c3", nome: "Consultórios", apelidos: ["Split consultório 3"], itens: itensQa(), respostas: {} },
    ],
    atualId: "c1", pmoc: false,
  });
  const FALA = "ééé no split do consultório 1 limpei os filtros, o dreno tava entupidu, desentupi, pressão de sucção cento e dezoito psi, troquei dois filtros de ar. não, a pressão foi cento e vinte. o do consultório 3 ficou parado, sem gás";

  it("o nome sem o tipo cita o equipamento; a correção da medição na frase seguinte vale; o trecho é o pedaço da fala", () => {
    const r = contarPelaRegra(FALA, qa());
    const c1 = doEquip(r, "c1")!;
    const porItem = Object.fromEntries(c1.itens.map((i) => [i.itemId, i]));
    expect(porItem.filtros).toMatchObject({ status: "OK", trecho: "ééé no split do consultório 1 limpei os filtros" });
    expect(porItem.dreno).toBeUndefined();
    expect(c1.perguntas).toContainEqual(expect.objectContaining({ tipo: "situacao_final", itemId: "dreno", trecho: "o dreno tava entupidu, desentupi" }));
    expect(porItem.succao).toMatchObject({ valor: 120, unidade: "psi" });
    expect(c1.pecas).toEqual([expect.objectContaining({ descricao: "filtros de ar", quantidade: 2, trecho: "troquei dois filtros de ar" })]);
    expect(c1.parado).toBeNull();
    const c3 = doEquip(r, "c3")!;
    expect(c3.parado).toBe("o do consultório 3 ficou parado");
    expect(c3.itens).toEqual([expect.objectContaining({ itemId: "gas", status: "ATENCAO", trecho: "sem gás" })]);
    expect(r.semEquipamento).toEqual([]);
  });

  it("o fragmento que não cita item vira observação (não se perde)", () => {
    const r = contarPelaRegra("limpei os filtros, o cliente pediu orçamento da cortina", qa());
    expect(doEquip(r, "c1")?.observacao).toBe("o cliente pediu orçamento da cortina");
  });
});

describe("problema e solução na mesma fala", () => {
  it("entupido, desentupi: pergunta a situação final (não escolhe), com o trecho todo", () => {
    const r = contarPelaRegra("o dreno tava entupidu, desentupi", ctx());
    const e = doEquip(r, "e2")!;
    expect(e.itens).toEqual([]);
    expect(e.perguntas).toEqual([expect.objectContaining({ tipo: "situacao_final", itemId: "dreno", trecho: "o dreno tava entupidu, desentupi" })]);
    expect(e.faltam.some((f) => f.itemId === "dreno")).toBe(false);
  });
  it("a solução citando o item de novo também pergunta", () => {
    const r = contarPelaRegra("o dreno estava entupido, desentupi o dreno", ctx());
    expect(doEquip(r, "e2")?.perguntas).toEqual([expect.objectContaining({ tipo: "situacao_final", itemId: "dreno" })]);
  });
  it("disse como ficou: OK, com o que houve na observação", () => {
    const r = contarPelaRegra("o dreno estava entupido, desentupi e ficou ok", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "dreno", status: "OK", observacao: expect.stringContaining("entupido") })]);
  });
  it("só o problema continua Atenção", () => {
    const r = contarPelaRegra("o dreno estava entupido", ctx());
    expect(doEquip(r, "e2")?.itens).toEqual([expect.objectContaining({ itemId: "dreno", status: "ATENCAO" })]);
  });
  it("a medição que faltou leva a unidade do item", () => {
    const r = contarPelaRegra("limpei os filtros", ctx());
    expect(doEquip(r, "e2")?.faltam).toContainEqual({ itemId: "succao", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi" });
  });
});
