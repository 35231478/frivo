"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";

/** Cadastro padronizado (lib/cadastros/registro.ts › "unidades-medida"); as regras ficam em lib/cadastros/especificos.ts. */
export function TelaUnidadesMedida() {
  return (
    <TelaCadastroApoio titulo="Unidades de medida" descricao="As unidades que o produto usa no estoque, na compra e na venda">
      <CadastroPadrao entidade="unidades-medida" />
    </TelaCadastroApoio>
  );
}
