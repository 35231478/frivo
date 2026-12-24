"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ALVO_INVISIVEL } from "@/lib/listas/alvo-toque";
import { hrefDadosIbsCbs } from "@/lib/navegacao/configuracoes";
import { cookieAvisoIbsCbsFechado } from "@/lib/nfse/aviso-ibscbs-fechado";

export const TEXTO_AVISO_IBSCBS = "Reforma tributária: a partir de janeiro de 2027, a NFS-e pede dois dados novos da empresa (regime do IBS/CBS e código da atividade do Simples Nacional).";
/** No celular: uma linha só */
export const TEXTO_AVISO_IBSCBS_CURTO = "Reforma tributária: faltam dados da NFS-e.";

/** A faixa do aviso: no celular, uma linha com "Ver"; fechar esconde por 7 dias */
export function FaixaIbsCbs() {
  const [fechada, setFechada] = useState(false);
  if (fechada) return null;
  const fechar = () => {
    document.cookie = cookieAvisoIbsCbsFechado(window.location.protocol === "https:");
    setFechada(true);
  };
  return (
    <div role="status" data-aviso-ibscbs
      className="flex items-center gap-2 border-b border-atencao/30 bg-atencao-claro pl-4 pr-1 sm:pl-6 sm:pr-2 py-1 text-xs text-atencao-texto print:hidden">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate sm:hidden" title={TEXTO_AVISO_IBSCBS} data-aviso-ibscbs-curto>{TEXTO_AVISO_IBSCBS_CURTO}</span>
      <span className="hidden min-w-0 flex-1 sm:inline">{TEXTO_AVISO_IBSCBS}</span>
      <Link href={hrefDadosIbsCbs()} className={cn("shrink-0 font-semibold underline-offset-2 hover:underline max-sm:min-w-11 max-sm:text-center", ALVO_INVISIVEL)} data-aviso-ibscbs-link>
        <span className="sm:hidden">Ver</span><span className="hidden sm:inline">Preencher agora</span>
      </Link>
      <button type="button" onClick={fechar} aria-label="Fechar por 7 dias" title="Fechar por 7 dias" data-fechar-aviso-ibscbs
        className={cn("shrink-0 rounded p-1 hover:bg-atencao/10 focus-visible:ring-2 focus-visible:ring-acento max-lg:min-w-11 max-lg:inline-flex max-lg:justify-center", ALVO_INVISIVEL)}>
        <X className="w-3.5 h-3.5" aria-hidden />
      </button>
    </div>
  );
}
