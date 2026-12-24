"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { cn } from "@/lib/utils";
import { chaveDiaBR } from "@/lib/fuso";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { progressoDaVigencia } from "@/lib/contratos/termino";
import { resumoDoCumprimento, ROTULO_VISITA, type SituacaoVisita } from "@/lib/pmoc-cumprimento";
import { VisitasSemFazer } from "@/components/pmoc/pmoc-mes";
import type { AcompanhamentoPmoc } from "@/lib/pmoc-acompanhamento";
import type { FiltroSituacao } from "@/lib/pmoc-ocorrencias";

/** Para onde um número leva: a aba com a lista já filtrada */
export type DestinoNumero = { aba: "cronograma"; filtro: "" | SituacaoVisita } | { aba: "ocorrencias"; filtro: FiltroSituacao };

const CARTAO = "rounded-xl border border-surface-border bg-white";

/** O meio círculo do progresso, como no Field (o número é o texto do meio; o desenho é só apoio) */
function MeioCirculo({ pct }: { pct: number }) {
  const R = 80, volta = Math.PI * R;
  return (
    <div className="relative w-full max-w-[15rem] mx-auto">
      <svg viewBox="0 0 200 110" className="block w-full" aria-hidden>
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" strokeWidth="18" strokeLinecap="round" className="stroke-surface-linha" />
        {pct > 0 && <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" strokeWidth="18" strokeLinecap="round" strokeDasharray={`${(volta * pct) / 100} ${volta}`} className="stroke-acento" />}
      </svg>
      <p className="absolute inset-x-0 bottom-0 text-center text-3xl font-bold text-ink tabular-nums leading-none" data-progresso={pct}>{pct}%</p>
    </div>
  );
}

function Quadro({ titulo, dica, children, ...marcas }: { titulo: string; dica?: string; children: ReactNode; [k: `data-${string}`]: string | boolean }) {
  return (
    <section className={cn(CARTAO, "overflow-hidden")} {...marcas}>
      <h2 className="px-4 py-3 border-b border-surface-border font-semibold text-ink flex items-center gap-1.5">{titulo}{dica && <Dica texto={dica} rotulo={titulo} lado="direita" />}</h2>
      <ul className="divide-y divide-surface-linha">{children}</ul>
    </section>
  );
}

/** Uma linha com o número; com algo na conta, abre a lista (zero: não há o que abrir) */
function Numero({ rotulo, n, cor = "text-ink", onAbrir, chave }: { rotulo: string; n: number; cor?: string; onAbrir: () => void; chave: string }) {
  return (
    <li>
      <button type="button" onClick={onAbrir} disabled={n === 0} data-numero={chave} aria-label={`${rotulo}: ${n}${n ? ". Ver a lista" : ""}`}
        className="w-full min-h-[48px] px-4 py-2.5 flex items-center gap-3 text-left enabled:hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acento/60">
        <span className="flex-1 min-w-0 text-sm text-ink">{rotulo}</span>
        <span className={cn("text-lg font-semibold tabular-nums", n ? cor : "text-ink-subtle")}>{n}</span>
        <ExternalLink className={cn("w-4 h-4 shrink-0 text-ink-muted", n === 0 && "invisible")} aria-hidden />
      </button>
    </li>
  );
}

const COR_PRAZO: Record<"POR_VIR" | "EM_ANDAMENTO" | "ATRASADA", string> = { POR_VIR: "text-acento", EM_ANDAMENTO: "text-atencao-texto", ATRASADA: "text-atrasado-texto" };

/**
 * Aba "Acompanhamento" do PMOC, no padrão do Field: o progresso do plano, as atividades e os prazos. Cada número abre a
 * aba que tem a lista, já filtrada. Os números vêm de lib/pmoc-acompanhamento.
 */
export function PmocAcompanhamento({ pmocId, dataInicio, dataExpiracao, onAbrir }: {
  pmocId: string; dataInicio: string; dataExpiracao: string; onAbrir: (d: DestinoNumero) => void;
}) {
  const [dados, setDados] = useState<AcompanhamentoPmoc | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const res = await fetch(`/api/pmocs/${pmocId}/acompanhamento`, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d?.visitas) { setErro(d?.erro ?? "Não foi possível carregar o acompanhamento. Tente de novo."); return; }
      setDados(d);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [pmocId]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) return <ErroAoCarregar oque="o acompanhamento" motivo={erro} onTentar={() => void carregar()} data-erro-acompanhamento />;
  if (!dados) return <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-10"><Loader2 className="w-4 h-4 animate-spin" /> Carregando o acompanhamento…</p>;

  const { visitas: v, ocorrencias: o, cumprimento: c } = dados;
  const hoje = hojeISO();
  const vigencia = progressoDaVigencia(dataInicio, dataExpiracao, hoje);
  const visitas = (rotulo: string, filtro: "" | Exclude<SituacaoVisita, "CANCELADA">, cor?: string) =>
    <Numero rotulo={rotulo} n={filtro ? v[filtro] : v.total} cor={cor} chave={filtro || "VISITAS"} onAbrir={() => onAbrir({ aba: "cronograma", filtro })} />;
  return (
    <div className="space-y-4">
    <div className="grid gap-4 lg:grid-cols-3 items-start" data-acompanhamento>
      <section className={cn(CARTAO, "p-4 space-y-4")} data-progresso-geral>
        <h2 className="font-semibold text-ink text-center">Progresso geral do plano</h2>
        {v.total ? (
          <>
            <MeioCirculo pct={Math.floor((v.CONCLUIDA * 100) / v.total)} />
            <p className="text-sm text-ink-muted text-center">{v.CONCLUIDA} de {v.total} {v.total === 1 ? "visita concluída" : "visitas concluídas"}</p>
          </>
        ) : <p className="text-sm text-ink-muted text-center py-6" data-sem-visitas>O cronograma ainda não gerou visitas.</p>}
        {vigencia && (
          <div className="space-y-1.5" data-vigencia={vigencia.pct}>
            <p className="flex justify-between gap-2 text-sm text-ink"><span>Vigência</span><span className="text-ink-muted">dia {vigencia.decorridos} de {vigencia.total}</span></p>
            <span className="block h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-valuenow={vigencia.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Vigência">
              <span className="block h-full rounded-full bg-ink-muted" style={{ width: `${vigencia.pct}%` }} />
            </span>
          </div>
        )}
        <p className="text-xs text-ink-muted border-t border-surface-linha pt-3" data-cumprido>{resumoDoCumprimento(c, dataBR(chaveDiaBR(new Date())))}</p>
      </section>

      <Quadro titulo="Atividades" dica="Visita é a OS gerada pelo cronograma, sem as canceladas. Ocorrência é o que foi registrado na aba Ocorrências." data-quadro-atividades>
        {visitas("Total de visitas", "", "text-acento")}
        {visitas("Visitas concluídas", "CONCLUIDA", "text-ok-texto")}
        <Numero rotulo="Total de ocorrências" n={o.total} chave="OCORRENCIAS" onAbrir={() => onAbrir({ aba: "ocorrencias", filtro: "" })} />
        <Numero rotulo="Ocorrências resolvidas" n={o.resolvidas} cor="text-ok-texto" chave="RESOLVIDAS" onAbrir={() => onAbrir({ aba: "ocorrencias", filtro: "RESOLVIDA" })} />
      </Quadro>

      <Quadro titulo="Prazos" dica="As visitas que faltam concluir. Atrasada é a que passou do dia agendado sem começar." data-quadro-prazos>
        {(["POR_VIR", "EM_ANDAMENTO", "ATRASADA"] as const).map((s) => <Numero key={s} rotulo={ROTULO_VISITA[s]} n={v[s]} cor={COR_PRAZO[s]} chave={s} onAbrir={() => onAbrir({ aba: "cronograma", filtro: s })} />)}
      </Quadro>
    </div>
      <VisitasSemFazer pmocId={pmocId} onMudou={() => void carregar()} />
    </div>
  );
}
