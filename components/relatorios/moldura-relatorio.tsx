"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronsDownUp, ChevronsUpDown, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { abrirCamada, fecharCamada, noTopo, prenderFoco } from "@/components/ui/camadas";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";
import { AcessarOutroRelatorio } from "@/components/relatorios/acessar-outro";
import { ChipLista } from "@/components/financeiro/relacao-contas-view";
import { rotuloDoChip, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import type { FormatoTabela } from "@/lib/relatorios/tabela";

/**
 * A tela cheia do relatório: uma camada da página, e não a do navegador (no iPhone ela só existe para vídeo, e no
 * computador a gaveta e os menus ficariam atrás dela). O Esc e o voltar do aparelho saem.
 */
function useTelaCheia() {
  const quadro = useRef<HTMLElement>(null);
  const [cheia, setCheia] = useState(false);
  const alternar = useCallback(() => setCheia((v) => !v), []);
  useEffect(() => {
    if (!cheia) return;
    const sair = () => setCheia(false);
    const id = abrirCamada({ fechar: sair });
    const tecla = (e: KeyboardEvent) => {
      if (!noTopo(id)) return;
      if (e.key === "Escape" && !e.defaultPrevented) sair();
      else prenderFoco(e, quadro.current);
    };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); fecharCamada(id); };
  }, [cheia]);
  return { quadro, cheia, alternar };
}

export interface MolduraRelatorioProps {
  /** O id no catálogo (lib/financeiro/relatorios): a estrela e o "Acessar outro relatório" */
  id: string;
  titulo: string;
  /** O grupo do catálogo, ao lado do título */
  grupo: string;
  /** Uma linha curta embaixo do título (menos de 110 caracteres) */
  sub?: ReactNode;
  /** O endereço de cada formato do Exportar */
  exportar?: (formato: FormatoTabela) => string;
  /** A tabela com níveis: um ícone só, que abre ou fecha todos */
  niveis?: { tudoAberto: boolean; alternar: () => void; vazio?: boolean };
  /** Botões do relatório, antes do Exportar */
  acoes?: ReactNode;
  /** As pílulas de filtro, na faixa em cima da tabela */
  pilulas?: ReactNode;
  /** O gráfico do relatório, entre o título e a tabela. A tela cheia mostra só a tabela */
  grafico?: ReactNode;
  carregando?: boolean;
  /** A tabela: rola dentro do quadro, com o cabeçalho preso no alto (`thead` com CABECALHO_PRESO) */
  children: ReactNode;
}

/** Uma pílula de filtro: `marcados` null = todos. Marcar tudo volta a null */
export function PilulaRelatorio({ id, titulo, opcoes, marcados, aoMudar }: {
  id: string; titulo: string; opcoes: OpcaoChip[]; marcados: string[] | null; aoMudar: (valores: string[] | null) => void;
}) {
  return (
    <ChipLista id={id} titulo={titulo} opcoes={opcoes} marcados={marcados ?? opcoes.map((o) => o.valor)} rotulo={rotuloDoChip(marcados, opcoes)}
      aoAplicar={(v) => aoMudar(v.length === opcoes.length ? null : v)} />
  );
}

/** O cabeçalho das colunas preso no alto do quadro que rola */
export const CABECALHO_PRESO = "sticky top-0 z-20 bg-surface-alt text-xs font-semibold text-ink-muted";
/** A primeira coluna presa à esquerda (o fundo é o da linha) */
export const PRIMEIRA_PRESA = "sticky left-0 z-10";
/** A coluna do total presa à direita. No celular só a primeira fica presa: as duas cobririam a tabela */
export const TOTAL_PRESO = "md:sticky md:right-0 md:z-[5] bg-surface-alt md:shadow-[inset_1px_0_0_theme(colors.surface.border)]";

/**
 * A moldura de todo relatório aberto (diferenças do Conta Azul, linhas 116 a 123 e 132): o título com a estrela, a volta e
 * "Acessar outro relatório" embaixo dele, o Exportar em menu, abrir ou fechar os níveis, a tela cheia, as pílulas e a
 * tabela que rola por dentro.
 */
export function MolduraRelatorio({ id, titulo, grupo, sub, exportar, niveis, acoes, pilulas, grafico, carregando, children }: MolduraRelatorioProps) {
  const { quadro, cheia, alternar } = useTelaCheia();
  const icone = "p-2 rounded-lg text-primary-700 hover:bg-surface-alt disabled:opacity-40 disabled:pointer-events-none";
  return (
    <section ref={quadro} className={cn("card flex flex-col", cheia && cn("fixed inset-0 !m-0 rounded-none border-0 bg-white pt-[var(--area-segura-topo)] pb-[var(--area-segura-baixo)]", CAMADA.painelPagina))}
      data-quadro-relatorio={cheia ? "tela-cheia" : "pagina"} {...(cheia && { role: "dialog", "aria-modal": true, "aria-label": titulo })}>
      <header className="flex items-start justify-between gap-3 flex-wrap px-4 pt-3 pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <TituloComEstrela id={id} nome={titulo}><h1 className="text-lg font-semibold text-ink">{titulo}</h1></TituloComEstrela>
            <span className="text-xs px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted" data-grupo-relatorio>{grupo}</span>
          </div>
          {sub && <p className="text-sm text-ink-muted">{sub}</p>}
          <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm mt-1 print:hidden">
            <Link prefetch={false} href={URL_RELATORIOS} className="inline-flex items-center gap-1 text-primary-700 hover:underline" data-voltar-relatorios>
              <ArrowLeft className="w-4 h-4" aria-hidden /> Relatórios
            </Link>
            <AcessarOutroRelatorio atual={id} />
          </div>
        </div>
        <div className="flex items-center gap-1 flex-wrap print:hidden" data-acoes-relatorio>
          {acoes}
          {exportar && <ExportarRelatorio href={exportar} />}
          {niveis && (
            <button type="button" onClick={niveis.alternar} disabled={niveis.vazio} className={icone} data-expandir-tudo={niveis.tudoAberto ? "aberto" : "fechado"}
              aria-label={niveis.tudoAberto ? "Recolher tudo" : "Expandir tudo"} title={niveis.tudoAberto ? "Recolher tudo" : "Expandir tudo"}>
              {niveis.tudoAberto ? <ChevronsDownUp className="w-5 h-5" /> : <ChevronsUpDown className="w-5 h-5" />}
            </button>
          )}
          <button type="button" onClick={alternar} className={icone} aria-pressed={cheia} aria-label={cheia ? "Sair da tela cheia" : "Tela cheia"}
            title={cheia ? "Sair da tela cheia" : "Tela cheia"} data-tela-cheia>
            {cheia ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </div>
      </header>
      {grafico && !cheia && <div className="px-4 py-3 border-t border-surface-border">{grafico}</div>}
      {pilulas && <div className="flex items-center gap-2 flex-wrap max-md:flex-col max-md:items-start px-4 py-2 bg-surface-alt border-y border-surface-border print:hidden" data-pilulas-relatorio>{pilulas}</div>}
      <div className={cn("overflow-auto print:overflow-visible print:max-h-none", !pilulas && "border-t border-surface-border", cheia ? "flex-1 min-h-0 overscroll-contain" : "max-h-[72dvh] rounded-b-xl", carregando && "opacity-60")}
        aria-busy={carregando || undefined} data-rolagem-relatorio>
        {children}
      </div>
    </section>
  );
}
