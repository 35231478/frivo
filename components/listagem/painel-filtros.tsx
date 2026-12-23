"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FiltroDef } from "@/components/listagem/barra-filtros";

type Mudancas = Record<string, string | null>;
type Navegar = (m: Mudancas) => void;

/**
 * De onde um filtro lê e para onde grava. Na tela é o endereço (vale na hora); dentro do painel "Mais filtros" é o
 * RASCUNHO: a escolha só vai ao endereço no "Aplicar filtros".
 */
export interface LeituraFiltros {
  get: (param: string) => string;
  navegar: Navegar;
  /** O parâmetro foi mexido no rascunho (ainda não aplicado) */
  mexido?: (param: string) => boolean;
}
/** Os filtros de uma lista, montados com a leitura da vez (a do endereço ou a do rascunho) */
export type MontarFiltros = (leitura: LeituraFiltros) => FiltroDef[];

const RascunhoCtx = createContext<LeituraFiltros | null>(null);
/** O rascunho do painel aberto, para os campos que leem o endereço sozinhos (FiltroSelectUrl, FiltroTextoUrl…) */
export const useRascunhoFiltros = () => useContext(RascunhoCtx);

/** `get` do endereço (nunca nulo), para montar os filtros fora do painel */
export function useLeituraUrl(navegar: Navegar): LeituraFiltros {
  const sp = useSearchParams();
  return { get: (k) => sp.get(k) ?? "", navegar };
}

/**
 * Os filtros da tela como objeto (`f.cargo`): o que a pessoa mexeu no painel vem do rascunho; o resto, como o servidor
 * leu do endereço (padrões e endereços antigos já resolvidos). Listas ("a,b") saem separadas.
 */
export function valoresDe<T extends object>(atuais: T, { get, mexido }: LeituraFiltros): T {
  return new Proxy(atuais, {
    get(alvo, k) {
      const v = Reflect.get(alvo, k);
      if (typeof k !== "string" || !mexido?.(k)) return v;
      return Array.isArray(v) ? get(k).split(",").filter(Boolean) : get(k);
    },
  });
}

const montados = (f: FiltroDef[] | MontarFiltros, l: LeituraFiltros) => (typeof f === "function" ? f(l) : f);

/** O botão "Mais filtros": o nome do Conta Azul, o número de filtros ligados e a seta que diz se o painel está aberto */
export function BotaoMaisFiltros({ aberto, ativos, onClick, controla }: { aberto: boolean; ativos: number; onClick: () => void; controla?: string }) {
  return (
    <button
      type="button" onClick={onClick} aria-expanded={aberto} aria-controls={aberto ? controla : undefined} data-mais-filtros data-abrir-filtros
      className={cn("shrink-0 inline-flex items-center gap-2 h-9 px-3 sm:px-4 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap",
        aberto || ativos ? "bg-primary-50 border-primary-200 text-primary-700" : "bg-white border-surface-border text-primary-700 hover:bg-primary-50")}
    >
      Mais filtros
      {ativos > 0 && <span className="text-[10px] font-bold bg-primary-500 text-white rounded-full min-w-4 h-4 px-1 flex items-center justify-center" data-filtros-ativos>{ativos}</span>}
      <ChevronDown className={cn("w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
    </button>
  );
}

/** Limpar e Aplicar filtros, no fim do painel, à direita */
function AcoesDoPainel({ algum, onLimpar, onAplicar }: { algum: boolean; onLimpar: () => void; onAplicar: () => void }) {
  return (
    <div className="mt-4 flex items-center justify-end gap-2" data-acoes-filtros>
      <button type="button" onClick={onLimpar} disabled={!algum} title={algum ? undefined : "Nenhum filtro aplicado"} className="btn-secondary" data-limpar-painel>Limpar</button>
      <button type="button" onClick={onAplicar} className="btn-primary" data-aplicar-filtros>Aplicar filtros</button>
    </div>
  );
}

/**
 * O mesmo painel nas telas que guardam o filtro nelas mesmas, sem endereço (Mapa, Linha do tempo, Agenda): `children`
 * desenha os campos com o rascunho; só o "Aplicar filtros" muda a tela.
 */
export function PainelFiltrosLocal<T extends object>({ id, valores, vazio, onAplicar, onFechar, className, children }: {
  id?: string; valores: T; vazio: T; onAplicar: (v: T) => void; onFechar: () => void; className?: string;
  children: (rascunho: T, mudar: (m: Partial<T>) => void) => ReactNode;
}) {
  const [rascunho, setRascunho] = useState(valores);
  const algum = [rascunho, valores].some((v) => JSON.stringify(v) !== JSON.stringify(vazio));
  return (
    <div id={id} role="region" aria-label="Mais filtros" className={cn("p-3", className)} data-painel-filtros
      onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); onFechar(); } }}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {children(rascunho, (m) => setRascunho((r) => ({ ...r, ...m })))}
      </div>
      <AcoesDoPainel algum={algum} onLimpar={() => { setRascunho(vazio); onAplicar(vazio); }} onAplicar={() => { onAplicar(rascunho); onFechar(); }} />
    </div>
  );
}

