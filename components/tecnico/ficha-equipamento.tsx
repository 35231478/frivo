"use client";

import { Modal } from "@/components/ui/modal";
import { semTravessao } from "@/lib/tecnico/linha-os";
import { linhasDaFicha } from "@/lib/tecnico/ficha-equipamento";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

/**
 * T3 (7, campo 05/12): a ficha do equipamento EM LEITURA, aberta pelo nome no topo do equipamento. Mostra o que o
 * aparelho já tem (funciona sem sinal): rótulo e valor, uma linha por dado, nada editável.
 */
export function ModalFichaEquipamento({ e, qr, onFechar }: { e: EquipamentoInfo; qr?: string | null; onFechar: () => void }) {
  const linhas = linhasDaFicha(e, qr);
  return (
    <Modal aberto titulo={semTravessao(e.titulo)} onFechar={onFechar}>
      <dl className="divide-y divide-surface-border" data-ficha-leitura={e.id}>
        {linhas.map((l) => (
          <div key={l.chave} className="flex items-baseline justify-between gap-3 py-2.5" data-ficha-linha={l.chave}>
            <dt className="text-sm text-ink-muted shrink-0">{l.rotulo}</dt>
            <dd className="text-base text-ink text-right min-w-0 break-words">{l.valor}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
