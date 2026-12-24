"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MoreVertical, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { registrarVoltar } from "@/components/ui/camadas";

/** O botão com o nome da ação escrito na linha (Editar, Excluir), nas listas que seguem o Conta Azul */
export const BOTAO_NOME = "h-7 px-2.5 rounded-md border border-surface-border bg-white text-xs font-semibold whitespace-nowrap";

/**
 * Ações de uma linha de lista (QA-62).
 * - No computador: os ícones de sempre, lado a lado, com 4 px entre eles.
 * - No celular (abaixo de md, 768 px, o mesmo corte de lib/listas/alvo-toque): um botão ⋮ de 44 px. Ele abre uma folha
 *   embaixo da tela com as MESMAS ações, uma por linha, com 44 px de altura e o nome de cada uma (o `title` do ícone).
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
        className={cn("md:hidden rounded text-ink-muted hover:text-primary-600", ALVO_TOQUE)} data-abrir-acoes-linha
      >
        <MoreVertical className="w-5 h-5" aria-hidden />
      </button>
      {aberto && <div className={cn("md:hidden fixed inset-0 bg-ink/40", CAMADA.gaveta)} onClick={() => setAberto(false)} data-fundo-acoes-linha />}
      <span
        className={cn(
          "inline-flex items-center justify-end gap-1",
          aberto
            ? cn("max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:flex max-md:flex-col max-md:items-stretch max-md:gap-0.5 max-md:bg-white max-md:rounded-t-2xl max-md:shadow-elevated max-md:px-2 max-md:pt-2 max-md:pb-[calc(0.75rem+var(--area-segura-baixo))] acoes-linha-folha", CAMADA.gaveta)
            : "max-md:hidden",
          className,
        )}
        role={aberto ? "menu" : undefined}
        aria-label={aberto ? `Ações de ${rotulo}` : undefined}
        data-acoes-linha={aberto ? "folha" : "linha"} {...dados}
      >
        {aberto && (
          <span className="md:hidden flex items-center justify-between gap-2 pl-3 pb-1 border-b border-surface-linha mb-1">
            <span className="text-sm font-semibold text-ink truncate">{rotulo}</span>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className={cn("rounded text-ink-muted", ALVO_TOQUE)} data-fechar-acoes-linha>
              <X className="w-5 h-5" aria-hidden />
            </button>
          </span>
        )}
        {children}
      </span>
    </span>
  );
}
