/** Vários arquivos de uma vez: o cadastro de cada planilha (colunas, nome do arquivo e da aba) e a ordem de entrada. */
import { describe, expect, it } from "vitest";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { linhasModelo } from "@/lib/importacao/motor";
import { assuntosLiberados, DEPENDE, foraDaOrdem, ORDEM, posicao, reconhecer, type Assunto } from "@/lib/importacao/reconhecer";

const de = (cabecalho: string, arquivo = "planilha.xlsx", aba = "") => {
  const c = cabecalho.split("|");
  return reconhecer([{ nome: aba, tabela: [c, c.map(() => "x"), c.map(() => "y")] }], arquivo);
};
const CA_PESSOA = "Nome|Razão social|CNPJ / CPF / ID Estrangeiro|Data de criação|Observações|E-mail principal|Telefone principal|CEP|Estado|Cidade|Endereço|Número|Bairro|Complemento";
const FIELD_LOCAL = "Cliente|Nome|CEP|Endereço|Número|Complemento|Bairro|Cidade|Estado";

describe("reconhecer a planilha", () => {
  it("o modelo de cada cadastro, com o nome com que é baixado", () => {
    for (const a of ORDEM) if (a !== "lancamentos") {
      const { cabecalho, exemplo } = linhasModelo(IMPORTACOES[a]);
      expect(reconhecer([{ nome: "", tabela: [cabecalho, exemplo] }], `modelo-${a}.xlsx`), a).toEqual({ assunto: a, linhas: 1 });
    }
  });
  it("arquivo exportado de outro sistema: pelas colunas, e entre pessoas pelo nome do arquivo ou da aba", () => {
    expect(de(CA_PESSOA, "Clientes.xlsx").assunto).toBe("clientes");
    expect(de(`${CA_PESSOA}|Código do fornecedor`, "ca-fornecedores.xlsx").assunto).toBe("fornecedores");
    expect(de(`${CA_PESSOA}|Código do fornecedor`, "export.xlsx", "Fornecedores")).toEqual({ assunto: "fornecedores", linhas: 2 });
    expect(de(FIELD_LOCAL, "Localizações.xlsx").assunto).toBe("unidades");
    expect(de("Data prevista|Descrição|Valor|Categoria|Nome do cliente|Situação", "contas-a-receber.xlsx").assunto).toBe("lancamentos");
  });
  it("na dúvida, não escolhe: a coluna Cliente ou Código do fornecedor desmente a lista de clientes", () => {
    // Sem o nome do arquivo: ou reconhece certo, ou pergunta (depende dos apelidos de coluna de cada cadastro); nunca outro
    expect([null, "unidades"]).toContain(de(FIELD_LOCAL).assunto);
    expect([null, "clientes"]).toContain(de(CA_PESSOA).assunto);
    expect(de(`${CA_PESSOA}|Código do fornecedor`).assunto).toBeNull();
    expect(de("Nome|CPF/CNPJ|E-mail|Telefone").assunto).toBeNull();
    expect(de("Abacaxi|Banana").assunto).toBeNull();
  });
  it("o nome do arquivo não vence colunas de outro cadastro", () => {
    expect(de("Código|Produto|Quantidade|Custo unitário", "saldo do cliente João.xlsx").assunto).toBe("estoque");
  });
});

describe("ordem de entrada", () => {
  it("quem é citado entra antes de quem cita, e todo cadastro do motor está na ordem", () => {
    for (const [a, antes] of Object.entries(DEPENDE)) for (const b of antes) expect(posicao(b), `${b} antes de ${a}`).toBeLessThan(posicao(a as Assunto));
    expect(foraDaOrdem()).toEqual([]);
  });
  it("só entra o que a permissão e o módulo liberam", () => {
    expect(assuntosLiberados((m) => m === "clientes", () => true)).toEqual(["clientes", "unidades", "contatos"]);
    expect(assuntosLiberados((m, a) => m === "financeiro" && a === "contasReceber", () => true)).toContain("lancamentos");
    expect(assuntosLiberados(() => true, (m) => m !== "financeiro")).not.toContain("lancamentos");
  });
});
