"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";

/** Configurações › Feriados (cadastro padronizado: lib/cadastros/registro.ts). Os nacionais já contam: lib/dias-uteis. */
export function TelaFeriados() {
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="feriados" titulo="Feriados"
        ajuda="Os nacionais já contam. Cadastre os municipais, os estaduais e os recessos: ficam sem expediente nos prazos, na agenda e nos avisos do WhatsApp."
      />
    </div>
  );
}
