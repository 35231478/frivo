"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Loader2, Printer } from "lucide-react";
import { useImprimirComFotos } from "@/components/relatorio/fotos-na-impressao";

/**
 * Barra da tela logada do relatório: voltar, abrir o link do cliente e imprimir/PDF. Relatório único (21/12): sem as
 * abas de versão; o que a empresa vê aqui é o que o cliente vê.
 */
export function BarraRelatorioOs({ osId, linkCliente, imprimir = false, emRevisao = false }: { osId: string; linkCliente: string | null; /** Aguarda o responsável técnico: sem o link do cliente e sem imprimir */ emRevisao?: boolean; /** "Imprimir" do Mais opções (parte 6): abre já com a impressão */ imprimir?: boolean }) {
  const { fotos, imprimir: abrirImpressao } = useImprimirComFotos();
  // Espera as fotos chegarem antes de abrir a impressão (um tempo fixo deixava as do relatório grande em branco)
  useEffect(() => {
    if (!imprimir || emRevisao) return;
    const t = window.setTimeout(() => void abrirImpressao(), 600);
    return () => window.clearTimeout(t);
  }, [imprimir, emRevisao, abrirImpressao]);
  return (
    <div /* largura-propria: impressão: o relatório da OS tem a largura da folha (lib/layout/largura-conteudo.ts) */ className="print-hide max-w-4xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-0">
      <Link href={`/ordens/${osId}`} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar à OS</Link>
      <div className="flex flex-wrap items-center gap-2">
        {linkCliente && !emRevisao && (
          <a href={linkCliente} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline" data-abrir-link-cliente>
            <ExternalLink className="w-3.5 h-3.5" /> Abrir link do cliente
          </a>
        )}
        {!emRevisao && <button type="button" onClick={() => void abrirImpressao()} disabled={!!fotos} aria-live="polite" data-imprimir-relatorio className="inline-flex items-center gap-1.5 bg-primary-500 hover:bg-primary-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums disabled:opacity-80">
          {fotos ? <><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> Carregando fotos: {fotos.prontas} de {fotos.total}</>
            : <><Printer className="w-3.5 h-3.5" aria-hidden /> Imprimir / PDF</>}
        </button>}
      </div>
    </div>
  );
}
