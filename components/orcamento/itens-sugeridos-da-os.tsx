"use client";

import { Lightbulb, X } from "lucide-react";
import type { ItemTabela } from "@/components/orcamento/itens-tabela";

/**
 * R5: no orçamento que nasce da OS, o quadro do que entrou SUGERIDO pelo que foi visto nela (lib/orcamentos/sugestoes-os):
 * cada linha com o motivo (o pedido do técnico, o checklist em atenção ou o relato). As linhas ficam nas tabelas,
 * editáveis como qualquer outra; "Tirar as sugestões" tira de uma vez as que ainda estão lá.
 */
export function ItensSugeridosDaOs({ linhas, onTirar }: { linhas: ItemTabela[]; onTirar: () => void }) {
  const sugeridas = linhas.filter((l) => l.sugeridaDaOs);
  if (!sugeridas.length) return null;
  return (
    <div className="rounded-card border border-primary-200 bg-primary-50/50 p-4 space-y-2" data-itens-sugeridos-os>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Lightbulb className="w-4 h-4 text-primary-600" aria-hidden /> Sugerido pelo que foi visto na OS
        </p>
        <button type="button" onClick={onTirar} data-tirar-sugestoes
          className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700">
          <X className="w-3.5 h-3.5" aria-hidden /> Tirar as sugestões
        </button>
      </div>
      <p className="text-xs text-ink-muted">Itens do catálogo já nas tabelas abaixo. Confira quantidade e preço; o que não servir, tire da tabela.</p>
      <ul className="space-y-1.5">
        {sugeridas.map((l) => (
          <li key={l.id} className="text-sm" data-item-sugerido-os={l.catalogoId ?? ""}>
            <span className="font-medium text-ink">{l.descricao.split("\n")[0]}</span>
            <span className="text-ink-muted"> · qtd. {l.quantidade}</span>
            <span className="block text-xs text-ink-muted break-words">{l.sugeridaDaOs}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
