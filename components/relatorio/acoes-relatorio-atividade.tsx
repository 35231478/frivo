"use client";

import { Download, LogIn, Printer } from "lucide-react";

/** O endereço de imprimir: o MESMO PDF do "Baixar PDF", aberto no leitor de PDF (que imprime) */
export const urlImprimirPdf = (pdf: string) => `${pdf}${pdf.includes("?") ? "&" : "?"}imprimir=1`;

/**
 * Rodapé do relatório público da atividade: um botão principal (Baixar PDF) e o imprimir ao lado (não saem na
 * impressão). R1 (teste de campo 05/12): um caminho só de PDF. "Imprimir" abre o mesmo PDF numa aba nova, em vez da
 * impressão do navegador da página (que saía diferente e fatiava as fotos no iPhone).
 */
export function AcoesRelatorioAtividade({ pdf, portal = null }: { pdf: string; /** R4: o endereço do portal do cliente; null = sem a entrada */ portal?: string | null }) {
  return (
    <div className="max-w-4xl mx-auto mt-4 px-4 md:px-0 flex flex-wrap justify-center gap-3 print-hide" data-acoes-relatorio>
      <a href={pdf} data-baixar-pdf
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-acento px-5 py-2.5 text-sm font-semibold text-white hover:bg-acento-hover">
        <Download className="w-4 h-4" /> Baixar PDF
      </a>
      <a href={urlImprimirPdf(pdf)} target="_blank" rel="noopener noreferrer" data-imprimir-relatorio
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-alt">
        <Printer className="w-4 h-4" /> Imprimir
      </a>
      {portal && (
        <a href={portal} target="_blank" rel="noopener noreferrer" data-entrar-portal
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-white px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-alt">
          <LogIn className="w-4 h-4" /> Portal do cliente
        </a>
      )}
    </div>
  );
}
