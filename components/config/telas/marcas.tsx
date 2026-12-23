"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";
import { plural } from "@/lib/texto/plural";

/** Marcas dos produtos: nome único na empresa, escolhido no cadastro do produto e usado nos filtros da lista. */
export function TelaMarcas({ voltar }: { voltar?: string }) {
  return (
    <TelaCadastroApoio titulo="Marcas" descricao="Marcas escolhidas no cadastro de produtos" voltar={voltar}>
      <CadastroPadrao
        entidade="marcas"
        celula={(col, m) => (col === "uso" ? (m._count?.produtos ? plural(m._count.produtos, "produto", "produtos") : "—") : undefined)}
      />
    </TelaCadastroApoio>
  );
}
