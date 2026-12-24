"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { dataDaChave } from "@/lib/contratos/renovacao";

/** "Cliente recusou a renovação" (Outras ações do contrato): o motivo vai para o Histórico; nada mais muda */
export function JanelaRecusaRenovacao({ contratoId, numero, fimAtual, onFechar }: { contratoId: string; numero: string; fimAtual: string; onFechar: () => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [salvando, setSalvando] = useState(false);

  async function registrar() {
    if (motivo.trim().length < 3) { setErro("Informe o motivo da recusa."); return; }
    setSalvando(true);
    try {
      const res = await fetch(`/api/contratos/${contratoId}/renovacao/recusa`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim(), fimEsperado: fimAtual }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? "A recusa não foi registrada. Tente de novo.", "erro"); return; }
      toast("Recusa registrada no Histórico do contrato.");
      onFechar();
      router.refresh();
    } catch {
      toast("Sem conexão: a recusa não foi registrada. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto onFechar={() => { if (!salvando) onFechar(); }} tamanho="sm" titulo={`O cliente recusou a renovação do contrato ${numero}?`}>
      <div className="space-y-4" data-dialogo-recusa-renovacao>
        <p className="text-sm text-ink-muted">Fica no Histórico. O contrato segue até {dataDaChave(fimAtual)}, com as cobranças e as OS como estão.</p>
        <FormField label="Motivo" required error={erro}>
          <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(undefined); }} rows={3} maxLength={500} placeholder="Ex.: fechou com outra empresa, achou caro, vai mudar de endereço" data-motivo-recusa />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Voltar</Button>
          <Button type="button" variant="primary" loading={salvando} onClick={registrar} data-registrar-recusa>Registrar recusa</Button>
        </div>
      </div>
    </Modal>
  );
}
