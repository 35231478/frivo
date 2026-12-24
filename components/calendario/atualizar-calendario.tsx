"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { ALVO_TOQUE_LG } from "@/lib/listas/alvo-toque";
import { useAgendaViva } from "@/components/calendario/usar-agenda-viva";

/**
 * Atualizar o calendário: busca de novo as OS do período que está na tela (os filtros, o mês e a
 * visão ficam como estão). A mudança de outra pessoa entra sozinha (usar-agenda-viva). Enquanto busca, o ícone gira e o botão não aceita outro clique.
 */
export function AtualizarCalendario({ de, ate, versao }: { /** O período na tela (AAAA-MM-DD) */ de: string; ate: string; versao: string }) {
  const router = useRouter();
  const [buscando, iniciar] = useTransition();
  useAgendaViva({ de, ate, versao, atualizar: () => iniciar(() => router.refresh()) });
  return (
    <button
      type="button"
      onClick={() => iniciar(() => router.refresh())}
      disabled={buscando}
      aria-busy={buscando}
      aria-label={buscando ? "Atualizando a agenda" : "Atualizar a agenda"}
      title={buscando ? "Atualizando…" : "Atualizar"}
      data-atualizar-calendario
      className={cn(
        "p-2 rounded-lg border border-surface-border text-ink-muted transition-colors", ALVO_TOQUE_LG,
        // no celular, puxar a tela para baixo atualiza: o botão sai e o topo cabe numa linha
        "max-sm:hidden",
        buscando ? "bg-surface-alt cursor-progress" : "bg-white hover:bg-surface-alt hover:text-ink",
      )}
    >
      {/* Quem pediu menos animação vê o estado pela cor do ícone e pelo cursor, sem o giro */}
      <RefreshCw className={cn("w-4 h-4", buscando && "animate-spin motion-reduce:animate-none text-primary-600")} aria-hidden />
    </button>
  );
}
