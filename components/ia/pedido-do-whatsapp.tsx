"use client";

import { useState } from "react";
import { toast } from "@/components/ui/avisos";
import { CartaoPropostaIA, type DesfechoProposta } from "@/components/ia/cartao-proposta-ia";
import type { EstadoDoCartao } from "@/lib/whatsapp/comando/link-server";

/** O mesmo cartão do chat, aberto pelo link do WhatsApp. Confirma e cancela na rota do pedido: o selo fica no servidor */
export function PedidoDoWhatsapp({ id, estado }: { id: string; estado: EstadoDoCartao }) {
  const rota = `/api/ia/pedido/${id}`;
  const [desfecho, setDesfecho] = useState<DesfechoProposta | undefined>(estado.situacao === "feito" ? { situacao: "feita", feito: estado.feito } : undefined);

  async function mudar(d: DesfechoProposta) {
    if (d.situacao !== "cancelada") { setDesfecho(d); return; }
    const r = await fetch(rota, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { setDesfecho(d); return; }
    const erro = (await r?.json().catch(() => null))?.erro ?? "Não foi possível cancelar. Tente de novo.";
    if (r?.status === 409) setDesfecho({ situacao: "encerrada", motivo: erro }); else toast(erro, "erro");
  }

  if (estado.situacao === "encerrado") {
    return (
      <div className="card max-w-2xl p-4" data-pedido-encerrado>
        <p className="font-semibold text-ink">{estado.titulo}</p>
        <p className="mt-1 text-sm text-ink-muted">{estado.motivo}</p>
      </div>
    );
  }
  return <div className="max-w-2xl [&>div]:mt-0"><CartaoPropostaIA rota={rota} proposta={{ ...estado.proposta, desfecho }} aoMudar={(d) => void mudar(d)} /></div>;
}
