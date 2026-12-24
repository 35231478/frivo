"use client";

import { CAMADA } from "@/lib/ui/camadas";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { ArrowLeft, X } from "lucide-react";
import { IndicadorErroAba } from "@/components/ui/formulario-erros";
import { abrirCamada, fecharCamada, noTopo, prenderFoco, quandoHistoricoLivre } from "@/components/ui/camadas";
import { vigiarAlteracoes } from "@/components/ui/voltar-camada";
import { confirmar } from "@/components/ui/avisos";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";
import { BORDAS_TELA_CHEIA, CLASSE_CORPO_TELA_CHEIA, CLASSE_GAVETA, CLASSE_TELA_CHEIA, tamanhoDaLargura, type TamanhoJanela } from "@/lib/ui/janela";
import { focarPrimeiroCampo, teclaDeConfirmar, useFocoQueSumiu, usePadraoRodape } from "@/components/ui/padrao-janela";

type Icone = React.ComponentType<{ className?: string }>;

/**
 * O painel da gaveta onde o conteúdo está (null = página). Barras e modais flutuantes que nascem de
 * um conteúdo dentro da gaveta (ex.: ações em massa de um cadastro em Configurações) usam este
 * painel como destino: ficam na mesma camada da gaveta (acima do escurecido) e não atrás dela.
 */
const PainelGavetaCtx = createContext<HTMLElement | null>(null);
export const usePainelGaveta = () => useContext(PainelGavetaCtx);

export interface DrawerAba {
  id: string;
  label: string;
  icone?: Icone;
  /** Erros de formulário nesta aba (ERRO NO CAMPO): ponto vermelho com a contagem */
  erros?: number;
}

interface DrawerProps {
  aberto: boolean;
  onFechar: () => void;
  titulo: React.ReactNode;
  children: React.ReactNode;
  /** Uma das três larguras fixas do padrão (lib/ui/janela.ts): pequena (480 px), média (760, o padrão) ou grande (1120) */
  tamanho?: TamanhoJanela;
  /** Formulário em tela cheia, como o do Conta Azul (lib/ui/janela.ts): o painel toma a tela e o corpo fica centralizado */
  telaCheia?: boolean;
  /** Antigo: classes de largura soltas. Valem pelo tamanho do padrão mais perto (tamanhoDaLargura) */
  largura?: string;
  /** Ações fixas no rodapé (ex.: Cancelar / Salvar). */
  rodape?: React.ReactNode;
  /** Abas opcionais no topo do painel. */
  abas?: DrawerAba[];
  abaAtiva?: string;
  onAbaChange?: (id: string) => void;
  /**
   * PJ4.2 (decisão 16): a gaveta guarda RASCUNHO e diz se há mudança não salva. Com ela, o Esc, o clique fora, o X e o
   * voltar do aparelho perguntam antes de fechar (uma pergunta só); sem mudança, fecham direto. Ausente: a gaveta
   * conta sozinha o que foi digitado dentro dela, e pergunta do mesmo jeito.
   */
  alteracoesNaoSalvas?: boolean;
  /** Ações do registro no cabeçalho, ao lado do fechar (ex.: Duplicar, Arquivar). */
  acoes?: React.ReactNode;
  /** Como na transferência do Conta Azul: uma seta ← antes do título fecha, no lugar do × à direita */
  setaVoltar?: boolean;
}

/**
 * A gaveta do sistema, no padrão do Conta Azul (lib/ui/janela.ts): desliza da direita numa das três larguras fixas,
 * com o título e o X, uma linha, o conteúdo que rola só no meio, e o rodapé preso embaixo (a prop `rodape`, ou a
 * fileira de botões no fim do conteúdo), com o Cancelar à esquerda e a ação à direita. Fundo escurecido e travado.
 * Esc, clique fora e X perguntam antes de fechar quando há algo digitado. Acessível: foco vai para o painel ao abrir,
 * fica preso nele (Tab) e volta para quem abriu; com camadas uma dentro da outra, Esc fecha só a de cima.
 */
