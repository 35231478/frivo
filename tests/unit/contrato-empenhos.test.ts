/**
 * Empenhos do contrato público (lib/contratos/empenhos): o saldo calculado, o aviso sem travar, a glosa e o SQL do PR; e a
 * tela, que o contrato particular não tem. Massa fictícia.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { avisoDeSaldo, empenhoSchema, faturadoDoEmpenho, glosaDaFatura, saldoDoEmpenho, totaisDosEmpenhos, type EmpenhoParaVer } from "@/lib/contratos/empenhos";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";

const ne = (x: Partial<EmpenhoParaVer> = {}): EmpenhoParaVer => ({ id: "e", numero: "2027NE000123", tipo: "ESTIMATIVO", data: "2027-01-15", valor: 12000, valorAnulado: 0, observacao: null, arquivoNome: null, faturado: 0, saldo: 12000, faturas: [], ...x });
const html = (e: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(e).replace(/\u00a0/g, " ");

describe("o saldo do empenho", () => {
  it("valor − anulado − faturas; a cancelada devolve o saldo", () => {
    const faturado = faturadoDoEmpenho([{ status: "PAGO", valorLiquido: 1000.1 }, { status: "NF_EMITIDA", valorLiquido: 900.2 }, { status: "CANCELADA", valorLiquido: 5000 }]);
    expect(faturado).toBe(1900.3);
    expect(saldoDoEmpenho({ valor: 12000, valorAnulado: 100 }, faturado)).toBe(9999.7);
    expect(totaisDosEmpenhos([ne({ valorAnulado: 2000, faturado: 1000, saldo: 9000 }), ne({ valor: 500, saldo: 500 })])).toEqual({ empenhado: 10500, faturado: 1000, saldo: 9500 });
  });
  it("passou do empenho: avisa quanto; no limite exato, não", () => {
    expect(avisoDeSaldo(ne({ saldo: 0 }))).toBeNull();
    expect(avisoDeSaldo(ne({ saldo: -250.5 }))?.replace(/\u00a0/g, " ")).toContain("2027NE000123 em R$ 250,50");
  });
  it("a glosa é o desconto além do desconto do contrato", () => { expect(glosaDaFatura(150, 50)).toBe(100); expect(glosaDaFatura(50, 50)).toBe(0); expect(glosaDaFatura(0, 50)).toBe(0); });
});

describe("o formulário do empenho (multipart: tudo é texto)", () => {
  const ok = { numero: " 2027NE000123 ", tipo: "", data: "2027-01-15", valor: "12000.50", valorAnulado: "", observacao: "" };
  it("limpa os espaços e aceita o opcional vazio", () => expect(empenhoSchema.parse(ok)).toEqual({ numero: "2027NE000123", tipo: null, data: "2027-01-15", valor: 12000.5, valorAnulado: 0, observacao: null }));
  it("recusa no campo certo", () => {
    for (const [campo, x] of [["numero", { numero: " " }], ["data", { data: "15/01/2027" }], ["data", { data: "2027-02-31" }], ["valor", { valor: "" }], ["valor", { valor: "0" }], ["valorAnulado", { valorAnulado: "99999" }], ["tipo", { tipo: "OUTRO" }]] as const) {
      const r = empenhoSchema.safeParse({ ...ok, ...x });
      expect(r.success, campo).toBe(false); expect(r.error!.issues.map((i) => i.path[0]), campo).toContain(campo);
    }
  });
});

describe("o motivo da glosa no documento da fatura", () => {
  const p = (glosaMotivo: string | null, valorLiquido: number) => ({
    medicao: { numero: "MED-1", tipo: "MENSAL_FIXO", status: "PC_RECEBIDO", criadoEm: new Date("2027-02-01T12:00:00Z"), valorTotal: 100, descontoValor: 0, descontoPercent: 0, valorLiquido, itens: [], glosaMotivo },
    empresa: { nome: "Clima Fictícia", cnpj: "11222333000181" }, cliente: { nome: "Prefeitura Fictícia", cpfCnpj: null },
  });
  it("sai embaixo do desconto; sem motivo ou sem desconto, nada", () => {
    expect(html(createElement(MedicaoDocumento, p("Visita não realizada", 90)))).toContain("Motivo da glosa: Visita não realizada");
    expect(html(createElement(MedicaoDocumento, p(null, 90)))).not.toContain("glosa");
    expect(html(createElement(MedicaoDocumento, p("Visita não realizada", 100)))).not.toContain("glosa");
  });
});

describe("o SQL do PR", () => {
  const sql = readFileSync("prisma/sql/2027-07-17_contrato_publico_2_empenhos.sql", "utf8").replace(/--.*$/gm, "");
  it("só acrescenta, e pode rodar de novo", () => {
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER TYPE|ALTER COLUMN)\b(?! (CASCADE|SET))/i);
    for (const [cria, guarda] of [["ADD COLUMN", "ADD COLUMN IF NOT EXISTS"], ["CREATE TABLE", "CREATE TABLE IF NOT EXISTS"], ["ADD CONSTRAINT", "duplicate_object"]]) expect(sql.split(cria).length, cria).toBe(sql.split(guarda).length);
    expect(sql.match(/CREATE (UNIQUE )?INDEX/g)?.length).toBe(sql.match(/INDEX IF NOT EXISTS/g)?.length);
  });
  it("cobre as colunas do schema", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8"), modelo = schema.slice(schema.indexOf("model ContratoEmpenho {"), schema.indexOf('@@map("contrato_empenhos")'));
    const colunas = [...modelo.matchAll(/^  (\w+)\s+(?:String|DateTime|Decimal|Int|Boolean)\??(?: .*)?$/gm)].map((m) => /@map\("(\w+)"\)/.exec(m[0])?.[1] ?? m[1]);
    expect(colunas).toHaveLength(19);
    for (const c of colunas) expect(sql, c).toContain(`"${c}"`);
  });
});
