/** Lançar a folha no financeiro: as regras puras (lib/folha/financeiro.ts), com as contas feitas à mão. */
import { describe, expect, it } from "vitest";
import {
  configPadrao, destinoSugerido, lerConfig, montarPrevia, rateioDaConta, vemMarcada, vencimentoDoItem, MOTIVO_DESCONTO, MOTIVO_DESLIGADO, MOTIVO_PROVISAO,
  type CategoriaBasica, type FotoDoColaborador, type LinhaDaFolha,
} from "@/lib/folha/financeiro";
import { MODELOS_PADRAO } from "@/lib/folha/calculo";
import { PLANO_PADRAO } from "@/lib/financeiro/plano-categorias";

const CATS: CategoriaBasica[] = PLANO_PADRAO.filter((g) => g.tipo === "DESPESA").flatMap((g) => g.categorias).map((nome) => ({ id: nome, nome, tipo: "DESPESA", ativo: true }));
const CFG = configPadrao(CATS, "LUCRO_PRESUMIDO");
const foto = (p: Partial<FotoDoColaborador> & { colaboradorId: string }): FotoDoColaborador => {
  const f = { nome: p.colaboradorId, regime: "CLT" as const, base: 0, adicional: 0, horasExtras: 0, bonus: 0, descontos: 0, encargos: [], beneficios: { vt: 0, va: 0, plano: 0, outros: 0 }, custoTotal: 0, ...p };
  const cents = (v: number) => Math.round(v * 100);
  const custo = cents(f.base) + cents(f.adicional) + cents(f.horasExtras) + cents(f.bonus) - cents(f.descontos)
    + f.encargos.reduce((s, e) => s + cents(e.valor), 0) + Object.values(f.beneficios).reduce((s, v) => s + cents(v), 0);
  return { ...f, custoTotal: Math.max(0, custo) / 100 };
};
// 3.000,00 + 200,00 de hora extra + 100,00 de bônus = 3.300,00. INSS 20% 660,00; RAT 2% 66,00; terceiros 5,8% 191,40;
// FGTS 8% 264,00; 13º 8,33% 274,89; férias 11,11% 366,63. VT 220,00 com desconto de 6% de 3.000,00 = 180,00; VA 450,00
const ANA = foto({
  colaboradorId: "ana", nome: "Ana", base: 3000, horasExtras: 200, bonus: 100, descontos: 180, beneficios: { vt: 220, va: 450, plano: 0, outros: 0 },
  encargos: [{ nome: "INSS patronal", valor: 660 }, { nome: "RAT/SAT", valor: 66 }, { nome: "Terceiros (Sistema S, salário-educação)", valor: 191.4 },
    { nome: "FGTS", valor: 264 }, { nome: "Provisão 13º salário", valor: 274.89 }, { nome: "Provisão férias + 1/3", valor: 366.63 }],
});
const previa = (fotos: FotoDoColaborador[], extra: Partial<Parameters<typeof montarPrevia>[0]> = {}) => montarPrevia({ competencia: "2026-02", fotos, config: CFG, ...extra });
const valores = (ls: LinhaDaFolha[]) => Object.fromEntries(ls.map((l) => [l.chave, l.valor]));

describe("folha no financeiro: vencimentos", () => {
  const util5 = { mes: "SEGUINTE", tipo: "UTIL", dia: 5 } as const, dia20 = { mes: "SEGUINTE", tipo: "DIA", dia: 20 } as const;
  it("5º dia útil do salário: o sábado conta, domingo e feriado não; caindo no sábado, antecipa para a sexta", () => {
    expect(vencimentoDoItem("2026-02", util5)).toBe("2026-03-06"); // seg 2 a sex 6
    expect(vencimentoDoItem("2026-03", util5)).toBe("2026-04-07"); // qua 1, qui 2, (sex 3 Santa), sáb 4, seg 6, ter 7
    expect(vencimentoDoItem("2026-08", util5)).toBe("2026-09-04"); // ter 1, qua 2, qui 3, sex 4, sáb 5 → sexta 4
    expect(vencimentoDoItem("2025-12", util5)).toBe("2026-01-07"); // qui 1 feriado; sex 2, sáb 3, seg 5, ter 6, qua 7
  });
  it("dia 20 da guia: fim de semana e feriado antecipam; mês curto usa o último dia; vira o ano", () => {
    expect(vencimentoDoItem("2026-02", dia20)).toBe("2026-03-20");
    expect(vencimentoDoItem("2026-05", dia20)).toBe("2026-06-19"); // 20/06 é sábado
    expect(vencimentoDoItem("2026-11", dia20)).toBe("2026-12-18"); // 20/12 é domingo
    expect(vencimentoDoItem("2026-01", { ...dia20, dia: 31 })).toBe("2026-02-27"); // 28/02 é sábado
    expect(vencimentoDoItem("2026-12", dia20)).toBe("2027-01-20");
    expect(vencimentoDoItem("2026-02", { mes: "MESMO", tipo: "DIA", dia: 25 })).toBe("2026-02-25");
  });
});

