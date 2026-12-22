"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { AceitePublico } from "@/components/os/aceite-publico";

/**
 * R14 — "Confirmar recebimento" no link do relatório: um botão; o toque abre o MESMO formulário do aceite da OS
 * (nome, ressalva e avaliação, quando a empresa pede). Confirmado, a página recarrega e o relatório já mostra o
 * aceite. Não sai na impressão.
 */
export function ConfirmarRecebimento({ token, rotulo, pedirAvaliacao }: { token: string; rotulo: string; pedirAvaliacao: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div /* largura-propria: impressão: acompanha a largura da folha do relatório (lib/layout/largura-conteudo.ts) */ className="max-w-4xl mx-auto mt-4 px-4 md:px-0 print-hide" data-confirmar-recebimento={aberto ? "FORMULARIO" : "BOTAO"}>
      {aberto ? (
        <AceitePublico token={token} rotulo={rotulo} pedirAvaliacao={pedirAvaliacao} />
      ) : (
        <div className="bg-white rounded-card shadow-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <p className="text-sm text-ink">Recebeu o serviço? Confirme para a empresa.</p>
          <button type="button" onClick={() => setAberto(true)} data-botao-confirmar-recebimento
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-acento px-5 py-2.5 text-sm font-semibold text-white hover:bg-acento-hover">
            <CheckCircle2 className="w-4 h-4" aria-hidden /> Confirmar recebimento
          </button>
        </div>
      )}
    </div>
  );
}
