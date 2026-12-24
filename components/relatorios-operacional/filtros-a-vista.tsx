"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";

export interface OpcaoFiltro { value: string; label: string }
export interface FiltroAVista {
  id: string;
  label: string;
  vazio: string;
  opcoes: OpcaoFiltro[];
  /** Aceita mais de uma escolha ("qualquer uma delas"); sem isto, o seletor de escolha única */
  varias?: boolean;
}

/** "Marta Fictícia" · "2 selecionados" · null sem nenhuma escolha */
export function textoDasEscolhas(opcoes: readonly OpcaoFiltro[], valor: string): string | null {
  const ids = valor.split(",").filter(Boolean);
  if (!ids.length) return null;
  return ids.length === 1 ? opcoes.find((o) => o.value === ids[0])?.label ?? "1 selecionado" : `${ids.length} selecionados`;
}

/**
 * As escolhas valem na hora do clique: a tela só recebe o endereço novo depois que o relatório carrega, e sem isto a
 * segunda marca, feita antes, tiraria a primeira. Terminada a carga, vale o endereço.
 */
export function useEscolhas(naUrl: (id: string) => string, navegar: (m: Record<string, string | null>) => void, pendente: boolean) {
  const [pedidas, setPedidas] = useState<Record<string, string | null>>({});
  useEffect(() => { if (!pendente) setPedidas({}); }, [pendente]);
  return {
    valor: (id: string) => (id in pedidas ? pedidas[id] ?? "" : naUrl(id)),
    escolher: (m: Record<string, string | null>) => { const todas = { ...pedidas, ...m }; setPedidas(todas); navegar(todas); },
  };
}

/** O botão do filtro de várias escolhas: abre a busca com uma caixa por opção, sem sair da tela */
export function BotaoEscolhas({ filtro, valor, onChange }: { filtro: FiltroAVista; valor: string; onChange: (v: string | null) => void }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);
  const texto = textoDasEscolhas(filtro.opcoes, valor);
  return (
    <div ref={ref} className="relative" data-botao-escolhas={filtro.id}>
      <div className={cn("flex items-center h-9 max-lg:h-11 w-full rounded-lg border text-sm bg-white", texto ? "border-primary-200" : "border-surface-border")}>
        <button ref={botao} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="dialog" aria-expanded={aberto} aria-label={`${filtro.label}: ${texto ?? filtro.vazio}`}
          className="flex-1 min-w-0 h-full pl-3 pr-2 flex items-center gap-2 text-left">
          <span className="flex-1 truncate text-ink">{texto ?? filtro.vazio}</span>
          {!texto && <ChevronDown className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden />}
        </button>
        {texto && (
          <button type="button" onClick={() => { onChange(null); setAberto(false); }} aria-label={`Tirar o filtro ${filtro.label}`} title="Tirar este filtro" className="h-full px-2 max-lg:px-3.5 text-ink-muted hover:text-ink">
            <X className="w-4 h-4" aria-hidden />
          </button>
        )}
      </div>
      {aberto && (
        <div role="dialog" aria-label={filtro.label} className="absolute z-40 left-0 mt-1 w-72 rounded-lg border border-surface-border bg-white p-3 shadow-elevated" data-escolhas-abertas>
          <FiltroEscolhas opcoes={filtro.opcoes} valor={valor} onChange={onChange} rotulo={filtro.label} />
        </div>
      )}
    </div>
  );
}
