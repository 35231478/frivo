"use client";

import { useState } from "react";
import { Barcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { conferirBoletoNoBanco } from "@/components/financeiro/conta-receber-acoes";
import { MSG_BOLETO_AO_CONCILIAR as MSG } from "@/lib/financeiro/conciliacao";

/**
 * O par da conciliação é uma conta a receber com boleto valendo no banco: avisa e oferece conferir ou cancelar o boleto
 * pelas rotas que já existem (as mesmas da janela do boleto). Nada aqui muda a emissão nem o cancelamento do boleto.
 * Conferir e cancelar pedem Contas a receber, como na conta.
 */
export function AvisoBoletoConciliar({ contaReceberId, aoMudar }: { contaReceberId: string; aoMudar: () => void }) {
  const pode = usePermissoes().pode("financeiro", "contasReceber");
  const [ocupado, setOcupado] = useState<"" | "conferir" | "cancelar">("");

  async function conferir() {
    if (ocupado || !pode) return;
    setOcupado("conferir");
    try { if (await conferirBoletoNoBanco(contaReceberId)) aoMudar(); } finally { setOcupado(""); }
  }

  async function cancelar() {
    if (ocupado || !pode) return;
    if (!(await confirmar({ mensagem: "Cancelar este boleto no banco? O cliente não consegue mais pagá-lo.", perigo: true, confirmarTexto: "Cancelar boleto", cancelarTexto: "Voltar" }))) return;
    setOcupado("cancelar");
    try {
      const res = await fetch(`/api/contas-receber/${encodeURIComponent(contaReceberId)}/boleto`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (res.ok) { toast("Boleto cancelado."); aoMudar(); return; }
      toast(d.erro ?? "Não foi possível cancelar o boleto.", "erro");
      // 409: o banco disse que já foi pago e a conta foi baixada; a lista muda
      if (res.status === 409) aoMudar();
    } catch { toast("Sem conexão. Tente novamente.", "erro"); } finally { setOcupado(""); }
  }

  const titulo = pode ? undefined : MSG.semPermissao;
  return (
    <div className="rounded-lg border border-atencao/30 bg-atencao-claro p-3 space-y-2" role="status" data-aviso-boleto={contaReceberId}>
      <p className="text-sm font-medium text-atencao-texto inline-flex items-center gap-1.5"><Barcode className="w-4 h-4 shrink-0" aria-hidden />{MSG.aviso}</p>
      <p className="text-xs text-ink-muted">{MSG.explicacao}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={conferir} loading={ocupado === "conferir"} disabled={!!ocupado || !pode} title={titulo} data-boleto-conferir>Conferir no banco</Button>
        <Button variant="outline" size="sm" onClick={cancelar} loading={ocupado === "cancelar"} disabled={!!ocupado || !pode} title={titulo} className="text-atrasado" data-boleto-cancelar>Cancelar boleto</Button>
      </div>
    </div>
  );
}
