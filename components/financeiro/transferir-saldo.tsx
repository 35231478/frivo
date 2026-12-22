"use client";

import { useEffect, useState } from "react";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { toast } from "@/components/ui/avisos";
import { chaveHojeBR } from "@/lib/fuso";
import { EVENTO_TRANSFERIR_SALDO, transferenciaQueZera, type PedidoTransferirSaldo } from "@/lib/financeiro/inativar-conta";

/**
 * D-15: a transferência do saldo antes de inativar a conta financeira. O Inativar (excluir-conta-financeira.ts) pede
 * pelo evento; aqui a gaveta de sempre abre já com a conta, o valor e a descrição. Montado no layout das contas
 * financeiras, para valer na lista e na página da conta.
 */
export function TransferirSaldo() {
  const [pedido, setPedido] = useState<PedidoTransferirSaldo | null>(null);
  const [contas, setContas] = useState<ContaTransferencia[] | null>(null);

  useEffect(() => {
    const ouvir = (e: Event) => {
      const p = (e as CustomEvent<PedidoTransferirSaldo>).detail;
      setContas(null); setPedido(p);
      fetch("/api/financeiro/transferencias")
        .then(async (r) => {
          const d = await r.json().catch(() => null);
          if (!r.ok || !Array.isArray(d?.contas)) throw new Error(d?.erro);
          setContas(d.contas as ContaTransferencia[]);
        })
        .catch((e: Error) => { setPedido(null); toast(e.message || "Não foi possível abrir a transferência. Tente de novo.", "erro"); });
    };
    window.addEventListener(EVENTO_TRANSFERIR_SALDO, ouvir);
    return () => window.removeEventListener(EVENTO_TRANSFERIR_SALDO, ouvir);
  }, []);

  return (
    <TransferenciaGaveta aberto={!!pedido && !!contas} onFechar={() => { setPedido(null); setContas(null); }}
      editarId={null} contas={contas ?? []} hoje={chaveHojeBR()} inicial={pedido ? transferenciaQueZera(pedido) : undefined} />
  );
}
