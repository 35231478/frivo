import { describe, expect, it } from "vitest";
import { GRUPOS_OPCIONAIS, gruposDaPessoa } from "@/lib/mensagens/parar";

describe("Minha conta: só os avisos que a pessoa recebe", () => {
  const local = { papelPortal: "LOCAL", email: "ana@loja.test", parados: [] };
  it("contato sem papel e Administrador veem todos", () => {
    expect(gruposDaPessoa({ ...local, papelPortal: null })).toEqual([...GRUPOS_OPCIONAIS]);
    expect(gruposDaPessoa({ ...local, papelPortal: "ADMINISTRADOR" })).toEqual([...GRUPOS_OPCIONAIS]);
  });
  it("o Usuário de local não vê cobrança, recibo nem pedido de compra", () => {
    expect(gruposDaPessoa(local)).toEqual(["VISITA", "ORCAMENTO"]);
  });
  it("o que ele já desligou continua à vista, para religar", () => {
    expect(gruposDaPessoa({ ...local, parados: ["PAGAMENTO"] })).toEqual(["VISITA", "ORCAMENTO", "PAGAMENTO"]);
  });
  it("com o e-mail em Compras vê o pedido; nas cópias do cliente, vê todos", () => {
    expect(gruposDaPessoa({ ...local, comprasEmail: " Ana@Loja.test " })).toEqual(["VISITA", "ORCAMENTO", "PEDIDO"]);
    expect(gruposDaPessoa({ ...local, copias: ["ANA@loja.test"] })).toEqual([...GRUPOS_OPCIONAIS]);
  });
});
