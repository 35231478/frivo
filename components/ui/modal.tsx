"use client";

import { CAMADA } from "@/lib/ui/camadas";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { abrirCamada, fecharCamada, noTopo, prenderFoco } from "@/components/ui/camadas";
import { vigiarAlteracoes } from "@/components/ui/voltar-camada";

interface ModalProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  children: React.ReactNode;
  /** 2xl: documento com painel ao lado (a NFS-e no layout do Conta Azul). xl: leitura de documento (prévia de PDF e de anexo), na largura das camadas antigas de prévia (896 px) */
  tamanho?: "sm" | "md" | "lg" | "xl" | "2xl";
  /**
   * No celular, o painel sobe da base da tela (folha), ao alcance do polegar; a partir de 640 px fica centrado
   * como sempre. Usado no app do técnico (menu "Mais ações", "Detalhes" e comentários da OS).
   */
  folha?: boolean;
}

/**
 * A camada do modal: o voltar do aparelho e o Esc fecham só ela (com alteração não salva dentro dela, pergunta
 * antes) e o foco fica preso no painel. O Modal usa; o app do técnico também, na tela cheia com a barra fina
 * (components/tecnico/tela-interna).
 */
export function useCamadaModal(aberto: boolean, onFechar: () => void, painelRef: React.RefObject<HTMLElement | null>) {
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  // ROBO-27: quem tinha o foco é anotado no render que abre, antes de um campo com autoFocus de dentro pegar o foco.
  // Anotado só no efeito, era o próprio campo (que some ao fechar), e o foco caía no início da página.
  const antesRef = useRef<HTMLElement | null>(null);
  const abertoRef = useRef(false);
  if (aberto && !abertoRef.current && typeof document !== "undefined") antesRef.current = document.activeElement as HTMLElement | null;
  abertoRef.current = aberto;
  // Esc fecha só a camada do topo (modal dentro de gaveta não fecha a gaveta); foco preso no modal
  useEffect(() => {
    if (!aberto) return;
    // D15: o voltar do aparelho fecha só esta camada (com alteração não salva dentro dela, pergunta antes)
    const vigia = vigiarAlteracoes(() => painelRef.current);
    const camada = abrirCamada({ fechar: () => fecharRef.current(), podeSair: vigia.podeSair, cancelarPergunta: vigia.cancelarPergunta });
    const antes = antesRef.current;
    // ROBO-24/25/33: o foco entra no diálogo ao abrir (ficava no botão, atrás do fundo escuro). Campo com autoFocus
    // dentro já está focado e fica; senão vai para o painel (tabIndex -1), sem rolar e sem abrir o teclado do celular.
    const painel = painelRef.current;
    if (painel && painel.hasAttribute("tabindex") && !painel.contains(document.activeElement)) painel.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (!noTopo(camada)) return;
      if (e.key === "Escape") { e.stopPropagation(); fecharRef.current(); return; }
      prenderFoco(e, painelRef.current);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      vigia.parar();
      fecharCamada(camada);
      if (antes && document.contains(antes)) antes.focus?.();
    };
  }, [aberto, painelRef]);
  // G9 (teste de campo 19/12, OS-4479): ao fechar, o campo com foco DENTRO da camada perde o foco ANTES de a camada sair
  // da página. O Safari do iPhone não avisa quando o campo focado é tirado da página (sem blur/focusout): o teclado
  // fechava sem devolver a tela, o app do técnico ficava achando que o teclado estava aberto e a área do app ficava
  // deslocada, com a lista cortada no meio da tela. Acontecia ao concluir a atividade com o resumo em edição: o botão
  // que abriu o Concluir (o rodapé da OS) some na conclusão, e o foco não tinha para onde voltar.
  // (o efeito de layout desfaz antes de o React tirar os nós da página; o efeito comum desfaz depois)
  useLayoutEffect(() => {
    if (!aberto) return;
    const painel = painelRef.current;
    return () => {
      const ativo = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
      if (ativo && painel?.contains(ativo)) ativo.blur?.();
    };
  }, [aberto, painelRef]);
}

export function Modal({ aberto, onFechar, titulo, children, tamanho = "md", folha = false }: ModalProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  useCamadaModal(aberto, onFechar, painelRef);

  if (!aberto) return null;

  return (
    // text-left/whitespace-normal: o modal é renderizado no lugar do botão (ex.: célula "Ações" alinhada à
    // direita e sem quebra de linha) e não pode herdar esse alinhamento
    <div className={cn("fixed inset-0 flex justify-center text-left whitespace-normal", folha ? "items-end sm:items-center sm:p-4" : "items-center p-4", CAMADA.modal)}
      role="dialog" aria-modal="true" aria-label={titulo} data-modal {...(folha && { "data-folha": "" })}>
      <div className="absolute inset-0 bg-ink/40" onClick={onFechar} />
      {/* scroll-pt-20: o que a folha rola até (campo com foco, seção levada à vista) para ABAIXO do cabeçalho fixo, e não
          atrás dele (no "Concluir", o título "Material padrão" e o "Lançar material" ficavam cortados em cima) */}
      <div ref={painelRef} data-painel-modal tabIndex={-1} className={cn(
        "relative bg-white border border-surface-border shadow-elevated w-full overflow-y-auto scroll-pt-20 focus:outline-none",
        folha ? "rounded-t-2xl sm:rounded-card max-h-[85vh] sm:max-h-[90vh] pb-[env(safe-area-inset-bottom)]" : "rounded-card max-h-[90vh]",
        { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl", "2xl": "max-w-6xl" }[tamanho], // largura-propria: diálogo: o tamanho da janela (lib/layout/largura-conteudo.ts)
      )}>
        {/* z-10: o cabeçalho fixo fica ACIMA do conteúdo que rola (miniatura, seletor e outros elementos
            posicionados passavam por cima do título) */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border sticky top-0 z-10 bg-white">
          <h3 className="font-display text-base font-semibold text-ink">{titulo}</h3>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 -mr-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page relative before:absolute before:-inset-2 before:content-['']"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
