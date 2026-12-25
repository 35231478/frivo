"use client";

import { CAMADA } from "@/lib/ui/camadas";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { abrirCamada, fecharCamada, noTopo, prenderFoco, quandoHistoricoLivre } from "@/components/ui/camadas";
import { vigiarAlteracoes } from "@/components/ui/voltar-camada";
import { BORDAS_TELA_CHEIA, CLASSE_CORPO_TELA_CHEIA, CLASSE_JANELA, tamanhoDaJanela, type TamanhoJanela, type TamanhoModalAntigo } from "@/lib/ui/janela";
import { focarPrimeiroCampo, teclaDeConfirmar, useFocoQueSumiu, usePadraoRodape } from "@/components/ui/padrao-janela";

interface ModalProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: string;
  children: React.ReactNode;
  /**
   * Uma das três larguras fixas do padrão (lib/ui/janela.ts): pequena (480 px, o padrão), média (760) ou grande
   * (1120: documento, prévia de PDF, NFS-e com o painel ao lado). Os nomes antigos valem: sm e md são a pequena, lg a
   * média, xl e 2xl a grande.
   */
  tamanho?: TamanhoJanela | TamanhoModalAntigo;
  /**
   * No celular, o painel sobe da base da tela (folha), ao alcance do polegar; a partir de 640 px fica centrado
   * como sempre. Usado no app do técnico (menu "Mais ações", "Detalhes" e comentários da OS).
   */
  folha?: boolean;
  /**
   * Ocupa a tela inteira, com o conteúdo numa coluna no meio (as configurações que o Conta Azul abre em página própria).
   * "cartao": o conteúdo na largura toda, sobre o fundo da página: quem usa põe os cartões brancos
   * (Cadastrar conta financeira, Conciliação automática). Nos dois, o RodapeJanela, filho direto, fica preso embaixo
   */
  telaCheia?: boolean | "cartao";
}

/**
 * A camada do modal: o voltar do aparelho, o Esc, o clique fora e o X fecham só ela (com algo digitado dentro dela,
 * perguntam antes: "Descartar edições?") e o foco fica preso no painel. Enter num campo sem formulário e Ctrl+Enter
 * confirmam a ação do rodapé. O Modal usa; o app do técnico também, na tela cheia com a barra fina
 * (components/tecnico/tela-interna). Devolve o fechar que pergunta (para o fundo e o X).
 */
export function useCamadaModal(aberto: boolean, onFechar: () => void, painelRef: React.RefObject<HTMLElement | null>): () => void {
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  // Quem diz se há algo digitado (o vigia da camada aberta)
  const vigiaRef = useRef<ReturnType<typeof vigiarAlteracoes> | null>(null);
  const fecharPerguntando = useCallback(() => {
    // Quem está em volta já pergunta com o rascunho dele (o app do técnico, ToqueNaCamada): não pergunta duas vezes
    const propria = !!painelRef.current?.closest("[data-pergunta-propria]");
    const r = vigiaRef.current && !propria ? vigiaRef.current.perguntarAoFechar() : true;
    if (r === true) { fecharRef.current(); return; }
    if (r === false) return;
    // "Sair sem salvar": a pergunta tem a entrada dela no histórico (o voltar do aparelho); fecha depois que ela sai
    void r.then((ok) => { if (ok) quandoHistoricoLivre(() => fecharRef.current()); });
  }, []);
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
    vigiaRef.current = vigia;
    const camada = abrirCamada({ fechar: () => fecharRef.current(), podeSair: vigia.podeSair, cancelarPergunta: vigia.cancelarPergunta });
    const antes = antesRef.current;
    // ROBO-24/25/33: o foco entra no diálogo ao abrir (ficava no botão, atrás do fundo escuro). Campo com autoFocus
    // dentro já está focado e fica; senão vai para o painel (tabIndex -1), sem rolar e sem abrir o teclado do celular.
    const painel = painelRef.current;
    if (painel && painel.hasAttribute("tabindex") && !painel.contains(document.activeElement)) painel.focus({ preventScroll: true });
    // No computador, o foco segue para o 1º campo (digitar direto, como no Conta Azul)
    focarPrimeiroCampo(painel, painel?.querySelector<HTMLElement>("[data-corpo-janela]") ?? null);
    function onKey(e: KeyboardEvent) {
      if (!noTopo(camada)) return;
      // Esc já tratado por algo de dentro (uma lista aberta, um calendário): não fecha a janela
      if (e.key === "Escape") { if (e.defaultPrevented) return; e.stopPropagation(); fecharPerguntando(); return; }
      if (teclaDeConfirmar(e, painelRef.current)) return;
      prenderFoco(e, painelRef.current);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      vigia.parar();
      if (vigiaRef.current === vigia) vigiaRef.current = null;
      fecharCamada(camada);
      if (antes && document.contains(antes)) antes.focus?.();
    };
  }, [aberto, painelRef, fecharPerguntando]);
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
  return fecharPerguntando;
}

