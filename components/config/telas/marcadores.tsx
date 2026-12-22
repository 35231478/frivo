"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { TelaCadastroApoio } from "@/components/config/tela-cadastro-apoio";

/**
 * OS igual ao Field (parte 12): os MARCADORES da OS (as etiquetas de Dados da OS e do filtro "Marcador" da lista).
 * Cadastro padronizado (lib/cadastros/registro.ts): criar e editar na gaveta, inativar, reativar e excluir sem uso.
 */
export function TelaMarcadores() {
  return (
    <TelaCadastroApoio titulo="Marcadores" descricao="As etiquetas que marcam a OS (Dados da OS › Marcadores) e filtram a lista">
      <CadastroPadrao
        entidade="os-marcadores"
        ajuda="Também pode ser criado na própria OS (Marcadores › Adicionar). Inativar tira o marcador das novas escolhas; as OS já marcadas seguem com ele. Excluir só quando nenhuma OS usa."
      />
    </TelaCadastroApoio>
  );
}

/** As CLASSIFICAÇÕES da atividade (Dados da atividade › Classificação), no mesmo padrão. */
export function TelaClassificacoes() {
  return (
    <TelaCadastroApoio titulo="Classificações da atividade" descricao="O que a atividade é para a empresa (Dados da atividade › Classificação)">
      <CadastroPadrao
        entidade="classificacoes-atividade"
        ajuda="Também pode ser criada na própria OS (+ Nova classificação). Inativar tira a classificação das novas escolhas; as atividades já classificadas seguem com ela. Excluir só quando nenhuma atividade usa."
      />
    </TelaCadastroApoio>
  );
}
