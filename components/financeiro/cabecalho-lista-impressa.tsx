"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { RodapeDocumento, textoEmissao, TimbreEmpresa, type EmpresaDocumento } from "@/components/documento/timbre-empresa";

/**
 * O cabeçalho das listas do financeiro no papel (contas a pagar e a receber): o timbre da empresa, o título e a data de
 * emissão, com o pé de cada folha, como nos outros documentos. Na tela não aparece.
 */
export function CabecalhoListaImpressa({ empresa, titulo }: { empresa: EmpresaDocumento; titulo: string }) {
  // A hora em que se imprime, não a hora em que a lista foi aberta
  const [emissao, setEmissao] = useState<Date | null>(null);
  useEffect(() => {
    const marcar = () => flushSync(() => setEmissao(new Date()));
    window.addEventListener("beforeprint", marcar);
    return () => window.removeEventListener("beforeprint", marcar);
  }, []);
  return (
    <div className="hidden print:block" data-cabecalho-impressao>
      {/* O título da tela não se repete debaixo do título do documento */}
      <style>{"@media print { [data-cabecalho-impressao] ~ [data-topo-lista] h1 { display: none !important; } }"}</style>
      <TimbreEmpresa empresa={empresa}>
        <p className="text-right text-[11px] text-ink-muted whitespace-nowrap" data-emissao>{emissao && textoEmissao(emissao)}</p>
      </TimbreEmpresa>
      <p className="text-center text-base font-bold tracking-wide text-ink mt-4 mb-1" data-titulo-impressao>{titulo.toLocaleUpperCase("pt-BR")}</p>
      <RodapeDocumento empresa={empresa} documento={titulo} />
    </div>
  );
}
