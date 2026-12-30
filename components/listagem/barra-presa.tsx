"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { gravarTamanhoPreferido } from "@/components/listagem/listagem-ui";
import { faixa, TAMANHO_PADRAO, TAMANHOS_PAGINA } from "@/lib/listagem";
import { ALTURA_BARRA_PRESA, ENCAIXE_CABECALHO, ID_ROLAGEM, mostraBarraPresa, VAR_TOPO_PRESO } from "@/lib/listagem/barra-presa";
import { cn } from "@/lib/utils";

/** O lugar do ✓ na opção que não é a de agora (os textos ficam alinhados) */
const SemMarca = ({ className }: { className?: string }) => <span className={className} aria-hidden />;

/**
 * As páginas no alto da lista, como no Conta Azul: ‹ [1 - 25 de 64 ▾] ›. As setas mudam de página e o meio abre a
 * escolha de quantas por página (a mesma, lembrada, do rodapé).
 */
/** As páginas da lista do menu: todas ou, na lista muito longa, as 100 de cada lado da atual */
export function paginasDoMenu(pagina: number, ultima: number): number[] {
  const de = ultima <= 200 ? 1 : Math.max(1, pagina - 100), ate = ultima <= 200 ? ultima : Math.min(ultima, pagina + 100);
  return Array.from({ length: ate - de + 1 }, (_, i) => de + i);
}

export function PaginacaoTopo({ total, pagina, porPagina, onNavegar, padrao = TAMANHO_PADRAO, alta = false }: {
  total: number; pagina: number; porPagina: number; padrao?: number;
  onNavegar: (mudancas: Record<string, string | null>, manterPagina?: boolean) => void;
  /** A altura dos campos da barra presa (36px), em vez da faixa da tabela (28px) */
  alta?: boolean;
}) {
  if (total <= 0) return null;
  const { de, ate } = faixa(pagina, porPagina, total);
  const ultima = Math.max(1, Math.ceil(total / porPagina));
  const ir = (p: number) => onNavegar({ pagina: p <= 1 ? null : String(p) }, true);
  const seta = "self-stretch px-2 text-primary-600 hover:bg-primary-50 disabled:text-ink-subtle disabled:opacity-50 disabled:hover:bg-transparent";
  const n = (v: number) => v.toLocaleString("pt-BR");
  return (
    <div className={cn("inline-flex items-stretch rounded-lg border border-surface-border bg-white overflow-hidden shrink-0", alta ? "h-9" : "h-7")} data-paginacao-topo>
      <button type="button" disabled={pagina <= 1} onClick={() => ir(pagina - 1)} className={seta} title="Página anterior" aria-label="Página anterior" data-topo-anterior><ChevronLeft className="w-4 h-4" /></button>
      <MenuAcoes rotulo="Páginas e itens por página" largura="min-w-44" dadosGatilho={{ "data-topo-faixa": "" }}
        classeGatilho={cn("h-full inline-flex items-center gap-1 px-2.5 border-x border-surface-border font-semibold text-primary-700 tabular-nums whitespace-nowrap hover:bg-primary-50", alta ? "text-sm" : "text-xs")}
        gatilho={<>{n(de)} - {n(ate)} de {n(total)} <ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}>
        {(f) => <>
          {/* Como no Conta Azul: um clique na faixa abre a lista de páginas; embaixo, os itens por página */}
          {ultima > 1 && paginasDoMenu(pagina, ultima).map((p) => {
            const x = faixa(p, porPagina, total);
            return (
              <ItemMenu key={p} id={`topo-pagina-${p}`} icone={p === pagina ? Check : SemMarca} dados={p === pagina ? { "data-pagina-atual": "" } : undefined}
                onClick={() => { f(); if (p !== pagina) ir(p); }}>
                {n(x.de)} - {n(x.ate)}
              </ItemMenu>
            );
          })}
          {ultima > 1 && <SeparadorMenu />}
          {TAMANHOS_PAGINA.map((t) => (
          <ItemMenu key={`por-${t}`} id={`topo-por-${t}`} icone={t === porPagina ? Check : SemMarca}
            onClick={() => { f(); if (t === porPagina) return; gravarTamanhoPreferido(t); onNavegar({ por: t === padrao ? null : String(t) }); }}>
            {t} por página
          </ItemMenu>
          ))}
        </>}
      </MenuAcoes>
      <button type="button" disabled={pagina >= ultima} onClick={() => ir(pagina + 1)} className={seta} title="Próxima página" aria-label="Próxima página" data-topo-proxima><ChevronRight className="w-4 h-4" /></button>
    </div>
  );
}

