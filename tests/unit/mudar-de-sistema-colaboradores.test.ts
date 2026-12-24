/**
 * Mudar de sistema: a lista de colaboradores do Field Control. Quem já saiu não entra ativo na equipe, e a função com o
 * nome do sistema anterior é reconhecida.
 */
import { describe, expect, it } from "vitest";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";

const CPF = "529.982.247-25";
const CPF_2 = "111.444.777-35";
const ctx = (existentes: [string, string][] = []) => ({ existentes: new Map(existentes), refs: {}, podeAtualizar: true, mapas: {} }) as any;
const analise = (cab: string[], linhas: (string | null)[][], c = ctx()) => analisar([cab, ...linhas], IMPORTACOES.colaboradores, c);

describe("quem já saiu", () => {
  const cab = ["Situação", "Nome", "CPF", "Telefone", "Demissão"];
  it.each([["Inativo", null], ["Desligada", null], ["Ativo", "10/03/2024"], [null, "2024-03-10"]])("situação %s e demissão %s: fica de fora, com o motivo", (situacao, demissao) => {
    const a = analise(cab, [[situacao, "Ana Reis", CPF, "62999990000", demissao], ["Ativo", "Beto Lima", CPF_2, "62999990001", null]]);
    expect(a.linhas.map((l) => [l.status, l.erros])).toEqual([["fora", ["Desligado no sistema anterior: não entra na equipe."]], ["criar", []]]);
  });
  it("com a demissão marcada para depois, ainda é da equipe; quem já está no Frivo segue atualizando", () => {
    expect(analise(cab, [["Ativo", "Ana Reis", CPF, "62999990000", "10/03/2090"]]).linhas[0].status).toBe("criar");
    expect(analise(cab, [["Inativo", "Ana Reis", CPF, "62999990000", null]], ctx([["cpf:52998224725", "t1"]])).linhas[0].status).toBe("atualizar");
  });
  it("a coluna que não veio não muda nada", () => {
    const a = analise(["Nome", "CPF", "Telefone"], [["Ana Reis", CPF, "62999990000"]]);
    expect([a.linhas[0].status, a.colunasIgnoradas]).toEqual(["criar", []]);
  });
});

describe("a função com o nome do sistema anterior", () => {
  it.each([["Técnico", "TECNICO_CAMPO"], ["Refrigerista", "TECNICO_CAMPO"], ["Vendedora", "ADMINISTRATIVO"], ["Proprietário", "ADMINISTRATIVO"], ["Sócia", "ADMINISTRATIVO"], ["Recepcionista", "ADMINISTRATIVO"], ["Motorista", "MOTORISTA"]])("%s", (funcao, tipo) => {
    const l = analise(["Nome", "CPF", "Telefone", "Função"], [["Ana Reis", CPF, "62999990000", funcao]]).linhas[0];
    expect([l.erros, l.dados?.tipo]).toEqual([[], tipo]);
  });
  it("a que não se reconhece continua dizendo as opções", () => {
    expect(analise(["Nome", "CPF", "Função"], [["Ana Reis", CPF, "Astronauta"]]).linhas[0].erros[0]).toMatch(/^funcao “Astronauta” não existe\. Opções válidas:/);
  });
});
