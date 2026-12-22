"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Printer } from "lucide-react";

/**
 * Barra da tela logada do relatório: voltar, abrir o link do cliente e imprimir/PDF. Relatório único (21/12): sem as
 * abas de versão; o que a empresa vê aqui é o que o cliente vê.
 */
export function BarraRelatorioOs({ osId, linkCliente, imprimir = false }: { osId: string; linkCliente: string | null; /** "Imprimir" do Mais opções (parte 6): abre já com a impressão */ imprimir?: boolean }) {
  // Dá tempo das fotos chegarem antes de abrir a impressão
  useEffect(() => {
    if (!imprimir) return;
    const t = window.setTimeout(() => window.print(), 1200);
    return () => window.clearTimeout(t);
  }, [imprimir]);
  return (
    <div /* largura-propria: impressão: o relatório da OS tem a largura da folha (lib/layout/largura-conteudo.ts) */ className="print-hide max-w-4xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-0">
      <Link href={`/ordens/${osId}`} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar à OS</Link>
      <div className="flex flex-wrap items-center gap-2">
        {linkCliente && (
          <a href={linkCliente} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline" data-abrir-link-cliente>
            <ExternalLink className="w-3.5 h-3.5" /> Abrir link do cliente
          </a>
        )}
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 bg-primary-500 hover:bg-primary-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold">
          <Printer className="w-3.5 h-3.5" /> Imprimir / PDF
        </button>
      </div>
    </div>
  );
}
