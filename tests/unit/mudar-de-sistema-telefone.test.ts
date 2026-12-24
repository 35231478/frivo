/** Mudar de sistema: o telefone sem DDD entrava calado, e o WhatsApp nunca chegava nele. A prévia passa a apontar a linha. */
import { describe, expect, it } from "vitest";
import { avisosDeTelefone } from "@/lib/importacao/aviso-telefone";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";

const ctx = (existentes = new Map(), atuais?: Map<string, Record<string, string>>) => ({ existentes, refs: {}, podeAtualizar: true, mapas: {}, atuais }) as any;

describe("telefone sem DDD", () => {
  it("entra como está, com o aviso na linha", () => {
    const a = analisar([["nome", "telefone", "celular"], ["Padaria", "99204-5004", ""], ["Clínica", "(62) 3201-1000", "+55 62 99109-3009"], ["Hotel", "", "3201 1000"]], IMPORTACOES.clientes, ctx());
    expect(a.linhas.map((l) => [l.status, l.avisos ?? []])).toEqual([
      ["criar", ["telefone: “99204-5004” está sem o DDD."]], ["criar", []], ["criar", ["celular: “3201 1000” está sem o DDD."]],
    ]);
    expect([a.linhas[0].dados?.telefone, a.resumo.avisos]).toEqual(["99204-5004", 2]);
  });
  it("vale também para fornecedores e colaboradores", () => {
    const f = analisar([["nome", "telefone"], ["Posto", "99260-5060"]], IMPORTACOES.fornecedores, ctx());
    expect(f.linhas[0].avisos).toEqual(["telefone: “99260-5060” está sem o DDD."]);
  });
  it("0800, 4004 e 3003 não têm DDD; vazio e número de fora também não avisam", () => {
    for (const t of ["0800 123 4567", "4004-1234", "3003 5678", "", "+1 415 555 0100", "(62) 3201-1000 ramal 12"]) expect(avisosDeTelefone({ telefone: t }), t).toEqual([]);
    expect(avisosDeTelefone(undefined)).toEqual([]);
  });
  it("dois números na mesma célula", () => {
    expect(avisosDeTelefone({ telefone: "(62) 3405-6005 / (62) 99305-7005" })).toEqual(["telefone: “(62) 3405-6005 / (62) 99305-7005” tem mais de um número. Deixar um só."]);
  });
});
