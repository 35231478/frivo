import { describe, expect, it } from "vitest";
import { comRegraAutomatica, detalharRetencoes, ehMista, montarRetencoes, retencaoDeCadaServico, retencoesDaFatura } from "@/lib/financeiro/retencao-por-servico";
import { calcularRetencoes, resumoRetencoes, textoAliquota, type RetencoesDoServico } from "@/lib/financeiro/retencoes";
import { agruparNotas, type ItemEmissao } from "@/lib/nfse/nota";
import { totaisDaNota } from "@/lib/nfse/totais-nota";

/** Cada serviço com a sua retenção: a fatura cobra a soma das notas, no centavo (mês de quem emite nota) */
type S = RetencoesDoServico & { cod: string };
const linha = (valorTotal: number, servico: S | null, tipo = "SERVICO") => ({ tipo, valorTotal, servico });
const fatura = (linhas: ReturnType<typeof linha>[], desconto = 0) => {
  const valorTotal = Math.round(linhas.reduce((s, l) => s + l.valorTotal, 0) * 100) / 100;
  return { valorTotal, valorLiquido: Math.round((valorTotal - desconto) * 100) / 100, itens: linhas };
};
/** Monta e devolve a fatura como fica no banco */
function gravar(linhas: ReturnType<typeof linha>[], desconto = 0, auto = {}) {
  const f = fatura(linhas, desconto);
  const r = montarRetencoes(f, comRegraAutomatica(retencaoDeCadaServico(linhas, 5), auto), linhas.map((l) => l.servico?.cod ?? ""));
  return { r, m: { ...f, ...r.campos, valorRetencoes: r.total, itens: linhas.map((l, i) => ({ tipo: l.tipo, valorTotal: l.valorTotal, servico: l.servico ? { retInss: l.servico.retInss } : null, ...r.itens[i] })) } };
}
/** O líquido que as notas somam, com a retenção que cada uma leva */
function liquidoDasNotas(linhas: ReturnType<typeof linha>[], desconto: number, m: ReturnType<typeof gravar>["m"]) {
  const d = detalharRetencoes(m);
  const itens: ItemEmissao[] = linhas.map((l, i) => ({
    id: `i${i}`, tipo: l.tipo, descricao: `Item ${i}`, quantidade: 1, valorTotal: l.valorTotal,
    servico: l.servico && { id: `s${i}`, nome: `S${i}`, codigoLc116: "14.01", codigoMunicipal: l.servico.cod, aliquotaISS: Number(l.servico.aliquotaISS ?? 5), issRetido: !!l.servico.issRetido },
  } as ItemEmissao));
  const notas = agruparNotas(itens, desconto, { aliquotaPadrao: 5, cnaeEmpresa: null, retencoes: d }, { medicaoNumero: "MED-1" });
  return { notas, liquido: Math.round(notas.reduce((s, g) => s + totaisDaNota({ valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, aliquotaIss: g.aliquota, issRetido: g.retido, retencoes: g.retencoes }).liquido, 0) * 100) / 100 };
}

