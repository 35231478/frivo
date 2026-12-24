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
        ajuda="As etiquetas que marcam a OS (Dados da OS › Marcadores) e filtram a lista. Também pode ser criado na própria OS (Marcadores › Adicionar). Inativar tira o marcador das novas escolhas; as OS já marcadas seguem com ele. Excluir só quando nenhuma OS usa."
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
        ajuda="O que a atividade é para a empresa (Dados da atividade › Classificação). Também pode ser criada na própria OS (+ Nova classificação). Inativar tira a classificação das novas escolhas; as atividades já classificadas seguem com ela. Excluir só quando nenhuma atividade usa."
      />
    </div>
  );
}
