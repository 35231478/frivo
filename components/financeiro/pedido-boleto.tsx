"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { TEXTO_PEDIDO, type PedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { cn } from "@/lib/utils";

/**
 * O pedido de boleto que o banco ainda não resolveu (lib/financeiro/boleto-pedido): o selo da linha e a situação no
 * detalhe e na janela. Sem a chave da empresa ligada, nenhuma conta tem pedido e nada disto aparece.
 */
export function SeloPedido({ pedido }: { pedido?: PedidoNaTela | null }) {
  if (!pedido) return null;
  return (
    <span className={cn("inline-block max-w-full whitespace-normal leading-tight text-[10px] font-semibold px-1 py-0.5 rounded-lg", pedido.atencao ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")}
      title={`${pedido.rotulo}. ${pedido.texto}`} data-pedido-boleto={pedido.situacao}>{pedido.rotulo}</span>
  );
}

/** "Procurar no banco": só procura, nunca emite. Devolve se a conta mudou (o boleto apareceu ou o texto é outro) */
export function ProcurarBoleto({ contaId, onFim }: { contaId: string; onFim: (achou: boolean) => void }) {
  const [procurando, setProcurando] = useState(false);
  async function procurar() {
    setProcurando(true);
    try {
      const res = await fetch(`/api/contas-receber/${contaId}/boleto`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ soProcurar: true }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.erro ?? "Não foi possível procurar no banco. Tente de novo.", "erro"); return; }
      toast(d.emEspera ? d.texto : TEXTO_PEDIDO.adotado, d.emEspera ? "info" : "sucesso");
      onFim(!d.emEspera);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setProcurando(false); }
  }
  return <Button variant="secondary" loading={procurando} onClick={procurar} data-procurar-boleto><RefreshCw className="w-4 h-4" /> Procurar no banco</Button>;
}
