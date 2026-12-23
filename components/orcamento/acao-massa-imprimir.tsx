"use client";

import { Printer } from "lucide-react";
import { AcaoSelecao } from "@/components/listagem/barra-selecao";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { MAX_IMPRIMIR } from "@/lib/orcamentos/imprimir-lote";

/** "Imprimir" da barra de seleção: os documentos marcados, um embaixo do outro, cada um na sua folha */
export function AcaoMassaImprimir({ celular }: { celular?: boolean }) {
  const { selecionados } = useSelecaoMassa();
  const n = selecionados.size;
  const motivo = !n ? "Selecione os registros." : n > MAX_IMPRIMIR ? `Até ${MAX_IMPRIMIR} por vez.` : null;
  const abrir = () => window.open(`/orcamentos/imprimir?ids=${[...selecionados].join(",")}`, "_blank", "noopener");
  if (!celular) return <AcaoSelecao onClick={abrir} motivo={motivo} data-acao-tabela="imprimir">Imprimir</AcaoSelecao>;
  return (
    <button type="button" onClick={abrir} disabled={!!motivo} title={motivo ?? undefined} data-acao-massa="imprimir"
      className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium whitespace-nowrap disabled:opacity-50">
      <Printer className="w-4 h-4" aria-hidden /> Imprimir
    </button>
  );
}
