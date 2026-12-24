"use client";

import type { ComponentType, ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { GavetaFiltros } from "@/components/listagem/gaveta-filtros";
import { alternarCampoDoFiltro } from "@/components/listagem/mais-filtros";

type Navegar = (m: Record<string, string | null>) => void;

/**
 * OS FILTROS DAS LISTAS, em duas peças que usam as mesmas definições (FiltroDef):
 * - BotaoFiltros, no cabeçalho (CabecalhoLista) das listas do OPERACIONAL: "Filtrar", como no Field, com o número de
 *   filtros ligados; abre a gaveta da casa (GavetaFiltros: busca, estrela e Salvos). Nas que seguem o Conta Azul, o
 *   lugar é do MaisFiltros (components/listagem/mais-filtros);
 * - FiltrosAplicados, logo abaixo do cabeçalho: uma etiqueta por filtro aplicado, cada uma com o X que tira o filtro,
 *   e "Limpar filtros". A linha só existe quando há filtro aplicado.
 * Os filtros continuam na URL (os mesmos parâmetros de antes: links antigos e filtros lembrados valem).
 */
export function BotaoFiltros({ tela, filtros, navegar, paramsExtras = [] }: {
  /** A lista (a chave dos favoritos) */
  tela: string;
  filtros: FiltroDef[];
  navegar: Navegar;
  /** Outros parâmetros que "Limpar filtros" do painel também tira (atalhos dos contadores, por exemplo) */
  paramsExtras?: string[];
}) {
  return <GavetaFiltros tela={tela} filtros={filtros} navegar={navegar} paramsExtras={paramsExtras} />;
}

/** Uma etiqueta fora das FiltroDef (ex.: o atalho de um contador que não tem par no painel) */
export interface EtiquetaFiltro { id: string; texto: string; remover: () => void }

export function filtroLigado(f: FiltroDef, sp: URLSearchParams | { get: (k: string) => string | null }) {
  return f.params.some((k) => (sp.get(k) ?? "") !== "") && f.etiqueta?.() !== null;
}

export function FiltrosAplicados({ filtros, navegar, extras = [], onLimpar, className, comMenu }: {
  filtros: FiltroDef[];
  navegar: Navegar;
  extras?: EtiquetaFiltro[];
  /** "Limpar filtros": tira todos (padrão: os parâmetros das FiltroDef e as etiquetas extras) */
  onLimpar?: () => void;
  className?: string;
  /**
   * Na tela com MaisFiltros: o nome da etiqueta reabre o campo, e o filtro único não tem etiqueta (ele já está à vista ao
   * lado da busca)
   */
  comMenu?: boolean;
}) {
  const sp = useSearchParams();
  const etiquetas: (EtiquetaFiltro & { campo?: boolean })[] = [
    ...(comMenu && filtros.length === 1 ? [] : filtros).filter((f) => filtroLigado(f, sp)).map((f) => ({
      id: f.id,
      campo: comMenu,
      texto: f.etiqueta?.() ?? f.label,
      remover: () => navegar(Object.fromEntries(f.params.map((k) => [k, null]))),
    })),
    ...extras,
  ];
  if (!etiquetas.length) return null;
  const tirarTodos = onLimpar ?? (() => {
    navegar(Object.fromEntries(filtros.flatMap((f) => f.params).map((k) => [k, null])));
    for (const e of extras) e.remover();
  });
  const limpar = () => { if (comMenu) alternarCampoDoFiltro(null); tirarTodos(); };
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-filtros-aplicados>
      {etiquetas.map((e) => (
        <span key={e.id} className="inline-flex items-center gap-1 max-w-full h-7 pl-2.5 pr-1 rounded-full bg-primary-50 border border-primary-200 text-xs font-medium text-primary-700" data-etiqueta-filtro={e.id}>
          {e.campo
            ? <button type="button" onClick={() => alternarCampoDoFiltro(e.id)} title="Editar este filtro" className="truncate hover:underline">{e.texto}</button>
            : <span className="truncate">{e.texto}</span>}
          <button type="button" onClick={e.remover} aria-label={`Tirar o filtro ${e.texto}`} title="Tirar este filtro" data-tirar-etiqueta={e.id}
            className="alvo-44 p-0.5 rounded-full hover:bg-primary-100 shrink-0">
            <X className="w-3.5 h-3.5" aria-hidden />
          </button>
        </span>
      ))}
      <button type="button" onClick={limpar} className="ml-1 text-xs font-medium text-ink-muted hover:text-atrasado" data-limpar-filtros>
        Limpar filtros
      </button>
    </div>
  );
}

/** Um contador de situação: o número e o nome; o clique liga/desliga o atalho de filtro */
export interface Contador {
  id: string;
  rotulo: string;
  valor: number;
  ativo: boolean;
  onClick: () => void;
  icone?: ComponentType<{ className?: string }>;
  /** A cor do ícone (ex.: "text-atrasado") */
  cor?: string;
  /** O principal (Ativos) aparece sempre, mesmo com zero */
  principal?: boolean;
  /** O que o contador conta, no title (sem texto na tela) */
  dica?: string;
}

/**
 * Os CONTADORES DE SITUAÇÃO, compactos, na barra da própria tabela: só os que têm contagem maior que zero (o
 * principal sempre; o ligado também, para poder desligar).
 */
export function ContadoresLista({ contadores, className }: { contadores: Contador[]; className?: string }) {
  const mostrados = contadores.filter((c) => c.principal || c.valor > 0 || c.ativo);
  if (!mostrados.length) return null;
  return (
    <div className={cn("flex items-center gap-1 overflow-x-auto min-w-0", className)} data-contadores-lista>
      {mostrados.map(({ id, rotulo, valor, ativo, onClick, icone: Icone, cor, dica }) => (
        <button
          key={id} type="button" onClick={onClick} aria-pressed={ativo} data-chip={id} data-contador={id} title={dica}
          className={cn("max-lg:min-h-11 shrink-0 inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs transition-colors whitespace-nowrap",
            ativo ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200" : "text-ink-muted hover:bg-surface-alt hover:text-ink")}
        >
          {Icone && <Icone className={cn("w-3.5 h-3.5", cor)} aria-hidden />}
          <span className="font-semibold text-ink tabular-nums">{valor.toLocaleString("pt-BR")}</span>
          {rotulo}
        </button>
      ))}
    </div>
  );
}

/**
 * A faixa de cima da lista quando ela não é a TabelaPro (cartões, celular): os contadores à esquerda e os controles
 * (troca lista/cartões) à direita, no mesmo desenho da faixa da tabela.
 */
export function BarraDaLista({ esquerda, direita, className }: { esquerda?: ReactNode; direita?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 px-3 py-1.5 border-b border-surface-border", className)} data-barra-lista>
      <div className="min-w-0 text-xs text-ink-muted">{esquerda}</div>
      {direita && <div className="flex items-center gap-2 shrink-0">{direita}</div>}
    </div>
  );
}
