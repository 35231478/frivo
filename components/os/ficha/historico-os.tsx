"use client";

/**
 * O histórico da OS (era o cartão Histórico do Resumo; desde a parte 4, a aba Histórico da gaveta "Conversa e
 * histórico"). Mesmas duas leituras (resumo e registro completo), agora com os filtros Tudo, Atendimento, Valores
 * e Sistema (a regra em lib/os/historico).
 */
import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import {
  categoriaDaLinha, categoriaDoEvento, contarPorFiltro, filtrar, FILTROS_HISTORICO, resumirHistorico,
  type EventoHistorico, type FiltroHistorico,
} from "@/lib/os/historico";
import { cn, formatarDataHora } from "@/lib/utils";


/** Quantas linhas o cartão mostra antes de "Ver todo o histórico" */
const LINHAS_HISTORICO = 8;

/**
 * O histórico em duas leituras: o RESUMO do gestor (lib/os/historico: agrupado, sem códigos, com o status
 * automático junto da causa — cada linha agrupada abre os registros dela) e o REGISTRO COMPLETO, a lista
 * de auditoria exatamente como foi gravada.
 */
export function HistoricoOs({ historico }: { historico: any[] }) {
  const [modo, setModo] = useState<"resumo" | "registro">("resumo");
  const [todo, setTodo] = useState(false);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [filtro, setFiltro] = useState<FiltroHistorico>("tudo");
  const todasLinhas = useMemo(() => resumirHistorico(historico), [historico]);
  const doEvento = (e: EventoHistorico) => categoriaDoEvento(e.acao);
  const contagem = useMemo(
    () => (modo === "resumo" ? contarPorFiltro(todasLinhas, categoriaDaLinha) : contarPorFiltro(historico, doEvento)),
    [modo, todasLinhas, historico],
  );
  if (historico.length === 0) return <p className="text-sm text-ink-muted">Nenhum registro.</p>;

  // O filtro vale nas duas leituras: no resumo pela linha, no registro completo por registro
  const linhas = filtrar(todasLinhas, filtro, categoriaDaLinha);
  const registros = filtrar(historico as EventoHistorico[], filtro, doEvento) as any[];
  const total = modo === "resumo" ? linhas.length : registros.length;
  const vazio = filtro !== "tudo" && total === 0;
  const alternar = (id: string) => setAbertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ponto = <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-surface-border ring-2 ring-white" aria-hidden="true" />;

  return (
    <div className="space-y-3" data-historico={modo}>
      <div className="flex items-center gap-1 text-xs" role="group" aria-label="Como ver o histórico">
        {(["resumo", "registro"] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setModo(m); setTodo(false); }} aria-pressed={modo === m} data-modo-historico={m}
            className={cn("px-2.5 py-1 rounded-md font-medium transition-colors", modo === m ? "bg-surface-alt text-ink" : "text-ink-muted hover:text-ink")}>
            {m === "resumo" ? "Resumo" : "Registro completo"}
          </button>
        ))}
        <Dica rotulo="Histórico" texto="O resumo junta o que se repete (fotos, itens executados, edições seguidas) e mostra o status da OS junto do que o causou. O registro completo é a auditoria: cada evento como foi gravado, com data, hora e quem fez." />
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar o histórico" data-historico-filtros>
        {FILTROS_HISTORICO.map((f) => (
          <button key={f.id} type="button" onClick={() => { setFiltro(f.id); setTodo(false); }} aria-pressed={filtro === f.id}
            data-historico-filtro={f.id}
            className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
              filtro === f.id ? "border-acento bg-acento-claro text-acento" : "border-surface-border text-ink-muted hover:text-ink")}>
            {f.rotulo}<span className="tabular-nums opacity-80">{contagem[f.id]}</span>
          </button>
        ))}
      </div>
      {vazio && <p className="text-sm text-ink-muted" data-historico-vazio>Nada neste filtro.</p>}
      <ol className="relative ml-1 border-l border-surface-border">
        {modo === "resumo"
          ? (todo ? linhas : linhas.slice(0, LINHAS_HISTORICO)).map((l) => (
            <li key={l.id} className="relative pl-4 pb-4" data-historico-item data-historico-qtd={l.quantidade}>
              {ponto}
              <p className="text-[11px] text-ink-muted tabular-nums">{formatarDataHora(l.quando)}{l.quem ? ` — ${l.quem}` : ""}</p>
              <p className="text-sm text-ink font-medium leading-snug">
                {l.titulo}
                {l.consequencia && <span className="ml-1.5 text-xs font-medium text-ink-muted" data-historico-consequencia>· {l.consequencia}</span>}
              </p>
              {l.detalhe && <p className="text-xs text-ink-muted break-words">{l.detalhe}</p>}
              {l.itens.length > 1 && (
                <>
                  <button type="button" onClick={() => alternar(l.id)} aria-expanded={abertas.has(l.id)} data-historico-abrir={l.id}
                    className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-acento hover:underline">
                    <ChevronRight className={cn("w-3 h-3 transition-transform", abertas.has(l.id) && "rotate-90")} aria-hidden="true" />
                    {abertas.has(l.id) ? "Ocultar os registros" : `Ver os ${l.itens.length} registros`}
                  </button>
                  {abertas.has(l.id) && (
                    <ul className="mt-1 space-y-1 border-l border-surface-linha pl-3" data-historico-registros={l.id}>
                      {l.itens.map((r: any) => (
                        <li key={r.id} className="text-xs text-ink-muted">
                          <span className="tabular-nums">{formatarDataHora(r.criadoEm)}</span> — <span className="text-ink">{r.acao}</span>{r.detalhes ? `: ${r.detalhes}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          ))
          : (todo ? registros : registros.slice(0, LINHAS_HISTORICO)).map((h: any) => (
            <li key={h.id} className="relative pl-4 pb-4" data-historico-item data-historico-registro>
              {ponto}
              <p className="text-[11px] text-ink-muted tabular-nums">{formatarDataHora(h.criadoEm)} — {h.usuario?.nome}</p>
              <p className="text-sm text-ink font-medium leading-snug">{h.acao}</p>
              {h.detalhes && <p className="text-xs text-ink-muted break-words">{h.detalhes}</p>}
            </li>
          ))}
      </ol>
      {total > LINHAS_HISTORICO && (
        <button type="button" onClick={() => setTodo((v) => !v)} data-historico-todo className="text-xs font-semibold text-acento hover:underline">
          {todo ? "Mostrar menos" : modo === "resumo" ? `Ver todo o histórico (${linhas.length})` : `Ver todos os registros (${registros.length})`}
        </button>
      )}
    </div>
  );
}
