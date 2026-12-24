"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Cadastro padronizado (lib/cadastros/registro.ts › "locais-estoque"); as regras ficam em lib/cadastros/especificos.ts. */
export function TelaLocaisEstoque({ voltar }: { voltar?: string }) {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="locais-estoque" titulo="Locais de estoque" voltar={voltar}
        ajuda="Onde os produtos ficam guardados, cada um com o próprio saldo."
      />
    </div>
  );
}
