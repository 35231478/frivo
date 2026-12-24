"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * "Ver mais" dos formulários no relatório do cliente, como no Field: na tela, o formulário mostra o começo e o resto
 * abre e fecha no botão. No papel e no PDF sai sempre inteiro (o botão some na impressão).
 */
export function VerMaisRelatorio({ children, verMais, verMenos }: { children: React.ReactNode; verMais: string; verMenos: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div data-ver-mais={aberto ? "aberto" : "fechado"}>
      <div className={aberto ? "space-y-2" : "hidden print:block space-y-2"} data-ver-mais-conteudo>{children}</div>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        className="print:hidden mt-1 inline-flex items-center gap-1 text-xs max-md:mt-0 max-md:min-h-[44px] max-md:pr-4 max-md:text-sm font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento rounded"
        data-ver-mais-botao
      >
        {aberto ? verMenos : verMais}
        {aberto ? <ChevronUp className="w-3.5 h-3.5" aria-hidden /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden />}
      </button>
    </div>
  );
}
