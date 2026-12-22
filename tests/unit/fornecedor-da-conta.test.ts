/** fornecedorDaConta: o que a lista do pagar mostra como fornecedor (com o aviso "(sem cadastro)" só para o texto antigo) */
import { describe, expect, it } from "vitest";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";

describe("fornecedorDaConta", () => {
  const ligado = { id: "f1", nome: "Refrigás", documento: "45997418000153", ativo: true };
  it("ligado ao cadastro: o nome e o documento do cadastro", () => {
    expect(fornecedorDaConta({ fornecedorId: "f1", fornecedor: "antigo", fornecedorCadastro: ligado })).toEqual({ ...ligado, semCadastro: false });
  });
  it("texto antigo sem vínculo: o texto, com o aviso", () => {
    expect(fornecedorDaConta({ fornecedor: "Fornecedor a definir" })).toMatchObject({ id: null, nome: "Fornecedor a definir", semCadastro: true });
  });
  it("sem fornecedor: o traço, sem aviso", () => {
    expect(fornecedorDaConta({ fornecedor: "" })).toMatchObject({ id: null, nome: "—", semCadastro: false });
  });
  it("VF-18: reembolso do colaborador (tecnicoId): o nome do colaborador, sem o aviso de cadastro", () => {
    expect(fornecedorDaConta({ fornecedor: "Rafael Moura", tecnicoId: "t1" })).toMatchObject({ id: null, nome: "Rafael Moura", semCadastro: false });
  });
});
