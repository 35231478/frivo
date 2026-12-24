"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";

/**
 * Reabrir orçamento vencido: volta para Rascunho já com a validade nova (sugerida: hoje + os dias de
 * Configurações › Orçamento). Sem isso, o reenvio parava em "validade vencida" e a pessoa tinha de editar.
 */
export function ReabrirVencido({ orcamentoId, aberto, onFechar, onReaberto }: {
  orcamentoId: string;
  aberto: boolean;
  onFechar: () => void;
  onReaberto: () => void;
}) {
  const [validade, setValidade] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    let vivo = true;
    fetch(`/api/orcamentos/${orcamentoId}/validade`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (vivo && d?.sugerida) setValidade(d.sugerida);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto, orcamentoId]);

  async function reabrir() {
    if (!validade) { setErro("Informe a nova validade."); return; }
    setEnviando(true); setErro(null);
    try {
      const r1 = await fetch(`/api/orcamentos/${orcamentoId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "RASCUNHO" }),
      });
      const d1 = await r1.json().catch(() => ({}));
      if (!r1.ok) { setErro(d1.erro ?? "Não foi possível reabrir. Tente de novo."); return; }
      const r2 = await fetch(`/api/orcamentos/${orcamentoId}/validade`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ validadeEm: validade }),
      });
      const d2 = await r2.json().catch(() => ({}));
      if (!r2.ok) { setErro(`Reaberto em Rascunho, mas a validade não mudou: ${d2.erro ?? "tente de novo"}`); onReaberto(); return; }
      toast("Orçamento reaberto com a validade nova.");
      onFechar();
      onReaberto();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Reabrir orçamento vencido" tamanho="sm">
      <div className="space-y-4" data-reabrir-vencido>
        <p className="text-sm text-ink-muted">Volta para Rascunho com a validade nova. O link só aceita resposta depois do novo envio.</p>
        {erro && <p className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2" role="alert" data-erro-reabrir>{erro}</p>}
        <FormField label="Nova validade" required name="validadeEm">
          <InputData value={validade} onChange={setValidade} aria-label="Nova validade" />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          <Button type="button" onClick={reabrir} loading={enviando} data-confirmar-reabrir-vencido>Reabrir</Button>
        </div>
      </div>
    </Modal>
  );
}