/**
 * A janela do sistema, no padrão do Conta Azul (lib/ui/janela.ts): uma das três larguras fixas, o título com o X e uma
 * linha embaixo, o conteúdo que rola só no meio e o rodapé preso embaixo, com uma linha em cima, o Cancelar à esquerda
 * e a ação à direita. O rodapé é a fileira de botões no fim do conteúdo (ou o que vier em `RodapeJanela`): não precisa
 * de nada em cada tela. O fundo fica travado e escurecido.
 * Abre no alto da tela, no mesmo lugar da confirmação (components/ui/avisos.tsx).
 */
export function Modal({ aberto, onFechar, titulo, children, tamanho = "pequena", folha = false, telaCheia = false }: ModalProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const fechar = useCamadaModal(aberto, onFechar, painelRef);
  usePadraoRodape(aberto, corpoRef);
  useFocoQueSumiu(painelRef, aberto);

  if (!aberto) return null;

  return (
    // text-left/whitespace-normal: o modal é renderizado no lugar do botão (ex.: célula "Ações" alinhada à
    // direita e sem quebra de linha) e não pode herdar esse alinhamento
    <div className={cn("fixed inset-0 !m-0 flex justify-center text-left whitespace-normal", folha ? "items-end sm:items-start sm:p-4 sm:pt-10" : telaCheia ? "" : "items-start p-4 pt-[max(1rem,var(--area-segura-topo))] sm:pt-10", CAMADA.modal)}
      role="dialog" aria-modal="true" aria-label={titulo} data-modal data-tamanho-janela={tamanhoDaJanela(tamanho)} {...(folha && { "data-folha": "" })} {...(telaCheia && { "data-tela-cheia": "" })}>
      <div className="absolute inset-0 bg-ink/40" onClick={fechar} data-fundo-janela />
      <div ref={painelRef} data-painel-modal tabIndex={-1} className={cn(
        "relative bg-white w-full flex flex-col overflow-hidden focus:outline-none",
        !telaCheia && "border border-surface-border shadow-elevated",
        telaCheia ? "h-[100dvh]" : folha ? "rounded-t-2xl sm:rounded-card max-h-[85vh] sm:max-h-[90vh] pb-[env(safe-area-inset-bottom)]" : "rounded-card max-h-[90vh]",
        !telaCheia && CLASSE_JANELA[tamanhoDaJanela(tamanho)], // largura-propria: diálogo: o tamanho da janela (lib/ui/janela.ts)
      )}>
        {/* O título e o X, com a linha embaixo: fora da rolagem */}
        <div className={cn("flex items-center justify-between gap-3 px-5 py-4 border-b border-surface-border shrink-0 bg-white", telaCheia && BORDAS_TELA_CHEIA)} data-cabecalho-janela>
          {/* Em tela cheia, o título do tamanho dos outros formulários (components/ui/tela-cheia) */}
          <h3 className={cn("font-display font-semibold text-ink", telaCheia ? "text-lg sm:text-[22px]" : "text-base")}>{titulo}</h3>
          <button type="button" onClick={fechar} aria-label="Fechar" className="p-1 -mr-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page relative before:absolute before:-inset-2 before:content-['']"><X className="w-5 h-5" /></button>
        </div>
        {/* Só o meio rola (sem levar a página junto). scroll-pb: o campo levado à vista fica acima do rodapé preso */}
        <div ref={corpoRef} className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 scroll-pt-4 scroll-pb-24", telaCheia && "flex flex-col", telaCheia === "cartao" && "bg-surface-page")} data-corpo-janela>
          {/* Na tela cheia, o RodapeJanela fica preso embaixo mesmo com pouco conteúdo */}
          {telaCheia
            ? <div className={cn("mx-auto w-full flex-1 flex flex-col [&>[data-rodape-janela]]:mt-auto" /* largura-propria: diálogo: os cartões na largura da janela em tela cheia */, telaCheia !== "cartao" && CLASSE_CORPO_TELA_CHEIA)}>{children}</div>
            : children}
        </div>
      </div>
    </div>
  );
}

/** O rodapé explícito de uma janela ou gaveta: Cancelar à esquerda (`data-cancelar-janela`) e a ação à direita */
export function RodapeJanela({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-center justify-end gap-2", className)} data-rodape-janela="">{children}</div>;
}