export function Drawer({ aberto, onFechar, titulo, children, tamanho, largura, telaCheia, rodape, abas, abaAtiva, onAbaChange, alteracoesNaoSalvas, acoes, setaVoltar = false }: DrawerProps) {
  const [montado, setMontado] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const idTitulo = useId();
  const painelRef = useRef<HTMLDivElement>(null);
  const [painel, setPainel] = useState<HTMLDivElement | null>(null);
  // Referência estável (uma função nova a cada render faria o React chamar null/painel de novo sempre)
  const refPainel = useCallback((el: HTMLDivElement | null) => { painelRef.current = el; setPainel(el); }, []);
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  const alteracoesRef = useRef(alteracoesNaoSalvas);
  alteracoesRef.current = alteracoesNaoSalvas;
  const vigiaRef = useRef<ReturnType<typeof vigiarAlteracoes> | null>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const rodapeRef = useRef<HTMLDivElement>(null);
  // Esc, clique fora e X: com rascunho não salvo (decisão 16) ou com algo digitado, pergunta antes
  const fecharPerguntando = useCallback(async () => {
    const alterado = alteracoesRef.current ?? vigiaRef.current?.alterado() ?? false;
    if (alterado) {
      if (!(await confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true }))) return;
      // A pergunta tem a entrada dela no histórico (o voltar do aparelho): fecha depois que ela sai
      quandoHistoricoLivre(() => fecharRef.current());
      return;
    }
    fecharRef.current();
  }, []);

  // Monta ao abrir; mantém montado durante a animação de saída.
  useEffect(() => {
    if (aberto) {
      setMontado(true);
      const r = requestAnimationFrame(() => setEntrando(true));
      return () => cancelAnimationFrame(r);
    }
    if (montado) {
      setEntrando(false);
      const t = setTimeout(() => setMontado(false), 300);
      return () => clearTimeout(t);
    }
  }, [aberto, montado]);

  // ESC fecha (só a camada do topo) + foco preso no painel + scroll do body travado enquanto aberto.
  useEffect(() => {
    if (!aberto) return;
    // D15: o voltar do aparelho fecha só esta camada (com alteração não salva dentro dela, pergunta antes)
    const vigia = vigiarAlteracoes(() => painelRef.current);
    vigiaRef.current = vigia;
    // Quem diz se há rascunho (decisão 16) decide também a pergunta do voltar — uma só, nunca duas
    const podeSair = () => (alteracoesRef.current === undefined ? vigia.podeSair()
      : !alteracoesRef.current || confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true, semVoltar: true }));
    const camada = abrirCamada({ fechar: () => fecharRef.current(), podeSair, cancelarPergunta: vigia.cancelarPergunta });
    const antes = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (!noTopo(camada)) return;
      // Esc já tratado por algo de dentro (ex.: cancelar um arrastar pelo teclado no montador de equipes): não fecha
      if (e.key === "Escape") { if (e.defaultPrevented) return; e.stopPropagation(); void fecharPerguntando(); return; }
      if (teclaDeConfirmar(e, painelRef.current)) return;
      prenderFoco(e, painelRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      vigia.parar();
      if (vigiaRef.current === vigia) vigiaRef.current = null;
      fecharCamada(camada);
      if (antes && document.contains(antes)) antes.focus?.();
    };
  }, [aberto, fecharPerguntando]);

  // Ao abrir, o foco entra no painel (leitor de tela anuncia o título) — sem tirar de um campo
  // que já pegou o foco sozinho (autoFocus)
  useEffect(() => {
    const p = painelRef.current;
    if (aberto && montado && p && !p.contains(document.activeElement)) p.focus();
    // No computador, o foco segue para o 1º campo (digitar direto, como no Conta Azul)
    if (aberto && montado) focarPrimeiroCampo(p, corpoRef.current);
  }, [aberto, montado]);

  // O rodapé no padrão: o da prop `rodape` ou, sem ela, a fileira de botões no fim do conteúdo
  useFocoQueSumiu(painelRef, aberto && montado);
  usePadraoRodape(aberto && montado, rodape ? rodapeRef : corpoRef, { oProprio: !!rodape });

  if (!montado || typeof document === "undefined") return null;

  return createPortal(
    <div className={cn("fixed inset-0", CAMADA.gaveta)} data-gaveta data-tamanho-janela={telaCheia ? "cheia" : tamanho ?? tamanhoDaLargura(largura)}>
      <div
        onClick={() => void fecharPerguntando()} data-fundo-janela
        className={cn("absolute inset-0 bg-ink/40 transition-opacity duration-300", entrando ? "opacity-100" : "opacity-0")}
      />
      <div
        ref={refPainel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={cn(
          // App instalado no iPhone (barra do relógio translúcida): o título e o X não ficam sob o relógio, nem o rodapé
          // ("Ver a lista", "Salvar") sob a barra de início. No computador as duas áreas valem 0.
          "absolute right-0 top-0 h-full bg-white border-l border-surface-border shadow-elevated flex flex-col transition-transform duration-300 ease-out outline-none pt-[var(--area-segura-topo)] pb-[var(--area-segura-baixo)]",
          telaCheia ? CLASSE_TELA_CHEIA : CLASSE_GAVETA[tamanho ?? tamanhoDaLargura(largura)], // largura-propria: diálogo: o tamanho da gaveta (lib/ui/janela.ts)
          entrando ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header: superfície branca com divisória (sistema de design) */}
        <div className={cn("flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-surface-border shrink-0", telaCheia && BORDAS_TELA_CHEIA)}>
          {setaVoltar && (
            <button type="button" onClick={() => void fecharPerguntando()} title="Voltar" aria-label="Voltar" data-gaveta-voltar
              className="alvo-44 p-1.5 -ml-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page transition-colors shrink-0">
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h3 id={idTitulo} className={cn("font-display text-base font-semibold text-ink truncate", setaVoltar && "flex-1 min-w-0")}>{titulo}</h3>
          {acoes && <div className="ml-auto flex items-center gap-1 shrink-0" data-acoes-gaveta>{acoes}</div>}
          {!setaVoltar && (
            <button
              type="button"
              onClick={() => void fecharPerguntando()}
              title="Fechar"
              aria-label="Fechar"
              className="alvo-44 p-1.5 -mr-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Abas opcionais */}
        {abas && abas.length > 0 && (
          <nav className="flex gap-1 px-4 border-b border-surface-border bg-white shrink-0 overflow-x-auto">
            {abas.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onAbaChange?.(t.id)}
                className={cn(
                  "flex items-center gap-2 px-3 py-3 -mb-px text-sm font-medium border-b-2 whitespace-nowrap transition-colors",
                  abaAtiva === t.id ? "border-acento text-acento font-semibold" : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {t.icone && <t.icone className="w-4 h-4" />} {t.label}
                {!!t.erros && <IndicadorErroAba n={t.erros} />}
              </button>
            ))}
          </nav>
        )}

        {/* Conteúdo (rolável). No desktop, o fim reserva o espaço do botão "Anotar" (--folga-anotacoes, só existe com
            a ferramenta do dono montada): a última linha rola até acima dele. Com rodapé, desconta a altura do rodapé. */}
        <div ref={corpoRef} data-corpo-janela className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 scroll-pb-24", rodape ? "lg:pb-[max(1.25rem,calc(var(--folga-anotacoes,0px)-4.5rem))]" : "lg:pb-[max(1.25rem,var(--folga-anotacoes,0px))]")}>
          <PainelGavetaCtx.Provider value={painel}>{telaCheia ? <div className={CLASSE_CORPO_TELA_CHEIA}>{children}</div> : children}</PainelGavetaCtx.Provider>
        </div>

        {/* Rodapé de ações (data-rodape-acoes: o botão "Anotar" sobe acima dele, sem cobrir Salvar/Inativar) */}
        {rodape && (
          <div ref={rodapeRef} className={cn("flex items-center justify-end gap-2 px-5 py-4 border-t border-surface-border bg-white shrink-0", telaCheia && BORDAS_TELA_CHEIA)} data-rodape-acoes>
            {rodape}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
