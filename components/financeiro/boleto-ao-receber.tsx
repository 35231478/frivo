"use client";

import { Barcode } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { MSG_BOLETO_AO_RECEBER as MSG } from "@/lib/financeiro/boleto-ao-receber";

/** O aviso do boleto que ainda vale no banco, com a caixinha de cancelar antes de lançar o recebimento */
export function BoletoAoReceber({ quantos, cancelar, onCancelar, lote = false, desabilitado }: {
  quantos: number; cancelar: boolean; onCancelar: (v: boolean) => void; lote?: boolean; desabilitado?: boolean;
}) {
  return (
    <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2.5 space-y-1.5" role="status" data-boleto-ao-receber={quantos}>
      <p className="flex items-start gap-1.5 text-sm text-atencao-texto">
        <Barcode className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
        <span><strong className="font-semibold">{lote ? MSG.avisoLote(quantos) : MSG.avisoUma}</strong> {MSG.porque}</span>
      </p>
      <div className="flex items-center gap-1.5">
        <label className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <input type="checkbox" checked={cancelar} onChange={(e) => onCancelar(e.target.checked)} disabled={desabilitado} className="accent-acento w-4 h-4 shrink-0" data-cancelar-boleto-antes />
          {lote ? MSG.caixaLote : MSG.caixaUma}
        </label>
        <Dica rotulo="Cancelar o boleto antes de lançar" texto={MSG.dica} />
      </div>
    </div>
  );
}
