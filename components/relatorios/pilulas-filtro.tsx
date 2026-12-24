"use client";

import { PilulaRelatorio } from "@/components/relatorios/moldura-relatorio";
import { BASES, type Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { marcadosParaUrl, PREFIXO_FILTRO, type FiltroMontado } from "@/lib/relatorios/montador";

type Navegar = (m: Record<string, string | null>) => void;

/** As pílulas do relatório: cada uma com a lista, a pesquisa e vários valores marcados */
export function PilulasFiltro({ filtros, navegar }: { filtros: readonly FiltroMontado[]; navegar: Navegar }) {
  return filtros.map((f) => (
    <PilulaRelatorio key={f.id} id={f.id} titulo={f.titulo} opcoes={f.opcoes} marcados={f.marcados} aoMudar={(v) => navegar({ [PREFIXO_FILTRO + f.id]: marcadosParaUrl(v) })} />
  ));
}
/** A faixa das pílulas nas telas sem a moldura do relatório */
export function FaixaPilulas({ filtros, navegar }: { filtros: readonly FiltroMontado[]; navegar: Navegar }) {
  if (!filtros.length) return null;
  return <div className="flex items-center gap-2 flex-wrap max-md:flex-col max-md:items-start print:hidden" data-pilulas-relatorio><PilulasFiltro filtros={filtros} navegar={navegar} /></div>;
}

/** "Filtrar período por": a data que coloca o lançamento no período */
export function FiltrarPeriodoPor({ base, padrao, navegar, opcoes = BASES }: { base: Base; padrao: Base; navegar: Navegar; opcoes?: readonly Base[] }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-ink-muted">
      Filtrar período por
      <select className="h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink w-40" value={base} data-base-periodo
        onChange={(e) => navegar({ base: e.target.value === padrao ? null : e.target.value })}>
        {opcoes.map((b) => <option key={b} value={b}>{ROTULO_BASE[b]}</option>)}
      </select>
    </label>
  );
}
