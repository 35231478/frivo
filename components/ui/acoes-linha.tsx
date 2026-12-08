"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MoreVertical, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { ALVO_CELULAR } from "@/lib/ui/alvo-toque";
import { registrarVoltar } from "@/components/ui/camadas";

/**
 * Ações de uma linha de lista (QA-62).
 * - No computador: os ícones de sempre, lado a lado, com 4 px entre eles.
 * - No celular (abaixo de 640 px): um botão ⋮ de 44 px. Ele abre uma folha embaixo da tela com as MESMAS ações,
 *   uma por linha, com 44 px de altura e o nome de cada uma (o `title` do ícone).
 *
 * As ações são montadas uma vez só, e a folha só muda o jeito de mostrar. Assim o modal que uma delas abre
 * (Inativar, por exemplo) não perde o estado. Fecha no fundo escuro, no X, no voltar do aparelho e ao mudar de página.
 */
export function AcoesLinha({ rotulo, children, className, ...dados }: {
  /** O nome do registro, para o título da folha e o rótulo do ⋮ ("Ações de <rotulo>") */
  rotulo: string;
  children: ReactNode;
  className?: string;
} & Record<`data-${string}`, string | undefined>) {
  const [aberto, setAberto] = useState(false);
  const caminho = usePathname();
  useEffect(() => { setAberto(false); }, [caminho]);
  useEffect(() => (aberto ? registrarVoltar({ fechar: () => setAberto(false) }) : undefined), [aberto]);

  return (
    <span className="inline-flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
      <button
        type="button" onClick={() => setAberto(true)} aria-haspopup="menu" aria-expanded={aberto}
        aria-label={`Ações de ${rotulo}`} title="Ações"
        className={cn("sm:hidden rounded text-ink-muted hover:text-primary-600", ALVO_CELULAR)} data-abrir-acoes-linha
      >
        <MoreVertical className="w-5 h-5" aria-hidden />
      </button>
      {aberto && <div className={cn("sm:hidden fixed inset-0 bg-ink/40", CAMADA.gaveta)} onClick={() => setAberto(false)} data-fundo-acoes-linha />}
      <span
        className={cn(
          "inline-flex items-center justify-end gap-1",
          aberto
            ? cn("max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:flex max-sm:flex-col max-sm:items-stretch max-sm:gap-0.5 max-sm:bg-white max-sm:rounded-t-2xl max-sm:shadow-elevated max-sm:px-2 max-sm:pt-2 max-sm:pb-[calc(0.75rem+var(--area-segura-baixo))] acoes-linha-folha", CAMADA.gaveta)
            : "max-sm:hidden",
          className,
        )}
        role={aberto ? "menu" : undefined}
        aria-label={aberto ? `Ações de ${rotulo}` : undefined}
        data-acoes-linha={aberto ? "folha" : "linha"} {...dados}
      >
        {aberto && (
          <span className="sm:hidden flex items-center justify-between gap-2 pl-3 pb-1 border-b border-surface-linha mb-1">
            <span className="text-sm font-semibold text-ink truncate">{rotulo}</span>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className={cn("rounded text-ink-muted", ALVO_CELULAR)} data-fechar-acoes-linha>
              <X className="w-5 h-5" aria-hidden />
            </button>
          </span>
        )}
        {children}
      </span>
    </span>
  );
}