/**
 * O PAINEL "Mais filtros", um só para todas as listas: abre embaixo da linha da busca, com os campos em linha, e no fim,
 * à direita, Limpar e Aplicar filtros. O que se escolhe fica no rascunho; Aplicar manda tudo ao endereço de uma vez e
 * fecha; Limpar tira todos na hora; Esc ou o botão fecham sem aplicar.
 */
export function PainelFiltros({ id, filtros, navegar, paramsExtras = [], onFechar, aviso, className }: {
  id?: string;
  filtros: FiltroDef[] | MontarFiltros;
  navegar: Navegar;
  /** Outros parâmetros que "Limpar" também tira (os filtros rápidos, por exemplo) */
  paramsExtras?: string[];
  onFechar: () => void;
  /** O que a lista mostra por padrão, quando os campos sozinhos não dizem */
  aviso?: ReactNode;
  className?: string;
}) {
  const sp = useSearchParams();
  const [rascunho, setRascunho] = useState<Mudancas>({});
  const caixa = useRef<HTMLDivElement>(null);
  const leitura = useMemo<LeituraFiltros>(() => ({
    get: (k) => (k in rascunho ? rascunho[k] : sp.get(k)) ?? "",
    navegar: (m) => setRascunho((r) => ({ ...r, ...m })),
    mexido: (k) => k in rascunho,
  }), [rascunho, sp]);
  const lista = montados(filtros, leitura);
  const params = [...new Set([...lista.flatMap((f) => f.params), ...paramsExtras])];
  const algum = params.some((k) => leitura.get(k) !== "" || (sp.get(k) ?? "") !== "");

  // Abrir leva o foco ao 1º campo: quem usa o teclado já escolhe
  useEffect(() => { caixa.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,button")?.focus({ preventScroll: true }); }, []);

  function aplicar() {
    const mudou = Object.fromEntries(Object.entries(rascunho).filter(([k, v]) => (v ?? "") !== (sp.get(k) ?? "")));
    if (Object.keys(mudou).length) navegar(mudou);
    onFechar();
  }
  function limpar() {
    setRascunho({});
    navegar(Object.fromEntries(params.map((k) => [k, null])));
  }
  function tecla(e: KeyboardEvent) {
    // A lista suspensa ou o calendário aberto dentro do painel trata a própria tecla
    if (e.defaultPrevented) return;
    if (e.key === "Escape") { e.stopPropagation(); onFechar(); }
    if (e.key === "Enter" && e.target instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(e.target.type)) { e.preventDefault(); aplicar(); }
  }

  return (
    <RascunhoCtx.Provider value={leitura}>
      <div id={id} ref={caixa} role="region" aria-label="Mais filtros" onKeyDown={tecla} data-painel-filtros
        className={cn("w-full card p-3 sm:p-4", className)}>
        {aviso && <p className="mb-3 text-xs text-ink-muted" data-aviso-filtros>{aviso}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-3">
          {lista.map((f) => {
            const ligado = f.params.some((k) => leitura.get(k) !== "");
            return (
              <div key={f.id} role="group" aria-label={f.label} className={cn("flex flex-col gap-1 min-w-0", f.largo && "sm:col-span-2 lg:col-span-4")}
                data-filtro-caixa={f.id} data-cartao-filtro={f.id} data-ligado={ligado || undefined}>
                <span className="text-xs font-medium text-ink-muted">{f.label}</span>
                {f.render()}
              </div>
            );
          })}
        </div>
        <AcoesDoPainel algum={algum} onLimpar={limpar} onAplicar={aplicar} />
      </div>
    </RascunhoCtx.Provider>
  );
}

/** Quantos filtros estão ligados no endereço */
export function filtrosLigados(filtros: FiltroDef[], sp: { get: (k: string) => string | null }) {
  return filtros.filter((f) => f.params.some((k) => (sp.get(k) ?? "") !== "")).length;
}

/** O filtro único da tela: fica à vista, com o nome, e vale na hora (sem botão nem painel) */
export function FiltroUnico({ filtro, comRotulo, className }: { filtro: FiltroDef; comRotulo?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={filtro.label} className={cn("flex flex-col gap-1 min-w-0", className)} data-filtro-unico={filtro.id}>
      {comRotulo && <span className="text-xs font-medium text-ink-muted">{filtro.label}</span>}
      {filtro.render()}
    </div>
  );
}

/** Abre e fecha o painel, com o id que liga o botão a ele */
export function usePainelFiltros() {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return { aberto, id, alternar: () => setAberto((v) => !v), fechar: () => setAberto(false) };
}
