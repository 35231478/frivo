/**
 * Ensaio da virada (24/12/2026): "Data do saldo está ligada à coluna 'Data do saldo', que parece ser a errada". A coluna
 * era a certa; a data é que ainda não tinha chegado. Só o valor que não se lê acusa coluna trocada. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { errosPorColuna } from "@/lib/importacao/formato-coluna";

const linhas = (n: number, erro: string, fora = 0) => [
  ...Array.from({ length: n }, () => ({ status: "erro", erros: [erro] })), ...Array.from({ length: fora }, () => ({ status: "fora", erros: [] })),
];
const de = (coluna: string, erro: string, n = 4, fora = 0) => errosPorColuna(linhas(n, `${coluna}: ${erro}`, fora), [coluna])[0];

describe("errosPorColuna: coluna trocada", () => {
  it("valor que não se lê em quase toda linha: a coluna parece trocada", () => {
    expect(de("cnpj_cpf", "“Rua das Flores” não é um CNPJ nem CPF válido.")).toEqual({ coluna: "cnpj_cpf", linhas: 4, trocada: true });
    expect(de("data_inicio", "“Banco Sul” não é uma data. Use dd/mm/aaaa.").trocada).toBe(true);
  });
  it.each([
    ["data_do_saldo", "não pode ser uma data futura."],
    ["numero", "o CT-103 já está no Frivo e mudou: valor mensal: 562,70 no Frivo, 589,88 na planilha."],
    ["numero", "o contrato CT-103 já existe. A planilha só cadastra contratos novos — para alterar, use a tela do contrato."],
    ["data_fim", "antes da data de início."],
    ["cnpj_cpf", "nenhum cliente com o documento 11.222.333/0001-81 nesta empresa. Importe os clientes antes."],
  ])("%s lida e recusada por uma regra (%s): conta as linhas, sem acusar a coluna", (coluna, erro) => {
    expect(de(coluna, erro, 6, 33)).toEqual({ coluna, linhas: 6, trocada: false });
  });
  it("uma regra em poucas linhas não esconde a coluna que não se lê", () => {
    const l = [...linhas(9, "data_inicio: “x” não é uma data. Use dd/mm/aaaa."), ...linhas(1, "data_inicio: não pode ser uma data futura.")];
    expect(errosPorColuna(l, ["data_inicio"])[0]).toEqual({ coluna: "data_inicio", linhas: 10, trocada: true });
  });
});
