/** O vale na folha do mês e o benefício pago direto: as regras puras (lib/folha/vales e financeiro) */
import { describe, expect, it } from "vitest";
import { calcularCusto } from "@/lib/folha/calculo";
import { configPadrao, montarPrevia, rateioDaConta, vemMarcada, type FotoDoColaborador } from "@/lib/folha/financeiro";
import { ehProLabore } from "@/lib/folha/itens-fixos";
import { competenciaDaConta, descontarVales, devidoNoMes, faltaDescontar, parcelasDoVale, sobraDosVales, type ValeVivo } from "@/lib/folha/vales";

const vale = (p: Partial<ValeVivo> = {}): ValeVivo => ({ id: "v1", colaboradorId: "ana", data: "2026-11-10", valor: 1000, competencia: "2026-11", meses: 1, descontos: [], ...p });
const CATS = ["Salários", "Adiantamento Salarial", "Vale-Alimentação", "Pró-labore", "Gratificações e Benefícios", "Comissões de Serviços / Obras"];
const CFG = configPadrao(CATS.map((nome) => ({ id: nome, nome, tipo: "DESPESA" })));
const foto = (p: Partial<FotoDoColaborador> = {}): FotoDoColaborador => ({
  colaboradorId: "ana", nome: "Ana", regime: "CLT", base: 3000, adicional: 0, horasExtras: 0, bonus: 0, descontos: 0, encargos: [], beneficios: { vt: 0, va: 0, plano: 0, outros: 0 }, custoTotal: 3000, ...p,
});
const linhaDe = (p: Partial<Parameters<typeof montarPrevia>[0]>, chave = "SALARIO:ana") => montarPrevia({ competencia: "2026-11", fotos: [foto()], config: CFG, ...p }).linhas.find((l) => l.chave === chave)!;

