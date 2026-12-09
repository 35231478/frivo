"use client";

import { useState } from "react";
import { AlertTriangle, ArrowRight, Sparkles } from "lucide-react";
import { ChipEstado } from "@/components/tecnico/cartao-equipamento";
import { LIMITE_LISTA, type Pendente } from "@/lib/os/ficha/os-grande";
import type { LinhaDaVisita } from "@/lib/os/ficha/atendimento";

/**
 * FICHA DA OS, parte 6: "PRECISA DE VOCÊ", no alto do atendimento da OS grande. O equipamento em Atenção, Parado ou Não
 * atendido, e o que tem adicional a decidir, de todas as visitas que começaram: a sala, a linha curta, o estado, o que
 * está acontecendo e em qual visita. "Ver na visita" abre a visita e leva até ele, onde estão o relato, as fotos e o
 * Cobrar / Não cobrar do adicional (a decisão fica num lugar só).
 */
export function PrecisaDeVoce({ pendentes, nomeDaVisita, onVer }: {
  pendentes: Pendente<LinhaDaVisita>[];
  nomeDaVisita: (atividadeId: string) => string;
  onVer: (atividadeId: string, equipamentoId: string) => void;
}) {
  const [todos, setTodos] = useState(false);
  if (!pendentes.length) return null;
  const visiveis = todos ? pendentes : pendentes.slice(0, LIMITE_LISTA);
  const escondidos = pendentes.length - visiveis.length;
  return (
    <section className="rounded-lg border border-atencao/30 bg-atencao-claro/50 p-3 space-y-2" data-precisa-de-voce={pendentes.length} aria-labelledby="titulo-precisa-de-voce">
      <h3 id="titulo-precisa-de-voce" className="flex items-center gap-1.5 text-xs font-semibold text-atencao-texto">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden /> Precisa de você ({pendentes.length})
      </h3>
      <ul className="space-y-1.5">
        {visiveis.map((p) => (
          <li key={`${p.atividadeId}:${p.linha.vinculoId}`} className="rounded-lg bg-white border border-surface-border px-3 py-2"
            data-pendente={p.linha.equipamentoId} data-pendente-visita={p.atividadeId} data-estado={p.linha.estado}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink truncate">{p.linha.sala}</p>
                {p.linha.linha && <p className="text-xs text-ink-muted truncate">{p.linha.linha}</p>}
                <p className="text-[11px] font-medium text-ink-subtle truncate" data-pendente-nome-visita>{nomeDaVisita(p.atividadeId)}</p>
              </div>
              <ChipEstado estado={p.linha.estado} />
            </div>
            {(p.linha.necessidade || p.linha.relato) && (
              <p className="text-xs text-ink mt-1 line-clamp-2" data-pendente-texto>{p.linha.necessidade ?? `“${p.linha.relato!.texto}”`}</p>
            )}
            <div className="flex items-center justify-between gap-3 mt-1.5 flex-wrap">
              {p.aDecidir > 0 ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-acento-hover" data-pendente-adicional={p.aDecidir}>
                  <Sparkles className="w-3.5 h-3.5" aria-hidden /> {p.aDecidir === 1 ? "1 adicional a decidir" : `${p.aDecidir} adicionais a decidir`}
                </span>
              ) : <span />}
              <button type="button" onClick={() => onVer(p.atividadeId, p.linha.equipamentoId)} data-ver-na-visita
                className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover">
                Ver na visita <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {escondidos > 0 && (
        <button type="button" onClick={() => setTodos(true)} data-ver-mais-pendentes={escondidos} className="text-xs font-medium text-acento hover:text-acento-hover">
          Ver mais {escondidos}
        </button>
      )}
    </section>
  );
}
