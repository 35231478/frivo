"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Cadastro padronizado (lib/cadastros/registro.ts › "unidades-medida"); as regras ficam em lib/cadastros/especificos.ts. */
export function TelaUnidadesMedida({ voltar }: { voltar?: string }) {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="unidades-medida" titulo="Unidades de medida" voltar={voltar}
        ajuda="As unidades que o produto usa no estoque, na compra e na venda."
      />
    </div>
  );
}
