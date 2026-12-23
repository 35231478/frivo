"use client";

import { useCallback, useState } from "react";
import { MenuNovoLancamento } from "@/components/financeiro/menu-novo-lancamento";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { toast } from "@/components/ui/avisos";

/** O Nova ▾ do Histórico, o mesmo do extrato; as contas da transferência só são buscadas quando alguém a abre */
export function NovaNoHistorico({ podeReceber, hoje }: { podeReceber: boolean; hoje: string }) {
  const [contas, setContas] = useState<ContaTransferencia[] | null>(null);
  const abrirTransferencia = useCallback(() => {
    void (async () => {
      const r = await fetch("/api/financeiro/transferencias", { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (r?.ok && Array.isArray(d?.contas)) setContas(d.contas); else toast(d?.erro ?? "Não foi possível abrir a transferência. Tente de novo.", "erro");
    })();
  }, []);
  return (
    <>
      <MenuNovoLancamento podeReceber={podeReceber} onTransferencia={abrirTransferencia} />
      <TransferenciaGaveta aberto={!!contas} onFechar={() => setContas(null)} editarId={null} contas={contas ?? []} hoje={hoje} />
    </>
  );
}
