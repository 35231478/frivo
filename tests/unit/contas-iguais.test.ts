/**
 * D-71 (lib/importacao/contas-iguais): cada conta do Frivo responde por uma linha da planilha. As contas iguais entram
 * com aviso, e no reenvio só entra a que falta, em qualquer ordem de linhas.
 */
import { describe, expect, it } from "vitest";
import { conferirIguais, erroMesmoCodigo, ligarAoFrivo, type ContaDaLinha } from "@/lib/importacao/contas-iguais";
import { chavesDaLinha, contasParaComparar, type ContaLida, type ContasNoFrivo } from "@/lib/importacao/ja-lancada";
import { CHAVE_DESPESA } from "@/lib/importacao/despesas";
import { chaveNome } from "@/lib/importacao/motor";

const conta = (id: string, o: Partial<ContaLida> = {}): ContaLida => ({
  id, numero: `CP-${id}`, pessoa: null, descricao: "Tarifa", codigoReferencia: null, vencimento: "2027-03-05", vencimentoOriginal: null, valor: 10.9, aberto: 10.9, situacao: "aberta", ...o,
});
const frivo = (...cs: ContaLida[]): ContasNoFrivo => ({ ...contasParaComparar(cs, chaveNome, CHAVE_DESPESA), tiradas: new Map(), semSaldoInicial: new Map() });
const linhas = (...ls: Partial<ContaDaLinha>[]) =>
  ls.map((o, i) => ({ linha: i + 2, conta: { lado: "pagar" as const, pessoa: null, descricao: "Tarifa", codigoReferencia: null, vencimento: "2027-03-05", valor: 10.9, ...o } }));
const ver = (ls: ReturnType<typeof linhas>, f?: ContasNoFrivo) => { const r = conferirIguais(ls, f, CHAVE_DESPESA); return { destino: [...r.destino.values()], avisos: [...r.avisos], erros: [...r.erros] }; };

