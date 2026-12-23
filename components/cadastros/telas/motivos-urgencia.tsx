"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Portal rodada 2 (C): os motivos que o cliente marca com um toque ao escolher Urgente ou Crítico no chamado. */
export function MotivosUrgenciaTela() {
  return (
    <CadastroPadrao
      entidade="motivos-urgencia"
      ajuda="No chamado do portal, o cliente que marca Urgente ou Crítico escolhe um destes motivos. O escritório vê a urgência e o motivo na solicitação."
    />
  );
}
