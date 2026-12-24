"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/**
 * OS igual ao Field (parte 12): os MARCADORES da OS (as etiquetas de Dados da OS e do filtro "Marcador" da lista).
 * Cadastro padronizado (lib/cadastros/registro.ts): criar e editar na gaveta, inativar, reativar e excluir sem uso.
 */
export function TelaMarcadores() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="os-marcadores" titulo="Marcadores"
        ajuda="Marcam a OS e filtram a lista. Inativo sai das novas escolhas e continua nas OS já marcadas. Só exclui o que nenhuma OS usa."
      />
    </div>
  );
}

/** As CLASSIFICAÇÕES da atividade (Dados da atividade › Classificação), no mesmo padrão. */
export function TelaClassificacoes() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="classificacoes-atividade" titulo="Classificações da atividade"
        ajuda="O que a atividade é para a empresa. Inativa sai das novas escolhas e continua nas atividades já classificadas. Só exclui a que nenhuma atividade usa."
      />
    </div>
  );
}
