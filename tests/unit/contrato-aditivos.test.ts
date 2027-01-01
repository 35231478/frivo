/**
 * Termos aditivos e apostilas do contrato público (lib/contratos/aditivos): as regras de cada tipo, o número sugerido, o
 * aviso de que o contrato ainda está como antes, e o SQL do PR. Massa fictícia.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aditivoSchema, numeroSugerido, oQueFaltaNoContrato, variacao, type AditivoParaVer } from "@/lib/contratos/aditivos";

const termo = (x: Partial<AditivoParaVer> = {}): AditivoParaVer => ({ id: "a", numero: "1º Termo Aditivo", tipo: "PRAZO", assinadoEm: null, valeDesde: "2028-01-11", dataFimAnterior: null, dataFimNova: null, valorAnterior: null, valorNovo: null, equipamentos: [], motivo: null, arquivoNome: null, ...x });
const ok = { numero: "1º Termo Aditivo", tipo: "PRAZO", assinadoEm: "2027-12-20", valeDesde: "2028-01-11", dataFimAnterior: "2028-01-10", dataFimNova: "2029-01-10", valorAnterior: "1000", valorNovo: "", equipamentos: "[]", motivo: "" };

describe("o formulário do termo (multipart: tudo é texto)", () => {
  it("guarda só o que o tipo muda", () => {
    expect(aditivoSchema.parse(ok)).toMatchObject({ dataFimNova: "2029-01-10", valorAnterior: null, valorNovo: null, motivo: null, equipamentos: [] });
    expect(aditivoSchema.parse({ ...ok, tipo: "ACRESCIMO", valorNovo: "1200" })).toMatchObject({ dataFimAnterior: null, dataFimNova: null, valorAnterior: 1000, valorNovo: 1200 });
    expect(aditivoSchema.parse({ ...ok, tipo: "PRAZO_E_VALOR", valorNovo: "1200", equipamentos: '[{"equipamentoId":"x","nome":"não vale o nome da tela","movimento":"ENTROU"}]' }))
      .toMatchObject({ dataFimNova: "2029-01-10", valorNovo: 1200, equipamentos: [{ equipamentoId: "x", movimento: "ENTROU" }] });
  });
  it("recusa no campo certo", () => {
    const casos: [string, object][] = [
      ["dataFimNova", { dataFimNova: "" }], ["dataFimNova", { dataFimNova: "2028-01-10" }], ["valorNovo", { tipo: "ACRESCIMO" }], ["valorNovo", { tipo: "ACRESCIMO", valorNovo: "900" }],
      ["valorNovo", { tipo: "SUPRESSAO", valorNovo: "1100" }], ["valorNovo", { tipo: "APOSTILA" }], ["valeDesde", { valeDesde: "" }], ["valeDesde", { valeDesde: "2027-02-31" }], ["numero", { numero: " " }], ["tipo", { tipo: "" }], ["equipamentos", { equipamentos: "{" }],
    ];
    for (const [campo, x] of casos) {
      const r = aditivoSchema.safeParse({ ...ok, ...x });
      expect(r.success, campo).toBe(false); expect(r.error!.issues.map((i) => i.path[0]), JSON.stringify(x)).toContain(campo);
    }
    expect(aditivoSchema.safeParse({ ...ok, tipo: "APOSTILA", valorNovo: "950" }).success).toBe(true); // o índice pode ser negativo
  });
});

describe("o número sugerido e a variação", () => {
  it("termo e apostila contam separado", () => {
    const l = [termo(), termo({ tipo: "APOSTILA" }), termo({ tipo: "ACRESCIMO" })];
    expect(numeroSugerido("PRAZO", [])).toBe("1º Termo Aditivo"); expect(numeroSugerido("SUPRESSAO", l)).toBe("3º Termo Aditivo"); expect(numeroSugerido("APOSTILA", l)).toBe("2ª Apostila");
  });
  it("em %, com o sinal", () => { expect(variacao({ valorAnterior: 1000, valorNovo: 1225 })).toBe(22.5); expect(variacao({ valorAnterior: 1000, valorNovo: 900 })).toBe(-10); expect(variacao({ valorAnterior: null, valorNovo: 900 })).toBeNull(); });
});

describe("o contrato ainda está como antes do termo", () => {
  const l = [termo({ tipo: "PRAZO_E_VALOR", dataFimAnterior: "2028-01-10", dataFimNova: "2029-01-10", valorAnterior: 1000, valorNovo: 1200 })];
  const falta = (dataFim: string | null, valorMensal: number, lista = l, hoje = "2028-02-01") => oQueFaltaNoContrato(lista, { dataFim, valorMensal }, hoje).map((f) => f.falta);
  it("os equipamentos do termo que o plano ainda não acompanhou; sem plano, ou antes de o termo valer, não avisa", () => {
    const t = [termo({ tipo: "ACRESCIMO", equipamentos: [{ equipamentoId: "q3", nome: "Split 3", movimento: "ENTROU" }, { equipamentoId: "q1", nome: "Split 1", movimento: "SAIU" }] })];
    const ver = (noPlano: string[] | null, hoje = "2028-02-01") => oQueFaltaNoContrato(t, { dataFim: null, valorMensal: 1000 }, hoje, noPlano).map((f) => f.falta);
    expect([ver(["q1", "q2"]), ver(["q1", "q2", "q3"]), ver(["q2", "q3"]), ver(null), ver(["q1"], "2028-01-01")]).toEqual([["EQUIPAMENTOS"], ["EQUIPAMENTOS"], [], [], []]);
  });
  it("avisa o que falta; feito, para de avisar", () => {
    expect(falta("2028-01-10", 1000)).toEqual(["PRAZO", "VALOR"]); expect(falta("2029-01-10", 1000)).toEqual(["VALOR"]); expect(falta("2029-01-10", 1200)).toEqual([]);
  });
  it("o termo ainda não vale: não pede o valor novo antes da hora; o prazo já pode ser renovado", () => {
    expect(falta("2028-01-10", 1000, l, "2028-01-10")).toEqual(["PRAZO"]); expect(falta("2028-01-10", 1000, l, "2028-01-11")).toEqual(["PRAZO", "VALOR"]);
  });
  it("mudou para outra coisa depois (reajuste, nova renovação): não cobra; só o último termo conta", () => {
    expect(falta("2030-01-10", 1260)).toEqual([]);
    expect(falta("2028-01-10", 1000, [termo({ valeDesde: "2026-01-11", dataFimAnterior: "2028-01-10", dataFimNova: "2028-06-10" }), termo({ dataFimAnterior: "2028-06-10", dataFimNova: "2029-01-10" })])).toEqual([]);
  });
});

describe("o SQL do PR", () => {
  const sql = readFileSync("prisma/sql/2027-07-17_contrato_publico_3_aditivos.sql", "utf8").replace(/--.*$/gm, "");
  it("só acrescenta, e pode rodar de novo", () => {
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER TYPE|ALTER COLUMN)\b(?! (CASCADE|SET))/i);
    expect(sql.split("CREATE TABLE").length).toBe(sql.split("CREATE TABLE IF NOT EXISTS").length); expect(sql.split("ADD CONSTRAINT").length).toBe(sql.split("duplicate_object").length);
    expect(sql.match(/CREATE INDEX/g)?.length).toBe(sql.match(/INDEX IF NOT EXISTS/g)?.length);
  });
  it("cobre as colunas do schema", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8"), modelo = schema.slice(schema.indexOf("model ContratoAditivo {"), schema.indexOf('@@map("contrato_aditivos")'));
    const colunas = [...modelo.matchAll(/^  (\w+)\s+(?:String|DateTime|Decimal|Int|Boolean|Json)\??(?: .*)?$/gm)].map((m) => /@map\("(\w+)"\)/.exec(m[0])?.[1] ?? m[1]);
    expect(colunas).toHaveLength(22);
    for (const c of colunas) expect(sql, c).toContain(`"${c}"`);
  });
});
