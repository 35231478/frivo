/** Listas de Configurações no mesmo padrão: nome com o detalhe embaixo, Editar e Excluir à vista na linha. */
import { describe, expect, it } from "vitest";
import { CADASTROS, LISTAS_DE_CONFIGURACAO } from "@/lib/cadastros/registro";

describe("listas de Configurações", () => {
  it("todas têm Editar e Excluir com o nome na linha", () => {
    for (const e of LISTAS_DE_CONFIGURACAO) expect([e, CADASTROS[e].acoesComNome, CADASTROS[e].excluivel]).toEqual([e, true, true]);
  });
  it("o detalhe é uma coluna do cadastro, e não a primeira nem a de código", () => {
    const com = LISTAS_DE_CONFIGURACAO.filter((e) => CADASTROS[e].detalhe);
    expect(com).toContain("tipos-os");
    for (const e of com) {
      const i = CADASTROS[e].colunas.findIndex((c) => c.key === CADASTROS[e].detalhe);
      expect([e, i > 0, CADASTROS[e].colunas[i]?.formato]).toEqual([e, true, undefined]);
    }
  });
  it("lista de Configurações que se exclui e não está no padrão precisa de motivo aqui", () => {
    // Produtos, Serviços e Tabelas de preços seguem a lista grande (Editar e o botão Ações); Usuários e Kits têm menu próprio
    const FORA = ["produtos", "servicos", "tabelas-preco", "usuarios", "kits-material"];
    const faltam = Object.values(CADASTROS).filter((d) => d.excluivel && !d.acoesComNome).map((d) => d.entidade).sort();
    expect(faltam).toEqual([...FORA].sort());
  });
});
