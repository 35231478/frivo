"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, Maximize2, Minimize2 } from "lucide-react";
import { abrirCamada, fecharCamada, noTopo, prenderFoco } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";

/** Abaixo de `lg` é o celular e o tablet em pé: a mesma quebra do menu lateral */
const COMPUTADOR = "(min-width: 1024px)";
export const ehCelular = () => !window.matchMedia(COMPUTADOR).matches;

/** O quadro aberto na tela toda, por cima do cabeçalho e da barra de baixo, dentro da área segura do iPhone */
export const QUADRO_NA_TELA_TODA = cn(
  "max-lg:fixed max-lg:inset-0 max-lg:flex max-lg:flex-col max-lg:!m-0 max-lg:rounded-none max-lg:border-0 max-lg:bg-white",
  "max-lg:pt-[var(--area-segura-topo)] max-lg:pb-[var(--area-segura-baixo)]", CAMADA.painelPagina,
);

/**
 * A tela cheia de um relatório no celular. É uma camada da página, e não a do navegador (`requestFullscreen`): no
 * iPhone a do navegador só existe para vídeo, e o botão não fazia nada. O voltar do aparelho e o Esc saem dela; ao
 * virar computador (a janela cresce), sai sozinha.
 */
export function useTelaCheiaCelular<T extends HTMLElement = HTMLDivElement>() {
  const quadro = useRef<T>(null);
  const [cheia, setCheia] = useState(false);
  const alternar = useCallback(() => setCheia((v) => !v), []);
  useEffect(() => {
    if (!cheia) return;
    const sair = () => setCheia(false);
    const id = abrirCamada({ fechar: sair });
    const computador = window.matchMedia(COMPUTADOR);
    if (computador.matches) sair();
    const tecla = (e: KeyboardEvent) => {
      if (!noTopo(id)) return;
      if (e.key === "Escape" && !e.defaultPrevented) sair();
      else prenderFoco(e, quadro.current);
    };
    computador.addEventListener("change", sair);
    window.addEventListener("keydown", tecla);
    return () => { computador.removeEventListener("change", sair); window.removeEventListener("keydown", tecla); fecharCamada(id); };
  }, [cheia]);
  return { quadro, cheia, alternar };
}

const BOTAO = "inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg border border-surface-border bg-white text-sm font-medium text-ink-muted whitespace-nowrap disabled:opacity-40";

/**
 * A tabela larga de um relatório (vários meses, várias colunas), como a do Conta Azul no celular: uma tabela só, com a
 * rolagem dentro dela para os dois lados, o cabeçalho e a primeira coluna presos e, em cima, Recolher (ou Expandir) e
 * Tela cheia. No computador nada muda: a barra some e a tabela fica como era.
 *
 * O cartão da tabela recebe `cartao`; dentro dele vão `barra` e a caixa que rola, com `rolagem`. A primeira coluna é
 * presa pela própria tabela (`sticky left-0`), estreita e com quebra de linha até `sm`.
 */
export function useQuadroRelatorio({ titulo, niveis }: {
  /** O nome do relatório, no alto da tela cheia */
  titulo: string;
  /** Os níveis da tabela (seção › grupo › categoria). Sem níveis, só a Tela cheia */
  niveis?: { algumAberto: boolean; expandir: () => void; recolher: () => void };
}) {
  const { quadro, cheia, alternar } = useTelaCheiaCelular();
  const barra: ReactNode = (
    <div className={cn("lg:hidden flex items-center justify-end gap-2 px-3 py-2 border-b border-surface-border print:hidden", cheia && "order-first")} data-barra-quadro>
      {cheia && <p className="flex-1 min-w-0 text-sm font-semibold text-ink leading-tight" data-titulo-quadro>{titulo}</p>}
      {niveis && (
        <button type="button" onClick={niveis.algumAberto ? niveis.recolher : niveis.expandir} className={BOTAO} data-recolher={niveis.algumAberto ? "recolher" : "expandir"}>
          {niveis.algumAberto ? <><ChevronsDownUp className="w-4 h-4" aria-hidden /> Recolher</> : <><ChevronsUpDown className="w-4 h-4" aria-hidden /> Expandir</>}
        </button>
      )}
      <button type="button" onClick={alternar} aria-pressed={cheia} className={BOTAO} data-tela-cheia-relatorio>
        {cheia ? <><Minimize2 className="w-4 h-4" aria-hidden /> Sair</> : <><Maximize2 className="w-4 h-4" aria-hidden /> Tela cheia</>}
      </button>
    </div>
  );
  return {
    cartao: {
      ref: quadro, className: cn("card overflow-hidden", cheia && QUADRO_NA_TELA_TODA), "data-quadro-relatorio": cheia ? "tela-cheia" : "pagina",
      ...(cheia && { role: "dialog", "aria-modal": true, "aria-label": titulo }),
    },
    barra,
    rolagem: {
      className: cn(
        "overflow-x-auto max-lg:overflow-y-auto",
        "max-lg:[&_thead]:sticky max-lg:[&_thead]:top-0 max-lg:[&_thead]:z-20 max-lg:[&_thead]:bg-surface-alt",
        cheia ? "max-lg:flex-1 max-lg:min-h-0 max-lg:overscroll-contain" : "max-lg:max-h-[70dvh]",
      ),
      "data-rolagem-relatorio": "",
    },
  };
}