describe("vale: quanto cada mês desconta", () => {
  it("em um mês, inteiro; em 3, as partes somam o valor no centavo", () => {
    expect(parcelasDoVale(vale())).toEqual([{ competencia: "2026-11", valor: 1000 }]);
    const p = parcelasDoVale(vale({ meses: 3 }));
    expect(p.map((x) => x.valor)).toEqual([333.33, 333.34, 333.33]);
    expect(p.map((x) => x.competencia)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("antes do primeiro mês, nada; o mês que não foi gerado acumula no seguinte; o já descontado sai", () => {
    const v = vale({ meses: 2, valor: 600 });
    expect(["2026-10", "2026-11", "2026-12", "2027-01"].map((m) => devidoNoMes(v, m))).toEqual([0, 300, 600, 600]);
    const d = vale({ meses: 2, valor: 600, descontos: [{ competencia: "2026-11", valor: 300 }] });
    expect(["2026-11", "2026-12", "2027-01"].map((m) => devidoNoMes(d, m))).toEqual([300, 300, 300]);
    expect(faltaDescontar(d)).toBe(300);
  });
  it("não coube: desconta até o valor a pagar, do mais antigo ao mais novo, e o resto passa", () => {
    const vs = descontarVales([vale({ id: "v2", data: "2026-11-20", valor: 500 }), vale({ valor: 800 })], "2026-11", 1000);
    expect(vs.map((v) => [v.id, v.desconto])).toEqual([["v1", 800], ["v2", 200]]);
    expect(sobraDosVales(vs)).toBe(300);
  });
  it("a competência da conta fica no mês que desconta", () => {
    expect(competenciaDaConta("2026-11-10", "2026-11")).toBe("2026-11-10");
    expect(competenciaDaConta("2026-11-28", "2026-12")).toBe("2026-12-01");
    expect(competenciaDaConta("2026-12-03", "2026-11")).toBe("2026-11-30");
  });
});

describe("folha do mês: a linha da pessoa", () => {
  it("com vale: vem marcada, já com o desconto; o valor da folha não muda", () => {
    const l = linhaDe({ vales: [vale({ valor: 500 })] });
    expect([l.valorFolha, l.vale, l.valor, vemMarcada(l)]).toEqual([3000, 500, 2500, true]);
  });
  it("vale maior que o valor a pagar: a pagar zero, e o resto fica previsto", () => {
    const l = linhaDe({ vales: [vale({ valor: 3500 })] });
    expect([l.vale, l.valor, sobraDosVales(l.vales), vemMarcada(l)]).toEqual([3000, 0, 500, false]);
  });
  it("já gerada: vale o que foi descontado nela, e o vale novo não entra", () => {
    const conta = { id: "c", numero: "CP-9", valor: 2500, status: "PENDENTE", paga: false };
    const l = linhaDe({ lancadas: [{ chave: "SALARIO:ana", valorFolha: 3000, conta }], vales: [vale({ valor: 500, descontos: [{ competencia: "2026-11", valor: 500 }] }), vale({ id: "v2", valor: 200 })] });
    expect([l.vale, l.valor, l.valorAntes]).toEqual([500, 2500, null]);
  });
  it("benefício no cartão: uma conta só; direto: uma para a pessoa, sigilosa, e a do cartão sem ela", () => {
    const com = (diretos?: FotoDoColaborador["diretos"]) => montarPrevia({ competencia: "2026-11", config: CFG, fotos: [foto({ beneficios: { vt: 0, va: 400, plano: 0, outros: 0 }, custoTotal: 3400, diretos }), foto({ colaboradorId: "bia", nome: "Bia", beneficios: { vt: 0, va: 300, plano: 0, outros: 0 }, custoTotal: 3300 })] });
    const va = (p: ReturnType<typeof com>) => p.linhas.filter((l) => l.item === "VA").map((l) => [l.chave, l.valor, l.favorecido, vemMarcada(l)]);
    expect(va(com())).toEqual([["VA", 700, "", true]]);
    expect(va(com(["VA"]))).toEqual([["VA", 300, "", true], ["VA:ana", 400, "Ana", true]]);
    expect(com(["VA"]).totais.diferenca).toBe(0);
  });
  it("o benefício que já nasceu direto continua da pessoa, mesmo com a escolha trocada depois", () => {
    const conta = { id: "c", numero: "CP-9", valor: 400, status: "PENDENTE", paga: false };
    const p = montarPrevia({ competencia: "2026-11", config: CFG, fotos: [foto({ beneficios: { vt: 0, va: 400, plano: 0, outros: 0 }, custoTotal: 3400 })], lancadas: [{ chave: "VA:ana", valorFolha: 400, conta }] });
    expect(p.linhas.map((l) => [l.chave, !!l.lancada])).toEqual([["SALARIO:ana", false], ["VA:ana", true]]);
  });
  it("só o pró-labore: a conta inteira é da categoria dele; com salário, cada item na sua", () => {
    const pro = { nome: "Pró-labore", valor: 5000, categoriaId: "Pró-labore" };
    expect(linhaDe({ fotos: [foto({ base: 0, fixos: [pro], custoTotal: 5000 })] })).toMatchObject({ categoriaId: "Pró-labore", valor: 5000 });
    const l = linhaDe({ fotos: [foto({ fixos: [{ nome: "Assiduidade", valor: 150, categoriaId: "Gratificações e Benefícios" }, { nome: "Comissão", valor: 350, categoriaId: "Comissões de Serviços / Obras" }], custoTotal: 3500 })] });
    expect(l.valor).toBe(3500);
    expect(rateioDaConta(l, CFG).map((r) => [r.categoriaId, r.valor])).toEqual([["Salários", 3000], ["Gratificações e Benefícios", 150], ["Comissões de Serviços / Obras", 350]]);
  });
});

describe("item fixo no custo", () => {
  it("entra na remuneração; o encargo só sobre os que levam", () => {
    const c = calcularCusto({ regime: "CLT", salario: 3000, itensFixos: [{ valor: 200, comEncargos: true }, { valor: 1000, comEncargos: false }] }, [{ nome: "FGTS", percentual: 8 }]);
    expect([c.fixos, c.remuneracao, c.encargos, c.total]).toEqual([1200, 4200, 256, 4456]);
  });
  it("pró-labore se reconhece pelo nome, com e sem acento", () => {
    expect(["Pró-labore", "pro labore", "PRÓ-LABORE sócio", "Assiduidade"].map(ehProLabore)).toEqual([true, true, true, false]);
  });
});
