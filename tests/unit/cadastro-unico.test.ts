/** Cadastro único com perfis (Frente F, item 5) — regras puras: perfis, selos, filtro, permissão e avisos. */
import { describe, expect, it } from "vitest";
import { avisoDoPerfil, filtroPerfil, perfisDoCadastro, podePerfilFornecedor, selosDePerfil, wherePerfil, WHERE_SO_FORNECEDOR, soFornecedorNoFim } from "@/lib/clientes/perfis";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { secoesDaFicha } from "@/lib/clientes/ficha";

describe("perfis do cadastro", () => {
  it("Cliente sempre; Fornecedor quando há fornecedor ligado; Transportadora pela caixa", () => {
    expect(perfisDoCadastro({})).toEqual(["cliente"]);
    expect(perfisDoCadastro({ fornecedor: { id: "f" }, perfilTransportadora: true })).toEqual(["cliente", "fornecedor", "transportadora"]);
    expect(selosDePerfil({ fornecedor: { id: "f" } })).toEqual(["Fornecedor"]);
    expect(selosDePerfil({})).toEqual([]);
  });

  it("filtro Perfil: Clientes (padrão), Só fornecedores, Todos; com busca, ninguém fica fora", () => {
    expect([filtroPerfil(null), filtroPerfil("x"), filtroPerfil("so-fornecedor"), filtroPerfil("todos")]).toEqual(["clientes", "clientes", "so-fornecedor", "todos"]);
    expect(wherePerfil(null)).toEqual({ NOT: WHERE_SO_FORNECEDOR });
    expect(wherePerfil("so-fornecedor")).toEqual(WHERE_SO_FORNECEDOR);
    expect(wherePerfil("todos")).toEqual({});
    expect(wherePerfil(null, true)).toEqual({});
    expect(wherePerfil("so-fornecedor", true)).toEqual(WHERE_SO_FORNECEDOR);
    // só fornecedor = ligado a um fornecedor e sem nenhum movimento de cliente
    expect(Object.keys(WHERE_SO_FORNECEDOR)).toEqual(["fornecedor", "ordensServico", "orcamentos", "orcamentosContratados", "contratos", "pmocs", "ocorrencias", "medicoes", "contasReceber", "recorrenciasReceber"]);
  });

  it("campos de escolher cliente: quem é só fornecedor vem no fim, sem mudar a ordem do resto", () => {
    const l = [{ id: "a", soFornecedor: true }, { id: "b" }, { id: "c", soFornecedor: true }, { id: "d" }];
    expect(soFornecedorNoFim(l).map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("perfil Fornecedor: só quem grava fornecedores", () => {
    expect(podePerfilFornecedor((m, a) => m === "financeiro" && a === "fluxoCaixa")).toBe(true);
    expect(podePerfilFornecedor((m, a) => m === "configuracoes" && a === "gerenciar")).toBe(true);
    expect(podePerfilFornecedor((m) => m === "clientes")).toBe(false);
  });

  it("avisos depois de salvar", () => {
    expect(avisoDoPerfil({ acao: "ligado-existente", fornecedorId: "f", nome: "Peças X" })).toBe("Já havia o fornecedor Peças X com este CPF/CNPJ: o cadastro foi ligado a ele, sem criar outro.");
    expect(avisoDoPerfil({ acao: "nada" })).toBeNull();
  });
});

describe("tipo Estrangeira", () => {
  it("documento livre (só o tamanho); CPF e CNPJ continuam conferidos", () => {
    expect(erroDocumentoCliente("ESTRANGEIRA", "PY-123")).toBeNull();
    expect(erroDocumentoCliente("ESTRANGEIRA", " a ")).toBe("Informe o documento do cadastro estrangeiro.");
    expect(erroDocumentoCliente("JURIDICA", "11.111.111/1111-11")).toBe("CNPJ inválido: confira os 14 dígitos.");
  });

  it("a ficha mostra o tipo, os perfis, o documento como foi digitado e o país", () => {
    const id = secoesDaFicha({ tipoPessoa: "ESTRANGEIRA", nome: "Importadora Sur", cpfCnpj: "PY-80012345", pais: "Paraguai", perfilTransportadora: true })[0];
    expect(id.linhas).toEqual(expect.arrayContaining([
      { rotulo: "Tipo", valor: "Estrangeira" }, { rotulo: "Perfis", valor: "Cliente, Transportadora" },
      { rotulo: "Documento", valor: "PY-80012345" }, { rotulo: "País", valor: "Paraguai" },
    ]));
  });
});
