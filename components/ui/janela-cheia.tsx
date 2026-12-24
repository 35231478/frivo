"use client";

import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useCamadaModal } from "@/components/ui/modal";
import { Stepper } from "@/components/ui/stepper";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";

const FAIXA = "mx-auto w-full max-w-[1606px] px-4 sm:px-6"; // largura-propria: diálogo: a janela na tela toda fica fora da largura do conteúdo

/**
 * JANELA NA TELA TODA, em passos (como o Renegociar do Conta Azul): a barra com o título e o X, o andamento, o conteúdo
 * que rola e o rodapé preso, com o Cancelar à esquerda e a ação à direita. É uma camada como o Modal (Esc, voltar do
 * aparelho, foco preso, "Descartar edições?"), sem endereço próprio. Criar e editar com endereço usa a TelaCheia.
 */
export function JanelaCheia({ titulo, passos, atual, onFechar, esquerda, direita, children, dados }: {
  titulo: string;
  passos: { id: string; rotulo: string }[];
  atual: number;
  onFechar: () => void;
  /** Rodapé, à esquerda: Cancelar ou Voltar */
  esquerda?: ReactNode;
  /** Rodapé, à direita: a ação do passo */
  direita: ReactNode;
  children: ReactNode;
  dados?: Record<`data-${string}`, string>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fechar = useCamadaModal(true, onFechar, ref);
  // No corpo da página: aberta de dentro de um painel (Editar), ficava escondida atrás dele
  return createPortal(
    <div className={cn("fixed inset-0 text-left whitespace-normal", CAMADA.modal)} role="dialog" aria-modal="true" aria-label={titulo} data-janela-cheia {...dados}>
      <div ref={ref} tabIndex={-1} className="h-full flex flex-col bg-surface-page focus:outline-none" data-painel-modal>
        <header className="shrink-0 bg-white border-b border-surface-border" data-cabecalho-janela>
          <div className={cn(FAIXA, "h-14 sm:h-16 flex items-center gap-3")}>
            <h2 className="flex-1 min-w-0 truncate font-display text-lg sm:text-[22px] font-semibold text-ink">{titulo}</h2>
            <button type="button" onClick={fechar} aria-label="Fechar" className="p-2 -mr-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page"><X className="w-5 h-5" /></button>
          </div>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-24" data-corpo-janela>
          <div className={cn(FAIXA, "py-5 space-y-5")}>
            <Stepper passos={passos} atual={atual} rotulo="Etapas" className="max-w-3xl mx-auto w-full" data-passos-janela="" />{/* largura-propria: diálogo */}
            {children}
          </div>
        </div>
        <footer className="shrink-0 bg-white border-t border-surface-border pb-[env(safe-area-inset-bottom)]">
          <div className={cn(FAIXA, "py-3 flex flex-wrap items-center justify-between gap-2")} data-rodape-janela="">
            <div data-cancelar-janela="">{esquerda}</div>
            <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">{direita}</div>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