describe("cada serviço com a sua retenção", () => {
  it("três serviços com ISS retido de 5%, 3% e 2%: a conta cobra a soma das três notas", () => {
    const l = [linha(850.33, { cod: "A", issRetido: true, aliquotaISS: 5 }), linha(420.17, { cod: "B", issRetido: true, aliquotaISS: 3 }), linha(371.45, { cod: "C", issRetido: true, aliquotaISS: 2 })];
    const { r, m } = gravar(l);
    expect(r.mista).toBe(true);
    expect(r.campos.retIssAliquota).toBeNull();
    expect(r.itens.map((i) => i.aliquotaISS)).toEqual([5, 3, 2]);
    expect(r.total).toBe(62.56); // 42,52 + 12,61 + 7,43
    const d = detalharRetencoes(m);
    expect([d.total, textoAliquota(d.linhas[0])]).toEqual([62.56, "5%, 3% e 2%"]);
    expect(resumoRetencoes(d, (v) => v.toFixed(2))).toBe("ISS retido 5%, 3% e 2% (−62.56)");
    const { notas, liquido } = liquidoDasNotas(l, 0, m);
    expect(notas).toHaveLength(3);
    expect(liquido).toBe(retencoesDaFatura(m).liquido);
  });

  it("só um dos serviços retém: a retenção não some da fatura", () => {
    const l = [linha(500, { cod: "A", issRetido: true, aliquotaISS: 5 }), linha(300, { cod: "B", aliquotaISS: 5 })];
    const { r, m } = gravar(l);
    expect([r.total, r.itens.map((i) => i.aliquotaISS)]).toEqual([25, [5, null]]);
    expect(detalharRetencoes(m).linhas[0].porItem).toEqual([{ aliquota: 5, valor: 25 }, { aliquota: null, valor: 0 }]);
    expect(liquidoDasNotas(l, 0, m).liquido).toBe(775);
  });

  it("órgão público com as federais num serviço e INSS da obra no outro: duas notas, cada uma com a sua", () => {
    const manutencao: S = { cod: "A", issRetido: true, aliquotaISS: 5, retIr: true, aliquotaIR: 1.2, retPis: true, aliquotaPIS: 0.65, retCofins: true, aliquotaCOFINS: 3, retCsll: true, aliquotaCSLL: 1 };
    const obra: S = { cod: "A", issRetido: true, aliquotaISS: 5, retInss: true, aliquotaINSS: 11 };
    const l = [linha(5000, manutencao), linha(2000, obra)];
    const { r, m } = gravar(l);
    // O ISS é igual nos dois: fica na fatura, como sempre
    expect([r.campos.retIssAliquota, r.campos.retInssAliquota, r.campos.retIrAliquota]).toEqual([5, 11, null]);
    expect(r.total).toBe(862.5); // 350 + 60 + 32,50 + 150 + 50 + 220
    const { notas, liquido } = liquidoDasNotas(l, 0, m);
    expect(notas.map((g) => g.retencoes.map((x) => [x.chave, x.aliquota, x.valor]))).toEqual([
      [["ir", 1.2, 60], ["pis", 0.65, 32.5], ["cofins", 3, 150], ["csll", 1, 50]], [["inss", 11, 220]],
    ]);
    expect(notas.map((g) => g.rotulo)).toEqual(["Código A (LC 116 14.01) · ISS 5% retido · com IR, PIS, COFINS, CSLL", "Código A (LC 116 14.01) · ISS 5% retido · com INSS"]);
    expect(liquido).toBe(6137.5);
  });

  it("com desconto e produto na fatura, o produto não retém e cada centavo fecha", () => {
    const l = [linha(333.33, { cod: "A", issRetido: true, aliquotaISS: 5, retIr: true, aliquotaIR: 1.5 }), linha(333.33, { cod: "B", issRetido: true, aliquotaISS: 2 }), linha(100, null, "PRODUTO"), linha(333.34, { cod: "C", aliquotaISS: 5 })];
    const { m } = gravar(l, 77.77);
    const { liquido } = liquidoDasNotas(l, 77.77, m);
    const d = retencoesDaFatura(m);
    const produto = Math.round((100 - 7.07) * 100) / 100; // a parte do desconto do produto
    expect(Math.round((liquido + produto) * 100)).toBe(Math.round(d.liquido * 100));
    expect(d.linhas.reduce((s, x) => s + Math.round(x.valor * 100), 0)).toBe(Math.round(m.valorRetencoes * 100));
    for (const x of d.linhas) expect(x.porItem![2]).toEqual({ aliquota: null, valor: 0 });
  });

  it("a mesma retenção em todos fica como sempre: a alíquota na fatura e nada nos itens", () => {
    const l = [linha(1000, { cod: "A", issRetido: true, aliquotaISS: 5, retIr: true, aliquotaIR: 1.5 }), linha(500, { cod: "A", issRetido: true, aliquotaISS: 5, retIr: true, aliquotaIR: 1.5 })];
    const { r, m } = gravar(l);
    expect([r.mista, r.itens, r.campos.retIssAliquota, r.campos.retIrAliquota, r.total]).toEqual([false, [{}, {}], 5, 1.5, 97.5]);
    expect(detalharRetencoes(m)).toEqual(calcularRetencoes(1500, { iss: 5, ir: 1.5 }));
  });

  it("o mesmo ISS em notas separadas: a fatura soma o ISS de cada nota, e não o do total", () => {
    // 0,425 + 0,425 = 0,86 nas notas; 0,85 no total
    const l = [linha(8.5, { cod: "A", issRetido: true, aliquotaISS: 5 }), linha(8.5, { cod: "B", issRetido: true, aliquotaISS: 5 })];
    const { r, m } = gravar(l);
    expect([r.mista, r.campos.retIssAliquota, r.total]).toEqual([false, 5, 0.86]);
    expect(detalharRetencoes(m).linhas).toMatchObject([{ chave: "iss", aliquota: 5, valor: 0.86 }]);
    expect(liquidoDasNotas(l, 0, m).liquido).toBe(retencoesDaFatura(m).liquido);
  });

  it("a regra automática vale para quem o serviço não marca, sem mexer no que ele marca", () => {
    const l = [linha(5000, { cod: "A", retIr: true, aliquotaIR: 1 }), linha(1000, { cod: "B" })];
    const { r } = gravar(l, 0, { ir: 1.5, pis: 0.65 });
    expect(r.itens.map((i) => i.aliquotaIR)).toEqual([1, 1.5]);
    expect([r.campos.retPisAliquota, r.total]).toEqual([0.65, 104]); // 50 + 15 + 39
  });

  it("fatura antiga: o item guarda a alíquota do cadastro, mas quem vale é a fatura", () => {
    const itens = [{ tipo: "SERVICO", valorTotal: 1000, aliquotaISS: 5, aliquotaIR: 1.5 }, { tipo: "SERVICO", valorTotal: 1000, aliquotaISS: 2 }];
    expect(detalharRetencoes({ valorTotal: 2000, valorLiquido: 2000, valorRetencoes: 0, itens }).total).toBe(0);
    const comIss = detalharRetencoes({ valorTotal: 2000, valorLiquido: 2000, retIssAliquota: 5, valorRetencoes: 100, itens });
    expect([comIss.total, ehMista(comIss)]).toEqual([100, false]);
    // Total que não fecha com nada: pelas alíquotas da fatura, como sempre foi
    expect(detalharRetencoes({ valorTotal: 2000, valorLiquido: 2000, retIssAliquota: 5, valorRetencoes: 777, itens })).toEqual(calcularRetencoes(2000, { iss: 5 }));
  });

  it("o INSS de parte dos serviços é achado pelo cadastro; se ele mudou, pelo único conjunto que fecha", () => {
    const l = [linha(1000, { cod: "A", retInss: true, aliquotaINSS: 11 }), linha(700, { cod: "B" })];
    const { m } = gravar(l);
    expect(detalharRetencoes(m).linhas[0].porItem!.map((p) => p.valor)).toEqual([110, 0]);
    const mudou = { ...m, itens: m.itens.map((i, k) => ({ ...i, servico: { retInss: k === 1 } })) };
    expect(detalharRetencoes(mudou).linhas[0].porItem!.map((p) => p.valor)).toEqual([110, 0]);
  });

  it("dois serviços de mesmo valor e só um retém o INSS pela cidade dele: o total cobrado fica, sem reter nos dois", () => {
    const l = [linha(800, { cod: "A", retInss: true, aliquotaINSS: 11 }), linha(800, { cod: "B" })];
    const { m } = gravar(l);
    // O cadastro geral do serviço não marca o INSS: quem mandou reter foi a cidade
    const d = detalharRetencoes({ ...m, itens: m.itens.map((i) => ({ ...i, servico: { retInss: false } })) });
    expect([d.total, d.linhas[0].porItem!.map((p) => p.valor)]).toEqual([88, [88, 0]]);
  });
});
