"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Portal rodada 2 (C): os motivos que o cliente marca com um toque ao escolher Urgente ou Crítico no chamado. */
export function MotivosUrgenciaTela() {
  return (
    <CadastroPadrao
      entidade="motivos-urgencia"
      ajuda="Ao escolher Urgente ou Crítico no chamado do portal, o cliente marca um destes motivos (lista curta, um toque). Não trava o envio. O escritório vê a urgência e o motivo na solicitação."
    />
  );
}
