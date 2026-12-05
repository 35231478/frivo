"use client";

/**
 * EXIBIÇÃO das fotos do atendimento de um equipamento (antes, depois e de item), num lugar só.
 *
 * Isolado de propósito: a leva FOTOS DOS EQUIPAMENTOS troca o leitor de foto — a troca acontece aqui (endereço da
 * imagem e miniatura), sem mexer nas etapas, no checklist nem na câmera. A captura continua em captura.tsx e
 * camera-sequencia.tsx.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Miniatura } from "@/components/tecnico/captura";
import { LEGENDA_MAX } from "@/lib/os/galeria";
import type { FotoTela } from "@/lib/tecnico/offline/tipos";
import { podeMexerNaTela } from "@/lib/tecnico/autoria";

/** O endereço da foto: a guardada no aparelho (ainda não enviada) ou a do servidor */
export const srcFoto = (f: { id: string | null; local?: string }) => f.local ?? `/api/fotos-atendimento/${f.id}`;

/** Uma miniatura de foto do atendimento (com o X para excluir, quando pode — N8: só quem tirou apaga) */
export function MiniaturaFotoEquip({ f, i, onRemover }: { f: FotoTela; i: number; onRemover?: () => void }) {
  return <Miniatura src={srcFoto(f)} alt={`foto ${i + 1}`} pendente={f.pendente} onRemover={podeMexerNaTela(f) ? onRemover : undefined} />;
}

/** As fotos de uma parte do equipamento; com `onLegenda`, a legenda opcional (fotos antes/depois — D4) */
export function FotosDoEquipamento({ fotos, onRemover, onLegenda }: { fotos: FotoTela[]; onRemover?: (f: FotoTela) => void;
  /** D4: legenda opcional (fotos antes/depois); ausente = sem legenda (fotos de item) */
  onLegenda?: (f: FotoTela, legenda: string) => void }) {
  const [editando, setEditando] = useState<FotoTela | null>(null);
  const [texto, setTexto] = useState("");
  if (!fotos.length) return null;
  return (
    <div className="flex flex-wrap gap-3 py-1">
      {fotos.map((f, i) => (
        <div key={f.clientId ?? f.id ?? i} className="w-20 space-y-1" data-foto-equip>
          <MiniaturaFotoEquip f={f} i={i} onRemover={onRemover ? () => onRemover(f) : undefined} />
          {onLegenda && (
            <button type="button" onClick={() => { setTexto(f.legenda ?? ""); setEditando(f); }} data-legenda-foto-equip
              className={cn("w-full min-h-[44px] text-left text-xs leading-tight line-clamp-3 break-words", f.legenda ? "text-ink" : "text-primary-700 font-semibold")}>
              {f.legenda || "+ Legenda"}
            </button>
          )}
        </div>
      ))}
      {editando && onLegenda && (
        <Modal aberto titulo="Legenda da foto" onFechar={() => setEditando(null)}>
          <div className="space-y-3" data-modal-legenda-foto>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={LEGENDA_MAX} aria-label="Legenda da foto" autoFocus data-legenda-foto-input
              placeholder="Ex.: serpentina antes da limpeza" className="w-full rounded-lg border border-surface-border px-3 py-3 text-base" />
            <p className="text-xs text-ink-muted">Opcional. Vazia, vale a do sistema (“Antes do serviço” / “Depois do serviço”).</p>
            <div className="flex gap-2">
              <button type="button" className="btn-primary flex-1 touch-target" data-legenda-foto-salvar
                onClick={() => { const f = editando; setEditando(null); if ((texto.trim() || null) !== (f.legenda ?? null)) onLegenda(f, texto.trim()); }}>Salvar</button>
              <button type="button" className="btn-secondary flex-1 touch-target" onClick={() => setEditando(null)}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
