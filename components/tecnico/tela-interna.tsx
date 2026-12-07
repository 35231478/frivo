"use client";

/**
 * T1 (19) — uma TELA CHEIA por cima da OS, com a barra fina no alto (voltar à esquerda, o título no meio, a
 * sincronização e a localização em ícone). Tem a mesma forma do Modal (aberto, titulo, onFechar, children), para a
 * tela que abre dele virar tela inteira sem mudar por dentro: o cadastro de equipamento em campo, montado pela OS
 * (components/tecnico/execucao). O cadastro aberto da conferência da câmera rápida continua no Modal (ela já é um).
 *
 * Como o Modal: o voltar do aparelho e o Esc fecham só ela (com o digitado e não salvo, pergunta antes) e o foco fica
 * nela (components/ui/modal › useCamadaModal).
 */
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { useCamadaModal } from "@/components/ui/modal";
import { BarraInterna, ProvedorBarraInterna, useLugarDaBarra } from "@/components/tecnico/barra-interna";

/** Para onde o voltar da tela leva (o rótulo do botão: "Voltar para a OS") */
export const VOLTAR_TELA_INTERNA = "a OS";

export function TelaInterna({ aberto, titulo, onFechar, children, voltar = VOLTAR_TELA_INTERNA, rodape }: {
  aberto: boolean; titulo: string; onFechar: () => void; children: React.ReactNode;
  /** Item 7: para onde o voltar leva, quando não é a OS (a ficha volta para "o equipamento") */
  voltar?: string;
  /** Item 7: ações fixas embaixo (fora da rolagem), acima da área segura do aparelho */
  rodape?: React.ReactNode;
}) {
  const painel = useRef<HTMLDivElement>(null);
  useCamadaModal(aberto, onFechar, painel);
  const lugar = useLugarDaBarra();
  if (!aberto) return null;
  return (
    <div ref={painel} role="dialog" aria-modal="true" aria-label={titulo} data-tela-interna
      // Hotfix 2 do iPhone: até o fim real da tela no app instalado (--tec-fundo, lib/tecnico/fundo-da-tela)
      style={{ bottom: "calc(-1 * var(--tec-fundo, 0px))" }}
      className={cn("fixed inset-0 flex flex-col bg-white text-left whitespace-normal safe-top", CAMADA.modal)}>
      {/* A barra fica no alto desta tela (não no cabeçalho do app, que está por baixo), com os ícones da casca */}
      <ProvedorBarraInterna value={lugar ? { ...lugar, slot: null } : null}>
        <div className="flex-1 overflow-y-auto bg-surface-page">
          <div className={cn("max-w-2xl mx-auto px-4 pt-4", rodape ? "pb-6" : "pb-[calc(var(--area-segura-baixo)+1.5rem)]")}>
            <BarraInterna voltar={{ rotulo: voltar, onClick: onFechar }} titulo={titulo} tituloFixo data-voltar-tela-interna />
            <div className="pt-4">{children}</div>
          </div>
        </div>
        {rodape && (
          <div className="shrink-0 bg-white border-t border-surface-border" data-rodape-tela-interna>
            <div className="max-w-2xl mx-auto px-4 pt-2 pb-[calc(var(--area-segura-baixo)+0.5rem)]">{rodape}</div>
          </div>
        )}
      </ProvedorBarraInterna>
    </div>
  );
}