/**
 * A barra que fica presa no alto da área que rola quando a barra de filtros da tela (`filtros`, seletor CSS) sai pelo
 * alto, como no Conta Azul: a pesquisa, o período, "Voltar ao topo" e as páginas. No celular, a pesquisa e a seta. Ela
 * também diz ao cabeçalho da tabela (TabelaPro `cabecalhoPreso`) onde parar.
 */
export function BarraPresa({ filtros, busca, periodo, paginas }: { filtros: string; busca: ReactNode; periodo: ReactNode; paginas: ReactNode }) {
  const [lugar, setLugar] = useState<{ topo: number; esquerda: number; largura: number } | null>(null);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = document.getElementById(ID_ROLAGEM);
    if (!area) return;
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const alvo = document.querySelector<HTMLElement>(filtros);
      if (!alvo) return;
      // Lê tudo antes de escrever: mudar a variável no meio das leituras fazia o navegador arrumar a tela inteira outra vez
      const topoPreso = `${ALTURA_BARRA_PRESA - ENCAIXE_CABECALHO - (parseFloat(getComputedStyle(area).paddingTop) || 0)}px`;
      const r = area.getBoundingClientRect(), largura = area.clientWidth;
      const mostra = r.height > 0 && mostraBarraPresa({ filtrosFundo: alvo.getBoundingClientRect().bottom, areaTopo: r.top });
      if (area.style.getPropertyValue(VAR_TOPO_PRESO) !== topoPreso) area.style.setProperty(VAR_TOPO_PRESO, topoPreso);
      // A pesquisa deixou a lista curta e a barra vai sair: quem digita continua digitando no campo da tela
      if (!mostra && caixa.current?.contains(document.activeElement)) {
        alvo.querySelector<HTMLInputElement>("[data-busca]")?.focus({ preventScroll: true });
      }
      setLugar((a) => {
        if (!mostra) return null;
        const n = { topo: r.top, esquerda: r.left, largura };
        return a && a.topo === n.topo && a.esquerda === n.esquerda && a.largura === n.largura ? a : n;
      });
    };
    const agendar = () => { if (!quadro) quadro = requestAnimationFrame(medir); };
    agendar();
    area.addEventListener("scroll", agendar, { passive: true });
    window.addEventListener("resize", agendar);
    const tamanho = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(agendar);
    tamanho?.observe(area);
    for (const f of area.children) tamanho?.observe(f);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      area.removeEventListener("scroll", agendar);
      window.removeEventListener("resize", agendar);
      tamanho?.disconnect();
      area.style.removeProperty(VAR_TOPO_PRESO);
    };
  }, [filtros]);

  if (!lugar) return null;
  const subir = () => {
    const calmo = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(ID_ROLAGEM)?.scrollTo({ top: 0, behavior: calmo ? "auto" : "smooth" });
  };
  return (
    // !m-0: a página espaça os blocos com margem (space-y), e ela desceria a barra
    <div ref={caixa} role="region" aria-label="Pesquisa, período e páginas" data-barra-presa
      style={{ top: lugar.topo, left: lugar.esquerda, width: lugar.largura, height: ALTURA_BARRA_PRESA }}
      className="fixed z-20 !m-0 flex items-center gap-3 px-4 sm:px-6 bg-white border-b border-surface-border shadow-card print:hidden">
      <div className="min-w-0 flex-1 md:max-w-xs">{busca}</div>
      <div className="hidden md:block md:ml-auto [&_[data-periodo-rotulo-tela]]:sr-only">{periodo}</div>
      <button type="button" onClick={subir} data-voltar-topo aria-label="Voltar ao topo"
        className="inline-flex items-center gap-1.5 shrink-0 h-9 px-2 rounded-lg text-sm font-semibold text-primary-700 hover:bg-primary-50 max-md:min-w-11 max-md:justify-center">
        <ArrowUp className="w-4 h-4" aria-hidden /> <span className="hidden lg:inline">Voltar ao topo</span>
      </button>
      <div className="hidden md:flex">{paginas}</div>
    </div>
  );
}
