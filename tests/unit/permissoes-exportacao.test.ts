import { describe, expect, it } from "vitest";
import { CADASTROS } from "@/lib/cadastros/registro";
import { PERMISSOES_EXPORTACAO } from "@/lib/importacao/permissoes-exportacao";

describe("exportar a planilha: a tabela leve de permissões segue o registro dos cadastros", () => {
  it.each(["categorias-financeiras", "centros-custo", "contas-bancarias"] as const)("%s", (e) => {
    expect(PERMISSOES_EXPORTACAO[e]).toEqual(CADASTROS[e].permissoes.listar);
  });
});
