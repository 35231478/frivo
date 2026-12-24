"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { plural } from "@/lib/texto/plural";

/** Marcas dos produtos: nome único na empresa, escolhido no cadastro do produto e usado nos filtros da lista. */
export function TelaMarcas({ voltar }: { voltar?: string }) {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="marcas" titulo="Marcas" voltar={voltar}
        ajuda="Marcas escolhidas no cadastro de produtos."
        celula={(col, m) => (col === "uso" ? (m._count?.produtos ? plural(m._count.produtos, "produto", "produtos") : "—") : undefined)}
      />
    </div>
  );
}
