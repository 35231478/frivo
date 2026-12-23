"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** A estrela de um relatório (a mesma dos filtros favoritos da gaveta Filtros) */
export function EstrelaDaLista({ id, nome, favorito, alternar }: { id: string; nome: string; favorito: boolean; alternar: (id: string) => void }) {
  return (
    <button type="button" onClick={() => alternar(id)} aria-pressed={favorito} data-favoritar-relatorio={id}
      aria-label={favorito ? `Tirar ${nome} dos favoritos` : `Marcar ${nome} como favorito`}
      title={favorito ? "Tirar dos favoritos" : "Favorito: fica na aba Favoritos"}
      className="p-1.5 -m-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0">
      <Star className={cn("w-4 h-4", favorito && "fill-atencao text-atencao")} aria-hidden />
    </button>
  );
}
