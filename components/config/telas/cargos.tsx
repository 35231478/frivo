"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts. */
export function TelaCargos() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao entidade="cargos" titulo="Cargos" />
    </div>
  );
}
