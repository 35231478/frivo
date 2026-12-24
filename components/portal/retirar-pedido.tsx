"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

/** O cliente retira o pedido de compra ainda em conferência; os serviços voltam para a lista de "aguardando pedido" */
export function RetirarPedido({ id, numero }: { id: string; numero: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function retirar() {
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/portal/pedidos-compra/${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível retirar. Tente de novo."); return; }
      setAberto(false);
      router.refresh();
    } catch {
      setErro("Sem conexão: o pedido não foi retirado. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => { setErro(null); setAberto(true); }} className="inline-flex items-center text-xs font-medium text-acento hover:underline min-h-[44px]" data-retirar-pedido>Retirar pedido</button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={`Retirar o pedido nº ${numero}`} tamanho="sm">
        <div className="space-y-3" data-form-retirar-pedido>
          <p className="text-sm text-ink-muted">Os serviços voltam a aguardar o pedido de compra e a empresa será avisada.</p>
          {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-retirar>{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Voltar</Button>
            <Button type="button" variant="danger" onClick={retirar} loading={enviando} data-confirmar-retirar>Retirar pedido</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
