"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { MOTIVOS_RECUSA, MOTIVO_RECUSA_MAX, MOTIVO_RECUSA_MIN } from "@/lib/orcamentos/ciclo";

/**
 * "Cliente recusou" por fora do link (24/12): a equipe diz o motivo, com os mesmos motivos prontos do link do cliente.
 * É o que alimenta "Motivos dos perdidos" na Situação dos orçamentos.
 */
export function JanelaClienteRecusou({ orcamentoId, aberto, onFechar }: { orcamentoId: string; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) setErro(""); }, [aberto]);

  async function registrar() {
    if (motivo.trim().length < MOTIVO_RECUSA_MIN) return setErro("Informe o motivo da recusa.");
    setErro("");
    setSalvando(true);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "REPROVADO", motivo: motivo.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível registrar a recusa. Tente de novo."); return; }
      toast("Recusa registrada.");
      onFechar();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={() => { if (!salvando) onFechar(); }} titulo="Registrar recusa do cliente" tamanho="sm">
      <div className="space-y-4" data-modal-recusa-equipe>
        <p className="text-sm text-ink-muted">Para quando o cliente recusou por fora do link. A situação passa para Recusado.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Motivos prontos">
          {MOTIVOS_RECUSA.map((m) => (
            <button key={m} type="button" onClick={() => { setMotivo(m); setErro(""); }} aria-pressed={motivo === m} data-motivo-recusa={m}
              className={cn("px-3 py-1.5 max-md:min-h-11 rounded-full text-sm border transition-colors", motivo === m ? "border-primary-500 bg-primary-50 text-primary-700 font-medium" : "border-surface-border text-ink hover:bg-surface-alt")}>
              {m}
            </button>
          ))}
        </div>
        <FormField label="Motivo" required>
          <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} rows={2} maxLength={MOTIVO_RECUSA_MAX} placeholder="O que o cliente disse" data-campo="motivo" />
        </FormField>
        {erro && <p role="alert" className="text-sm text-atrasado-texto flex items-center gap-1.5" data-erro-recusa><AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}</p>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" onClick={registrar} loading={salvando} data-confirmar-recusa-equipe>Registrar recusa</Button>
        </div>
      </div>
    </Modal>
  );
}