describe("folha no financeiro: a prévia", () => {
  it("cada encargo dos modelos padrão vai para a guia certa; as provisões, só informação", () => {
    expect(MODELOS_PADRAO.flatMap((m) => m.itens).map((i) => [i.nome, destinoSugerido(i.nome)])).toEqual([
      ["INSS patronal", "INSS"], ["RAT/SAT", "INSS"], ["Terceiros (Sistema S, salário-educação)", "INSS"], ["FGTS", "FGTS"],
      ["Provisão 13º salário", "PROVISAO"], ["Provisão férias + 1/3", "PROVISAO"], ["INSS patronal sobre RPA", "INSS"],
    ]);
    expect(destinoSugerido("Contribuição assistencial")).toBe("OUTROS_ENCARGOS");
  });
  it("salário 3.120,00, FGTS 264,00, INSS 917,40, VT 220,00, VA 450,00; provisões 641,52; a soma é o custo 5.612,92", () => {
    const p = previa([ANA]);
    expect(valores(p.linhas)).toEqual({ "SALARIO:ana": 3120, FGTS: 264, INSS: 917.4, VT: 220, VA: 450 });
    expect(p.informacoes).toEqual([{ nome: "Provisão 13º salário", valor: 274.89, motivo: MOTIVO_PROVISAO }, { nome: "Provisão férias + 1/3", valor: 366.63, motivo: MOTIVO_PROVISAO }]);
    expect(p.totais).toEqual({ custo: 5612.92, contas: 4971.4, informacao: 641.52, diferenca: 0 });
    expect(p.linhas.map((l) => [l.chave, l.favorecido, l.descricao, l.categoriaId, l.competencia, l.vencimento, vemMarcada(l)])).toEqual([
      ["SALARIO:ana", "Ana", "Salário de fevereiro de 2026", "Salários", "2026-02-28", "2026-03-06", true],
      ["FGTS", "FGTS", "FGTS de fevereiro de 2026", "FGTS e Multa de FGTS", "2026-02-28", "2026-03-20", true],
      ["INSS", "Receita Federal", "INSS de fevereiro de 2026", "INSS sobre Salários - GPS", "2026-02-28", "2026-03-20", true],
      ["VT", "", "Vale-transporte de fevereiro de 2026", "Vale-Transporte", "2026-02-28", "2026-03-06", true],
      ["VA", "", "Vale-alimentação de fevereiro de 2026", "Vale-Alimentação", "2026-02-28", "2026-03-06", true],
    ]);
  });
  it("PJ e autônomo têm a conta deles; descontos acima da remuneração não viram conta negativa e a soma continua fechando", () => {
    const p = previa([foto({ colaboradorId: "pj", regime: "PJ", base: 5000 }), foto({ colaboradorId: "rpa", regime: "AUTONOMO", base: 1000, encargos: [{ nome: "INSS patronal sobre RPA", valor: 200 }] }),
      foto({ colaboradorId: "saiu", base: 100, descontos: 150, beneficios: { vt: 0, va: 80, plano: 0, outros: 0 } })]);
    expect(valores(p.linhas)).toEqual({ "PJ:pj": 5000, "AUTONOMO:rpa": 1000, INSS: 200, VA: 80 });
    expect(p.informacoes).toEqual([{ nome: "Descontos", valor: -50, motivo: MOTIVO_DESCONTO }]);
    expect(p.totais.diferenca).toBe(0);
  });
  it("no Simples o INSS nasce desligado e aparece só como informação; ligado na configuração, vira conta", () => {
    const simples = configPadrao(CATS, "SIMPLES_NACIONAL");
    const p = previa([ANA], { config: simples });
    expect(p.linhas.some((l) => l.item === "INSS")).toBe(false);
    expect(p.informacoes).toContainEqual({ nome: "INSS", valor: 917.4, motivo: MOTIVO_DESLIGADO });
    expect(p.totais).toMatchObject({ contas: 4054, informacao: 1558.92, diferenca: 0 });
    const ligado = lerConfig({ itens: { INSS: { ...simples.itens.INSS, conta: true } } }, simples);
    expect(valores(previa([ANA], { config: ligado }).linhas).INSS).toBe(917.4);
    expect(ligado.itens.FGTS).toEqual(simples.itens.FGTS);
  });
  it("conta à mão no mês: a linha propõe a diferença e não vem marcada", () => {
    const manual = (id: string, valor: number, tecnicoId: string | null, categoriaId: string | null) => ({ id, numero: `CP-${id}`, valor, status: "PENDENTE", paga: false, tecnicoId, categoriaId });
    const p = previa([ANA], { manuais: [manual("1", 3000, "ana", "Salários"), manual("2", 300, null, "FGTS e Multa de FGTS"), manual("3", 900, "ana", "13º Salário - 1ª Parcela"), manual("4", 80, null, "Combustíveis")] });
    const [sal, fgts] = [p.linhas.find((l) => l.item === "SALARIO")!, p.linhas.find((l) => l.item === "FGTS")!];
    expect([sal.valorFolha, sal.valor, vemMarcada(sal), sal.manuais.map((m) => m.numero)]).toEqual([3120, 120, false, ["CP-1"]]);
    expect([fgts.valorFolha, fgts.valor, vemMarcada(fgts)]).toEqual([264, 0, false]);
    expect(p.linhas.filter((l) => l.manuais.length)).toHaveLength(2);
  });
  it("adiantamento salarial do mês sai do que falta pagar; férias não descontam, mas a linha vem desmarcada e mostra a conta", () => {
    const manual = (id: string, valor: number, categoria: string) => ({ id, numero: `CP-${id}`, valor, status: "PAGO_TOTAL", paga: true, tecnicoId: "ana", categoriaId: categoria, categoria });
    const salario = (...manuais: ReturnType<typeof manual>[]) => previa([ANA], { manuais }).linhas.find((l) => l.item === "SALARIO")!;
    const vale = salario(manual("1", 800, "Adiantamento Salarial"));
    expect([vale.valorFolha, vale.valor, vemMarcada(vale), vale.manuais, vale.ferias]).toEqual([3120, 2320, false, [{ id: "1", numero: "CP-1", valor: 800, status: "PAGO_TOTAL", paga: true }], undefined]);
    const ferias = salario(manual("2", 2933.33, "Férias"));
    expect([ferias.valor, vemMarcada(ferias), ferias.manuais, ferias.ferias?.map((m) => m.numero)]).toEqual([3120, false, [], ["CP-2"]]);
    // O 13º é pago por fora do salário do mês: a linha continua marcada
    const decimo = salario(manual("3", 900, "13º Salário - 1ª Parcela"), manual("4", 50, "Adiantamento a fornecedor"));
    expect([decimo.valor, vemMarcada(decimo), decimo.manuais, decimo.ferias]).toEqual([3120, true, [], undefined]);
  });
  it("já lançada: a linha mostra a conta, não vem marcada e diz quando a folha mudou", () => {
    const conta = { id: "c", numero: "CP-9", valor: 3120, status: "PAGO_TOTAL", paga: true };
    const [l] = previa([ANA], { lancadas: [{ chave: "SALARIO:ana", valorFolha: 3000, conta }] }).linhas;
    expect([l.lancada, l.valorAntes, vemMarcada(l)]).toEqual([conta, 3000, false]);
  });
});

