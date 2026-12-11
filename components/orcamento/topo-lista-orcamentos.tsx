"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, FileSpreadsheet, Plus, RefreshCw, Search, X } from "lucide-react";
import { useListaUrl } from "@/components/listagem/lista-url";
import { escreverLista, lerLista, type ParamChip } from "@/lib/orcamentos/filtros-chips";
import { cn } from "@/lib/utils";

export const BOTAO_TOPO = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-primary-200 text-primary-700 hover:bg-primary-50 disabled:opacity-60";

type Opcao = { value: string; label: string };

/**
 * O alto da lista de Orçamentos como no Field (op04): Exportar Excel, Colunas, Atualizar e Novo orçamento.
 * O "Colunas" é o da tabela (components/listagem/tabela-pro), que se encaixa no lugar marcado aqui.
 */
export function TopoListaOrcamentos({ podeCriar }: { podeCriar: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pendente, startTransition] = useTransition();
  const exportar = `/api/orcamentos/exportar${sp.toString() ? `?${sp.toString()}` : ""}`;
  return (
    <div className="flex items-center gap-2 flex-wrap md:justify-end" data-topo-orcamentos>
      <a href={exportar} className={BOTAO_TOPO} title="Baixar a planilha da lista, com os filtros e a ordem da tela" data-exportar-orcamentos>
        <FileSpreadsheet className="w-4 h-4" aria-hidden /> Exportar Excel
      </a>
      <span id="colunas-orcamentos" className="hidden md:inline-flex" data-slot-colunas />
      <button type="button" onClick={() => startTransition(() => router.refresh())} disabled={pendente} className={BOTAO_TOPO}
        title={pendente ? "Atualizando…" : "Carregar de novo a lista (o que a equipe mudou agora)"} data-atualizar-orcamentos>
        <RefreshCw className={cn("w-4 h-4", pendente && "animate-spin")} aria-hidden /> Atualizar
      </button>
      {podeCriar && (
        <Link href="/orcamentos/novo" data-novo-orcamento className="btn-primary shrink-0">
          <Plus className="w-4 h-4" aria-hidden /> Novo orçamento
        </Link>
      )}
    </div>
  );
}

export interface ChipDef { param: ParamChip; rotulo: string; opcoes: Opcao[]; busca?: boolean; /** O que dizer quando o chip ainda não tem opção */ vazio?: string }

/**
 * "Filtrar por:" e os chips (Field, op04). Cada chip abre a lista de opções com marcar e desmarcar; vale na hora
 * (a URL muda e o servidor devolve a lista). Ligado, o chip mostra o que está escolhido e um X que o limpa.
 */
export function ChipsFiltroOrcamentos({ chips }: { chips: ChipDef[] }) {
  const sp = useSearchParams();
  const { navegar } = useListaUrl();
  const algum = chips.some((c) => lerLista(sp.get(c.param)).length);
  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1" data-chips-orcamentos>
      <span className="text-sm text-ink-muted shrink-0">Filtrar por:</span>
      {chips.map((c) => (
        <Chip key={c.param} def={c} escolhidos={lerLista(sp.get(c.param))} aoMudar={(v) => navegar({ [c.param]: escreverLista(v) })} />
      ))}
      {algum && (
        <button type="button" className="text-sm text-primary-600 hover:underline shrink-0 px-1" data-limpar-chips
          onClick={() => navegar(Object.fromEntries(chips.map((c) => [c.param, null])))}>
          Limpar
        </button>
      )}
    </div>
  );
}

function Chip({ def, escolhidos, aoMudar }: { def: ChipDef; escolhidos: string[]; aoMudar: (v: string[]) => void }) {
  const [aberto, setAberto] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) { setFiltro(""); return; }
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // o Esc fecha só a lista do chip
      setAberto(false);
      botao.current?.focus();
    };
    const fechar = () => setAberto(false);
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("keydown", esc, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberto]);

  const abrir = () => {
    const r = botao.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 288) });
    setAberto((a) => !a);
  };
  const opcoes = useMemo(() => {
    const t = filtro.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");
    return t ? def.opcoes.filter((o) => o.label.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "").includes(t)) : def.opcoes;
  }, [def.opcoes, filtro]);
  const alternar = (v: string) => aoMudar(escolhidos.includes(v) ? escolhidos.filter((x) => x !== v) : [...escolhidos, v]);
  const nomes = escolhidos.map((v) => def.opcoes.find((o) => o.value === v)?.label ?? v);
  const resumo = nomes.length === 0 ? null : nomes.length === 1 ? nomes[0] : `${nomes.length} escolhidos`;

  return (
    <div className="shrink-0 inline-flex" data-chip={def.param}>
      <button ref={botao} type="button" onClick={abrir} aria-expanded={aberto} aria-haspopup="listbox"
        title={nomes.length ? `${def.rotulo}: ${nomes.join(", ")}` : `Filtrar por ${def.rotulo.toLowerCase()}`}
        className={cn("inline-flex items-center gap-1.5 h-8 pl-3 rounded-full border text-sm font-medium",
          resumo ? "bg-acento-claro border-acento/40 text-acento pr-8" : "bg-white border-surface-border text-ink hover:bg-surface-alt pr-2.5")}>
        <span>{def.rotulo}{resumo && ":"}</span>
        {resumo && <span className="font-semibold max-w-[10rem] truncate">{resumo}</span>}
        {!resumo && <ChevronDown className="w-4 h-4" aria-hidden />}
      </button>
      {resumo && (
        <button type="button" onClick={() => aoMudar([])} aria-label={`Limpar o filtro ${def.rotulo}`} data-limpar-chip={def.param}
          className="-ml-7 mr-2 self-center p-0.5 rounded-full text-acento hover:bg-acento/10">
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
      {aberto && pos && (
        <div ref={caixa} role="listbox" aria-multiselectable="true" aria-label={def.rotulo} data-lista-chip={def.param}
          style={{ position: "fixed", top: pos.top, left: Math.max(8, pos.left) }}
          className="z-50 w-72 max-h-80 overflow-y-auto rounded-lg border border-surface-border bg-white shadow-elevated p-1">
          {def.busca && (
            <label className="flex items-center gap-2 px-2 py-1.5 border-b border-surface-border mb-1">
              <Search className="w-4 h-4 text-ink-muted" aria-hidden />
              <input autoFocus type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Pesquisar…"
                aria-label={`Pesquisar ${def.rotulo.toLowerCase()}`} className="w-full text-sm outline-none bg-transparent" />
            </label>
          )}
          {opcoes.map((o) => {
            const marcado = escolhidos.includes(o.value);
            return (
              <button key={o.value} type="button" role="option" aria-selected={marcado} onClick={() => alternar(o.value)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left text-ink hover:bg-surface-alt" data-opcao-chip={o.value}>
                <span className={cn("w-4 h-4 rounded border flex items-center justify-center shrink-0", marcado ? "bg-primary-500 border-primary-500 text-white" : "border-surface-border")}>
                  {marcado && <Check className="w-3 h-3" aria-hidden />}
                </span>
                <span className="truncate">{o.label}</span>
              </button>
            );
          })}
          {!opcoes.length && <p className="px-2 py-2 text-sm text-ink-muted" data-chip-vazio>{filtro.trim() ? `Nada com “${filtro}”.` : def.vazio ?? "Nada para escolher."}</p>}
        </div>
      )}
    </div>
  );
}
