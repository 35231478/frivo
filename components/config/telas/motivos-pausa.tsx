"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** D1 — Motivos de pausa da atividade no app do técnico (cadastro padronizado: lib/cadastros/registro.ts). */
export function TelaMotivosPausa() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="motivos-pausa" titulo="Motivos de pausa"
        ajuda="O que o técnico escolhe ao pausar uma atividade no app. Impedimento avisa o escritório e permite encerrar a visita como “Não concluída — precisa voltar”. Intervalo (almoço) só para o relógio, sem contar como execução."
      />
    </div>
  );
}
