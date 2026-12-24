"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";

/** O ano com as setas (diferenças do Conta Azul, linhas 125 e 145): trocar já recarrega o relatório */
export function AnoComSetas({ ano, ir }: { ano: number; ir: (ano: number) => void }) {
  const seta = "h-9 px-2 max-lg:min-w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-primary-700 hover:bg-surface-alt disabled:opacity-40";
  return (
    <div className="text-xs text-ink-muted space-y-1" role="group" aria-label="Ano">
      <span className="block">Ano</span>
      <div className="flex w-fit items-center h-9 rounded-lg border border-surface-border bg-white overflow-hidden" data-ano-relatorio>
        <button type="button" onClick={() => ir(ano - 1)} disabled={ano <= 2000} className={seta} aria-label="Ano anterior" data-ano-anterior><ChevronLeft className="w-4 h-4" /></button>
        <span className="px-6 max-md:px-2.5 text-sm font-semibold text-ink tabular-nums border-x border-surface-border leading-9" data-ano-rotulo>{ano}</span>
        <button type="button" onClick={() => ir(ano + 1)} disabled={ano >= 2100} className={seta} aria-label="Próximo ano" data-ano-seguinte><ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

/** Busca os dados de novo, sem recarregar a página */
export function BotaoAtualizar({ atualizar, carregando }: { atualizar: () => void; carregando: boolean }) {
  return (
    <button type="button" onClick={atualizar} className="h-9 px-2 max-lg:min-w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center rounded-lg text-primary-700 hover:bg-surface-alt self-end" aria-label="Atualizar" title="Atualizar" data-atualizar-relatorio>
      <RotateCw className={cn("w-4 h-4", carregando && "animate-spin")} />
    </button>
  );
}

/** O Atualizar das telas que o servidor monta: pede a página de novo, com os mesmos filtros */
export function AtualizarRelatorio() {
  const router = useRouter();
  const [carregando, comecar] = useTransition();
  return <BotaoAtualizar carregando={carregando} atualizar={() => comecar(() => router.refresh())} />;
}

/** Uma escolha da barra do relatório, com o rótulo em cima; trocar já recarrega */
export function EscolhaRelatorio<T extends string>({ rotulo, valor, opcoes, aoEscolher, travado, dado }: {
  rotulo: string; valor: T; opcoes: readonly { valor: T; rotulo: string }[]; aoEscolher: (v: T) => void; travado?: boolean; dado: string;
}) {
  return (
    <label className="text-xs text-ink-muted space-y-1">
      <span className="block">{rotulo}</span>
      <select value={valor} disabled={travado} onChange={(e) => aoEscolher(e.target.value as T)} data-escolha={dado}
        className="block h-9 rounded-lg border border-surface-border bg-white pl-3 pr-8 text-sm text-ink disabled:bg-surface-alt disabled:text-ink-muted">
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}
