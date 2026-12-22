"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { CategoriaDoProduto } from "@/components/estoque/categoria-produto";

/** Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts. */
export function TelaProdutos() {
  return (
    // Cabeçalho de lista numa linha (título, busca, Filtros, Mais ações, Novo), como as listas do operacional
    <div data-tela-cadastro-lista>
      {/* Categoria (E3.1): só o nome; Material × Peça é a coluna Uso ("Orçamento E") */}
      <CadastroPadrao
        entidade="produtos" titulo="Produtos" ajuda="Peças e materiais usados nos serviços."
        celula={(col, p) => (col === "categoriaProduto" ? <CategoriaDoProduto produto={{ categoriaProduto: p.categoriaProduto }} /> : undefined)}
      />
    </div>
  );
}
