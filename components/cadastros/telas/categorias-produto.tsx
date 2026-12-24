"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { plural } from "@/lib/texto/plural";

/**
 * Categorias de produto no padrão: só o nome. Decisão D3 (05/12): a categoria só agrupa os produtos (listas, filtros,
 * contagens); a cobrança é o campo Uso de cada produto. As duas do Zé vêm pré-cadastradas em toda empresa.
 */
export function CategoriasProdutoTela({ titulo, voltar }: { titulo?: string; voltar?: string }) {
  return (
    <CadastroPadrao
      entidade="categorias-produto" titulo={titulo} voltar={voltar}
      ajuda="Agrupa os produtos nas listas, filtros e contagens. A cobrança segue o campo Uso de cada produto."
      celula={(col, c) => {
        if (col === "uso") return c._count?.produtos ? plural(c._count.produtos, "produto", "produtos") : "—";
        return undefined;
      }}
    />
  );
}
