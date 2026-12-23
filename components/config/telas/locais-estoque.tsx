"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";

/** Cadastro padronizado (lib/cadastros/registro.ts › "locais-estoque"); as regras ficam em lib/cadastros/especificos.ts. */
export function TelaLocaisEstoque({ voltar }: { voltar?: string }) {
  return (
    <TelaCadastroApoio voltar={voltar} titulo="Locais de estoque" descricao="Onde os produtos ficam guardados, cada um com o próprio saldo">
      <CadastroPadrao entidade="locais-estoque" />
    </TelaCadastroApoio>
  );
}
