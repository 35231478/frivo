"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { rotuloDoFiltroOs, TOQUE_LONGO_MS, tituloDoTrecho, type TrechoDaConversa } from "@/lib/chat/regras";

/**
 * A28 — o título do trecho da conversa numa linha só ("Hoje · OS-4475 · Henrique Santillo"), preso no topo ao rolar,
 * como a data no WhatsApp: é `sticky` dentro do próprio trecho, então o título do trecho seguinte empurra o anterior.
 * Nada aqui é `fixed` (no iPhone, o fixo dentro de camada com desfoque ficava preso ao rodapé). Na conversa da pessoa:
 * o toque abre a OS; segurar (ou o botão direito do mouse) mostra só as mensagens daquela OS.
 */
export function TituloDoTrecho({ t, abrirOs, podeAbrirOs, onFiltrar, soData = false }: {
  t: Pick<TrechoDaConversa<unknown>, "dia" | "os" | "comOs">;
  abrirOs?: (osId: string) => void;
  podeAbrirOs?: (osId: string) => boolean;
  /** Toque longo: só as mensagens desta OS (null = as sem OS) */
  onFiltrar?: (osId: string | null, rotulo: string) => void;
  /** Hotfix do chat: com o filtro ligado, a OS já está na faixa de cima — o título mostra só a data (o mesmo botão) */
  soData?: boolean;
}) {
  const completo = tituloDoTrecho(t);
  const texto = soData ? t.dia : completo;
  const os = t.comOs ? t.os ?? null : undefined;
  const abre = !!os && !!abrirOs && (podeAbrirOs ? podeAbrirOs(os.id) : true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const engolirClique = useRef(false);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const soltar = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; inicio.current = null; };
  const filtrar = () => {
    if (os === undefined || !onFiltrar) return;
    engolirClique.current = true;
    onFiltrar(os?.id ?? null, rotuloDoFiltroOs(os));
  };

  const pilula = "max-w-[92%] truncate rounded-full border border-surface-border bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted shadow-sm";
  return (
    <div className="sticky top-0 z-10 flex justify-center py-1 pointer-events-none" data-titulo-trecho data-dia data-etiqueta-os={t.comOs ? t.os?.id ?? "sem-os" : undefined}>
      {os === undefined || (!abre && !onFiltrar) ? (
        <span className={pilula} title={completo}>{texto}</span>
      ) : (
        <button type="button" title={abre ? "Abrir a OS" : completo} aria-label={completo} data-abrir-os-trecho={os?.id ?? "sem-os"}
          className={cn(pilula, "pointer-events-auto select-none [-webkit-touch-callout:none] touch-target", abre && "text-primary-700")}
          onPointerDown={(e) => {
            if (!onFiltrar || e.button !== 0) return;
            engolirClique.current = false;
            inicio.current = { x: e.clientX, y: e.clientY };
            timer.current = setTimeout(() => { timer.current = null; filtrar(); }, TOQUE_LONGO_MS);
          }}
          onPointerMove={(e) => { const i = inicio.current; if (i && Math.hypot(e.clientX - i.x, e.clientY - i.y) > 10) soltar(); }}
          onPointerUp={soltar} onPointerCancel={soltar} onPointerLeave={soltar}
          onContextMenu={(e) => { if (!onFiltrar) return; e.preventDefault(); if (!engolirClique.current) filtrar(); }}
          onClick={() => {
            if (engolirClique.current) { engolirClique.current = false; return; }
            if (abre && os) abrirOs!(os.id);
          }}>
          {texto}
        </button>
      )}
    </div>
  );
}
