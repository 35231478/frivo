"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_FOTOS_POR_ENVIO, type FotoNaFila } from "@/lib/chat/lote-fotos";

/**
 * A21 — a FILA de fotos antes de enviar, acima do texto: as miniaturas na ordem em que vão, cada uma com o X. Com mais
 * de uma, tocar numa foto a escolhe para ter o equipamento só dela (de novo: volta ao lote). A marca no canto: o
 * equipamento é só desta foto, ou o QR foi lido nela.
 */
export function FilaFotosChat({ fotos, alvo, onAlvo, onTirar }: {
  fotos: readonly FotoNaFila[];
  /** A foto escolhida para o equipamento só dela (null = o lote) */
  alvo: string | null;
  onAlvo: (id: string | null) => void;
  onTirar: (id: string) => void;
}) {
  if (!fotos.length) return null;
  const varias = fotos.length > 1;
  return (
    <div className="flex items-end gap-2" data-fila-fotos>
      <ul className="flex gap-2 overflow-x-auto pt-2 pr-2 pb-0.5 min-w-0">
        {fotos.map((f, i) => {
          const escolhida = varias && alvo === f.id;
          return (
            <li key={f.id} className="relative shrink-0" data-foto-escolhida={f.id} data-alvo={escolhida || undefined}
              data-equipamento-proprio={f.escolha !== undefined || undefined} data-qr-lido={f.qr ? "" : undefined}>
              <button type="button" onClick={() => varias && onAlvo(escolhida ? null : f.id)} aria-pressed={varias ? escolhida : undefined}
                aria-label={`Foto ${i + 1}${f.escolha !== undefined ? ", equipamento só dela" : f.qr ? ", QR code lido" : ""}`} disabled={!varias} className="block rounded-lg disabled:cursor-default">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.miniatura} alt={`Foto ${i + 1}`}
                  className={cn("h-16 w-16 rounded-lg object-cover border bg-surface-alt", escolhida ? "border-primary-600 ring-2 ring-primary-600" : "border-surface-border")} />
                {f.escolha !== undefined ? (
                  <span className="absolute bottom-1 left-1 w-3 h-3 rounded-full bg-primary-600 border-2 border-white" aria-hidden />
                ) : f.qr && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white" aria-hidden>QR</span>
                )}
              </button>
              <button type="button" onClick={() => onTirar(f.id)} aria-label={`Tirar a foto ${i + 1}`} data-tirar-foto
                className="absolute -top-2 -right-2 rounded-full bg-ink text-white w-6 h-6 inline-flex items-center justify-center before:absolute before:-inset-2.5 before:content-['']">
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      {varias && <span className="shrink-0 pb-1 text-xs text-ink-muted tabular-nums" data-contador-fila>{fotos.length} de {MAX_FOTOS_POR_ENVIO}</span>}
    </div>
  );
}
