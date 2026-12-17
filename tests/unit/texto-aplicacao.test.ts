import { describe, it, expect } from "vitest";
import {
  clienteSchema, tecnicoSchema, contatoClienteSchema, equipeSchema, unidadeSchema,
} from "@/lib/validations";
import { leadSiteSchema } from "@/lib/leads/criar-lead-site";
import { CADASTROS } from "@/lib/cadastros/registro";

/**
 * O servidor é a fonte da verdade: ao validar (criar/editar, lead do site, cadastros do registro) a
 * digitação já sai limpa. Nome e endereço só aparam espaços (anotação 07/12: sem correção de maiúsculas
 * e minúsculas), e-mail vai para minúsculas, observação só perde espaços. Documento não muda.
 */

describe("Schemas de cadastro gravam nome e endereço como digitados", () => {
  it("cliente: nome/fantasia/contato/endereço como digitados (aparados), e-mail minúsculo, observação intacta", () => {
    const r = clienteSchema.parse({
      tipoPessoa: "JURIDICA", nome: " TERMOFRIO  ENGENHARIA LTDA", nomeFantasia: "termofrio",
      cpfCnpj: "11444777000161", email: "  VENDAS@Termofrio.COM ", contato: "joão da silva",
      endereco: "RUA DAS FLORES", bairro: "SETOR CENTRAL", cidade: "GOIÂNIA", complemento: "sala 2",
      observacoes: "  Cliente PEDIU revisão  ",
    });
    expect(r.nome).toBe("TERMOFRIO ENGENHARIA LTDA");
    expect(r.nomeFantasia).toBe("termofrio");
    expect(r.email).toBe("vendas@termofrio.com");
    expect(r.contato).toBe("joão da silva");
    expect(r.endereco).toBe("RUA DAS FLORES");
    expect(r.bairro).toBe("SETOR CENTRAL");
    expect(r.cidade).toBe("GOIÂNIA");
    expect(r.complemento).toBe("sala 2");
    expect(r.observacoes).toBe("Cliente PEDIU revisão"); // casing intacto
    expect(r.cpfCnpj).toBe("11444777000161"); // documento não muda
  });

  it("colaborador (técnico): nome e endereço como digitados, e-mail minúsculo", () => {
    const r = tecnicoSchema.parse({
      nome: "carlos EDUARDO", cpf: "12345678901", telefone: "6299990000",
      email: "CARLOS@Ex.COM", cidade: "aparecida de goiânia", bairro: "JARDIM",
    });
    expect(r.nome).toBe("carlos EDUARDO");
    expect(r.email).toBe("carlos@ex.com");
    expect(r.cidade).toBe("aparecida de goiânia");
    expect(r.bairro).toBe("JARDIM");
    expect(r.cpf).toBe("12345678901");
  });

  it("contato do cliente: nome e cargo como digitados, e-mail minúsculo", () => {
    const r = contatoClienteSchema.parse({ nome: "joão DA silva", cargo: "gerente de compras", email: "ANA@X.COM" });
    expect(r.nome).toBe("joão DA silva");
    expect(r.cargo).toBe("gerente de compras");
    expect(r.email).toBe("ana@x.com");
  });

  it("equipe: nome como digitado", () => {
    expect(equipeSchema.parse({ nome: "EQUIPE alpha " }).nome).toBe("EQUIPE alpha");
  });

  it("unidade: nome e endereço como digitados", () => {
    const r = unidadeSchema.parse({ clienteId: "c1", nome: "MATRIZ", logradouro: "av central", cidade: "GOIÂNIA" });
    expect(r.nome).toBe("MATRIZ");
    expect(r.logradouro).toBe("av central");
    expect(r.cidade).toBe("GOIÂNIA");
  });

  it("lead do site: nome e cidade como digitados, e-mail minúsculo", () => {
    const r = leadSiteSchema.parse({
      nome: "JOÃO DA SILVA", whatsapp: "62999990000", email: "JOAO@Ex.COM", cidade: "goiânia",
      ambientes: [{ nome: "Quarto", areaM2: 12, btuCalculado: 7200, btuRecomendado: 9000, tipoEquipamento: "hi-wall" }],
    });
    expect(r.nome).toBe("JOÃO DA SILVA");
    expect(r.cidade).toBe("goiânia");
    expect(r.email).toBe("joao@ex.com");
  });
});

describe("Cadastros do registro (fornecedor, usuário) gravam o nome como digitado", () => {
  it("fornecedor: razão social só aparada ao criar", () => {
    const r = CADASTROS.fornecedores.schemaCriar.parse({ nome: "FRIGELAR  DISTRIBUIDORA LTDA " }) as { nome: string };
    expect(r.nome).toBe("FRIGELAR DISTRIBUIDORA LTDA");
  });

  it("usuário: nome como digitado ao criar (e-mail em minúsculas)", () => {
    const r = CADASTROS.usuarios.schemaCriar.parse({ nome: "maria DAS dores", email: "MARIA@Ex.com" }) as { nome: string; email: string };
    expect(r.nome).toBe("maria DAS dores");
    expect(r.email).toBe("maria@ex.com");
  });
});
