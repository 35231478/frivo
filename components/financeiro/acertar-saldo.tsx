"use client";

import { useState } from "react";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { toast } from "@/components/ui/avisos";
import { saldoInicialParaAcertar } from "@/lib/financeiro/contas-financeiras";

export interface ContaDoSaldo { id: string; saldo: number; saldoInicial: number | null; saldoInicialEm: string | null }

/**
 * Editar saldo da conta (pergunta 1): o saldo de hoje no banco; o Frivo acerta o saldo inicial pela diferença e
 * mostra o saldo inicial novo antes de salvar. Nenhum lançamento é criado. Sem a data do saldo inicial, pede ele antes.
 */
export function AcertarSaldo({ aberto, conta, onFechar, onSalvo, aoInformarInicial }: {
  aberto: boolean; conta: ContaDoSaldo; onFechar: () => void; onSalvo: () => void; aoInformarInicial: () => void;
}) {
  const [saldoHoje, setSaldoHoje] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const novo = saldoHoje == null ? null : saldoInicialParaAcertar(conta, saldoHoje);
  const fechar = () => { setSaldoHoje(null); onFechar(); };

  async function salvar() {
    if (novo == null || !conta.saldoInicialEm) return;
    setSalvando(true);
    const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(conta.id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ saldoInicial: novo, saldoInicialEm: conta.saldoInicialEm.slice(0, 10) }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível acertar o saldo. Tente de novo.", "erro"); return; }
    toast("Saldo da conta acertado.");
    setSaldoHoje(null);
    onSalvo();
  }

  return (
    <Modal aberto={aberto} onFechar={fechar} titulo="Editar saldo da conta">
      {!conta.saldoInicialEm ? (
        <div className="space-y-4" data-sem-saldo-inicial>
          <p className="text-sm text-ink">Falta o saldo inicial da conta e a data dele.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={fechar}>Cancelar</Button>
            <Button onClick={aoInformarInicial}>Informar saldo inicial</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-acertar-saldo>
          <p className="text-sm text-ink-muted">
            Saldo de hoje no Frivo: <b className="text-ink tabular-nums">{formatarMoeda(conta.saldo)}</b>
          </p>
          <FormField label="Saldo de hoje no banco" required>
            <InputDinheiro comSinal valor={saldoHoje} onChange={setSaldoHoje} aria-label="Saldo de hoje no banco" data-campo="saldoHoje" />
          </FormField>
          {novo != null && (
            <p className="text-sm text-ink rounded-lg bg-surface-alt px-3 py-2" data-saldo-inicial-novo>
              O saldo inicial de {formatarData(conta.saldoInicialEm)} passa de <b className="tabular-nums">{formatarMoeda(conta.saldoInicial ?? 0)}</b> para{" "}
              <b className="tabular-nums">{formatarMoeda(novo)}</b>. Nenhum lançamento é criado.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={fechar}>Cancelar</Button>
            <Button onClick={() => void salvar()} disabled={novo == null || salvando} data-salvar-saldo>Salvar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
