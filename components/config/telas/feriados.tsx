"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Configurações › Feriados (cadastro padronizado: lib/cadastros/registro.ts). Os nacionais já contam: lib/dias-uteis. */
export function TelaFeriados() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="feriados" titulo="Feriados"
        ajuda="Feriados nacionais já contam, sem cadastro. Aqui entram os municipais, os estaduais e os recessos da empresa. São dias sem expediente nos prazos, na agenda e nos avisos do WhatsApp."
      />
    </div>
  );
}
