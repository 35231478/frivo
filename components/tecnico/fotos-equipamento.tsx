"use client";

/**
 * EXIBIÇÃO das fotos do atendimento de um equipamento (antes, depois e de item), num lugar só.
 *
 * Isolado de propósito: a leva FOTOS DOS EQUIPAMENTOS troca o leitor de foto — a troca acontece aqui (endereço da
 * imagem e miniatura), sem mexer nas etapas, no checklist nem na câmera. A captura continua em captura.tsx e
 * camera-sequencia.tsx.
 */
import { useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { Miniatura } from "@/components/tecnico/captura";
import { LEGENDA_MAX } from "@/lib/os/galeria";
import type { FotoTela } from "@/lib/tecnico/offline/tipos";
import { podeMexerNaTela } from "@/lib/tecnico/autoria";

/** O endereço da foto: a guardada no aparelho (ainda não enviada) ou a do servidor */
export const srcFoto = (f: { id: string | null; local?: string }) => f.local ?? `/api/fotos-atendimento/${f.id}`;
/** g3-45: o endereço da miniatura (a rota devolve a de ~320 px): a grade não baixa a foto inteira */
export const srcMiniatura = (f: { id: string | null; local?: string }) => f.local ?? `/api/fotos-atendimento/${f.id}?tam=mini`;

/** Uma miniatura de foto do atendimento (com o X para excluir, quando pode — N8: só quem tirou apaga) */
export function MiniaturaFotoEquip({ f, i, onRemover }: { f: FotoTela; i: number; onRemover?: () => void }) {
  return <Miniatura src={srcMiniatura(f)} alt={`foto ${i + 1}`} pendente={f.pendente} onRemover={podeMexerNaTela(f) ? onRemover : undefined} />;
}

/** As fotos de uma parte do equipamento; com `onLegenda`, a legenda opcional (fotos antes/depois — D4) */
export function FotosDoEquipamento({ fotos, onRemover, onLegenda, sobreFoto }: { fotos: FotoTela[]; onRemover?: (f: FotoTela) => void;
  /** D4: legenda opcional (fotos antes/depois); ausente = sem legenda (fotos de item) */
  onLegenda?: (f: FotoTela, legenda: string) => void;
  /** A1: o toque na própria foto (menu "Mover para…" e o arrasto entre Antes e Depois), sobre a miniatura */
  sobreFoto?: (f: FotoTela, i: number) => React.ReactNode }) {
  const [editando, setEditando] = useState<FotoTela | null>(null);
  const [texto, setTexto] = useState("");
  if (!fotos.length) return null;
  return (
    <div className="flex flex-wrap gap-3 py-1">
      {fotos.map((f, i) => (
        <div key={f.clientId ?? f.id ?? i} className="relative w-20 space-y-1" data-foto-equip>
          <MiniaturaFotoEquip f={f} i={i} onRemover={onRemover ? () => onRemover(f) : undefined} />
          {sobreFoto?.(f, i)}
          {/* T1: a legenda alinhada à foto (centrada na largura dela); sem legenda, a ação discreta com o lápis (sem o "+" solto) */}
          {onLegenda && (
            <button type="button" onClick={() => { setTexto(f.legenda ?? ""); setEditando(f); }} data-legenda-foto-equip
              aria-label={f.legenda ? `Legenda: ${f.legenda}` : "Escrever legenda"}
              className={cn("w-full min-h-[44px] flex items-start justify-center gap-1 pt-0.5 text-center text-xs leading-tight break-words touch-target", f.legenda ? "text-ink" : "text-ink-muted")}>
              {f.legenda
                ? <span className="line-clamp-3">{f.legenda}</span>
                : <><Pencil className="w-3 h-3 mt-px shrink-0" aria-hidden /> Legenda</>}
            </button>
          )}
        </div>
      ))}
      {editando && onLegenda && (
        <Modal aberto titulo="Legenda da foto" onFechar={() => setEditando(null)}>
          <div className="space-y-3" data-modal-legenda-foto>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={LEGENDA_MAX} aria-label="Legenda da foto" autoFocus data-legenda-foto-input
              placeholder="Ex.: serpentina antes da limpeza" className="w-full rounded-lg border border-surface-border px-3 py-3 text-base" />
            <p className="flex justify-end -mt-1"><Dica rotulo="Legenda da foto" texto="Opcional. Vazia, vale a do sistema (“Antes do serviço” / “Depois do serviço”)." lado="esquerda" /></p>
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
