"use client";

import { useEffect, useState } from "react";
import type { QuemPode } from "@/lib/despacho/quem-pode";

const PASSO_MS = 15 * 60_000;

/** NOVA OS e ACEITE: quem está livre e perto na hora escolhida, um toque para escolher. Some depois de escolhido; falhar não atrapalha a abertura */
export function QuemEstaLivre({ quando, tipoOsId, unidadeId, duracaoMin, escolhido, urgente, onAgora, onEscolher }: {
  quando: string; tipoOsId: string; unidadeId: string; duracaoMin: string; escolhido: boolean; urgente: boolean;
  /** Prioridade urgente: põe a visita no próximo quarto de hora */
  onAgora: (iso: string) => void;
  onEscolher: (tecnicoId: string) => void;
}) {
  const [lido, setLido] = useState<{ livres: number; opcoes: QuemPode[] } | null>(null);
  useEffect(() => {
    setLido(null);
    if (!quando || !tipoOsId || escolhido) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/despacho/livres?${new URLSearchParams({ quando, tipo: tipoOsId, unidade: unidadeId, duracao: duracaoMin })}`, { signal: c.signal })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (Array.isArray(d?.opcoes)) setLido(d); }).catch(() => {});
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [quando, tipoOsId, unidadeId, duracaoMin, escolhido]);
  const agora = () => new Date(Math.ceil(Date.now() / PASSO_MS) * PASSO_MS).toISOString();
  const jaEhAgora = !!quando && Math.abs(Date.parse(quando) - Date.now()) <= 2 * PASSO_MS;
  return (
    <>
      {urgente && !jaEhAgora && (
        <button type="button" onClick={() => onAgora(agora())} className="max-lg:min-h-11 block text-left text-xs font-medium text-acento hover:underline" data-agendar-agora>Urgente: agendar para agora</button>
      )}
      {!escolhido && lido && lido.opcoes.length > 0 && (
        <div className="space-y-1.5" data-quem-esta-livre>
          <p className="text-xs text-ink-muted">{lido.livres ? "Livres neste horário, do mais perto ao mais longe" : "Ninguém livre neste horário. Os mais perto:"}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {lido.opcoes.map((o) => (
              <button key={o.id} type="button" onClick={() => onEscolher(o.id)} data-escolher-livre={o.id}
                className="min-h-11 rounded-lg border border-surface-border bg-white px-3 py-1.5 text-left hover:border-acento/40 hover:bg-acento-claro/30">
                <span className="block truncate text-sm font-medium text-ink">{o.nome}</span>
                <span className="block truncate text-xs text-ink-muted" title={o.texto}>{o.texto}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