describe("contas iguais na planilha", () => {
  it("duas iguais entram, e a segunda diz qual é a primeira", () => {
    expect(ver(linhas({}, { descricao: "TARIFA" }, { valor: 11 }), frivo())).toEqual({ destino: [null, null, null], avisos: [[3, "Igual à linha 2: entra também. Se é repetição, apague esta linha."]], erros: [] });
  });

  it("no reenvio, nenhuma; com uma a mais, só ela, com o número da que já está lançada", () => {
    const f = frivo(conta("1"), conta("2"));
    expect(ver(linhas({}, {}), f)).toEqual({ destino: ["1", "2"], avisos: [], erros: [] });
    expect(ver(linhas({}, {}, {}), f)).toEqual({ destino: ["1", "2", null], avisos: [[4, "Igual à linha 2, já lançada na CP-1: entra como outra conta. Se é repetição, apague esta linha."]], erros: [] });
  });

  it("a baixada na planilha fica com a baixada no Frivo, e a aberta com a aberta", () => {
    const f = frivo(conta("1", { aberto: 0, situacao: "baixada" }), conta("2"));
    expect(ver(linhas({}, { baixa: "2027-03-05" }), f).destino).toEqual(["2", "1"]);
  });

  it("com códigos diferentes são duas contas, sem aviso; a linha com código fica com a conta dele", () => {
    expect(ver(linhas({ codigoReferencia: "A" }, { codigoReferencia: "B" }), frivo()).avisos).toEqual([]);
    const f = frivo(conta("1", { codigoReferencia: "A" }), conta("2"));
    expect(ver(linhas({}, { codigoReferencia: "A" }), f).destino).toEqual(["2", "1"]);
    expect(ver(linhas({}, { codigoReferencia: "A" }), frivo(conta("1", { codigoReferencia: "A" }))).destino).toEqual([null, "1"]);
  });

  it("o mesmo código com tudo igual entra com aviso; com valor ou descrição diferente é erro", () => {
    expect(ver(linhas({ codigoReferencia: "A" }, { codigoReferencia: "A" }), frivo())).toMatchObject({ avisos: [[3, expect.stringMatching(/^Igual à linha 2: entra também/)]], erros: [] });
    expect(ver(linhas({ codigoReferencia: "A" }, { codigoReferencia: "A", valor: 20 }), frivo())).toMatchObject({ avisos: [], erros: [[3, erroMesmoCodigo(2)]] });
    // As duas já no Frivo: não há o que corrigir
    expect(ver(linhas({ codigoReferencia: "A" }, { codigoReferencia: "A", valor: 20 }), frivo(conta("1", { codigoReferencia: "A", valor: 20 }), conta("2", { codigoReferencia: "A" })))).toMatchObject({ destino: ["2", "1"], erros: [] });
  });

  it("a de março adiada para abril fica com a linha de março, e a de abril entra", () => {
    const f = frivo(conta("1", { vencimento: "2027-04-05", vencimentoOriginal: "2027-03-05" }));
    for (const ls of [linhas({ vencimento: "2027-04-05" }, {}), linhas({}, { vencimento: "2027-04-05" })]) {
      const r = ligarAoFrivo(ls, f, CHAVE_DESPESA);
      expect(ls.map((l) => [l.conta.vencimento, r.get(l.linha)]).sort()).toEqual([["2027-03-05", "1"], ["2027-04-05", null]]);
    }
  });

  it("sorteio: reconhece o maior número possível de linhas, e nenhuma conta responde por duas", () => {
    let semente = 71;
    const sorte = (n: number) => { semente = (semente * 1103515245 + 12345) % 2147483648; return Math.floor((semente / 2147483648) * n); };
    const datas = ["2027-03-05", "2027-04-05", "2027-05-05"], valores = [10, 20], codigos = [null, null, "A"];
    for (let n = 0; n < 1500; n++) {
      const cs = Array.from({ length: sorte(6) }, (_, i) => conta(String(i), { vencimento: datas[sorte(3)], vencimentoOriginal: datas[sorte(3)], valor: valores[sorte(2)], parcela: sorte(3) ? undefined : 20, codigoReferencia: codigos[sorte(3)], situacao: sorte(2) ? "aberta" : "baixada" }));
      const ls = linhas(...Array.from({ length: sorte(6) }, () => ({ vencimento: datas[sorte(3)], valor: valores[sorte(2)], parcela: sorte(3) ? undefined : 20, codigoReferencia: codigos[sorte(3)], baixa: sorte(2) ? "2027-03-01" : null })));
      const f = frivo(...cs), r = ligarAoFrivo(ls, f, CHAVE_DESPESA);
      const de = (i: number) => [...new Set(chavesDaLinha(ls[i].conta, CHAVE_DESPESA).flatMap((k) => (f.porChave.get(k) ?? []).map((c) => c.id)))];
      // O máximo, por força bruta
      const maximo = (i: number, usadas: string[]): number => (i === ls.length ? 0 : Math.max(maximo(i + 1, usadas), ...de(i).filter((id) => !usadas.includes(id)).map((id) => 1 + maximo(i + 1, [...usadas, id]))));
      const ligadas = ls.flatMap((l, i) => { const id = r.get(l.linha); if (id) expect(de(i)).toContain(id); return id ? [id] : []; });
      expect(new Set(ligadas).size).toBe(ligadas.length);
      expect(ligadas.length).toBe(maximo(0, []));
    }
  });

  it("3 mil linhas iguais contra 2.500 contas iguais: conta certo e não demora", () => {
    const f = frivo(...Array.from({ length: 2500 }, (_, i) => conta(String(i)))), inicio = Date.now();
    const r = conferirIguais(linhas(...Array.from({ length: 3000 }, () => ({}))), f, CHAVE_DESPESA);
    expect([...r.destino.values()].filter(Boolean)).toHaveLength(2500);
    expect(r.avisos.size).toBe(500);
    expect(Date.now() - inicio).toBeLessThan(10_000);
  });
});
