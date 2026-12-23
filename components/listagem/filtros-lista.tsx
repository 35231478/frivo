"use client";

import type { ComponentType, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { useLugarDoPainel } from "@/components/listagem/cabecalho-lista";
import {
  BotaoMaisFiltros, FiltroUnico, filtrosLigados, PainelFiltros, useLeituraUrl, usePainelFiltros, type MontarFiltros,
} from "@/components/listagem/painel-filtros";

type Navegar = (m: Record<string, string | null>) => void;

/**
 * OS FILTROS DAS LISTAS DO OPERACIONAL, em duas peças que usam as mesmas definições (FiltroDef):
 * - BotaoFiltros, ao lado da busca (CabecalhoLista): "Mais filtros", com o número de ligados e a seta; abre embaixo do
 *   cabeçalho o painel único da casa (components/listagem/painel-filtros). Com um filtro só, ele fica à vista e o botão
 *   não existe;
 * - FiltrosAplicados, logo abaixo do cabeçalho: uma etiqueta por filtro aplicado, cada uma com o X que tira o filtro,
 *   e "Limpar filtros". A linha só existe quando há filtro aplicado.
 * Os filtros continuam na URL (os mesmos parâmetros de antes: links antigos e filtros lembrados valem).
 */
export function BotaoFiltros({ filtros, navegar, paramsExtras = [], aviso }: {
  /** Com a função, a escolha espera o "Aplicar filtros" (o rascunho do painel) */
  filtros: FiltroDef[] | MontarFiltros;
  navegar: Navegar;
  /** Outros parâmetros que "Limpar" do painel também tira (atalhos dos contadores, por exemplo) */
  paramsExtras?: string[];
  aviso?: ReactNode;
}) {
  const sp = useSearchParams();
  const leitura = useLeituraUrl(navegar);
  const lugar = useLugarDoPainel();
  const painel = usePainelFiltros();
  const lista = typeof filtros === "function" ? filtros(leitura) : filtros;
  if (!lista.length) return null;
  if (lista.length === 1) return <FiltroUnico filtro={lista[0]} className="w-40 sm:w-48" />;
  const aberto = painel.aberto && (
    <PainelFiltros id={painel.id} filtros={filtros} navegar={navegar} paramsExtras={paramsExtras} onFechar={painel.fechar} aviso={aviso} />
  );
  return (
    <>
      <BotaoMaisFiltros aberto={painel.aberto} ativos={filtrosLigados(lista, sp)} onClick={painel.alternar} controla={painel.id} />
      {aberto && (lugar ? createPortal(aberto, lugar) : aberto)}
    </>
  );
}

/** Uma etiqueta fora das FiltroDef (ex.: o atalho de um contador que não tem par no painel) */
export interface EtiquetaFiltro { id: string; texto: string; remover: () => void }

export function filtroLigado(f: FiltroDef, sp: URLSearchParams | { get: (k: string) => string | null }) {
  return f.params.some((k) => (sp.get(k) ?? "") !== "");
}

export function FiltrosAplicados({ filtros, navegar, extras = [], onLimpar, className }: {
  filtros: FiltroDef[];
  navegar: Navegar;
  extras?: EtiquetaFiltro[];
  /** "Limpar filtros": tira todos (padrão: os parâmetros das FiltroDef e as etiquetas extras) */
  onLimpar?: () => void;
  className?: string;
}) {
  const sp = useSearchParams();
  const etiquetas: EtiquetaFiltro[] = [
    // Com um filtro só, ele fica à vista ao lado da busca (BotaoFiltros): a etiqueta repetiria o campo
    ...(filtros.length === 1 ? [] : filtros).filter((f) => filtroLigado(f, sp)).map((f) => ({
      id: f.id,
      texto: f.etiqueta?.() ?? f.label,
      remover: () => navegar(Object.fromEntries(f.params.map((k) => [k, null]))),
    })),
    ...extras,
  ];
  if (!etiquetas.length) return null;
  const limpar = onLimpar ?? (() => {
    navegar(Object.fromEntries(filtros.flatMap((f) => f.params).map((k) => [k, null])));
    for (const e of extras) e.remover();
  });
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-filtros-aplicados>
      {etiquetas.map((e) => (
        <span key={e.id} className="inline-flex items-center gap-1 max-w-full h-7 pl-2.5 pr-1 rounded-full bg-primary-50 border border-primary-200 text-xs font-medium text-primary-700" data-etiqueta-filtro={e.id}>
          <span className="truncate">{e.texto}</span>
          <button type="button" onClick={e.remover} aria-label={`Tirar o filtro ${e.texto}`} title="Tirar este filtro" data-tirar-etiqueta={e.id}
            className="p-0.5 rounded-full hover:bg-primary-100 shrink-0">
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
          className={cn("shrink-0 inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs transition-colors whitespace-nowrap",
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