describe("folha no financeiro: hora extra e bônus na categoria deles", () => {
  const l = { valor: 3120, categoriaId: "Salários", centroCustoId: "obra", horasExtras: 200, bonus: 100 };
  const partes = (r: ReturnType<typeof rateioDaConta>) => r.map((x) => [x.categoriaId, x.valor, x.centros.map((c) => [c.centroCustoId, c.valor])]);
  it("3.120,00 = 2.820,00 de salário + 200,00 de hora extra + 100,00 de bônus, com o centro de custo em cada parte", () => {
    expect(partes(rateioDaConta(l, CFG))).toEqual([["Salários", 2820, [["obra", 2820]]], ["Hora Extra", 200, [["obra", 200]]], ["Gratificações e Benefícios", 100, [["obra", 100]]]]);
  });
  it("sem rateio: sem categoria, sem hora extra ou com o valor menor que elas", () => {
    expect(rateioDaConta({ ...l, categoriaId: null }, CFG)).toEqual([]);
    expect(rateioDaConta({ ...l, horasExtras: 0, bonus: 0 }, CFG)).toEqual([]);
    expect(rateioDaConta({ ...l, valor: 120 }, CFG)).toEqual([]);
    expect(rateioDaConta(l, { categoriaHoraExtraId: null, categoriaBonusId: "Salários" })).toEqual([]);
  });
});
