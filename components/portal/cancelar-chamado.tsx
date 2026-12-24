"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { MOTIVO_CANCELAR_MAX } from "@/lib/portal/voltas";

/** O cliente cancela o chamado que abriu (a página só mostra enquanto ninguém saiu para atender; a rota confere de novo) */
export function CancelarChamado({ osId }: { osId: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function cancelar() {
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/portal/chamados/${encodeURIComponent(osId)}/cancelar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível cancelar. Tente de novo."); return; }
      setAberto(false);
      router.refresh();
    } catch {
      setErro("Sem conexão: o chamado não foi cancelado. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="min-h-[44px] md:min-h-0" onClick={() => { setErro(null); setAberto(true); }} data-cancelar-chamado>Cancelar chamado</Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Cancelar o chamado" tamanho="sm">
        <div className="space-y-3" data-form-cancelar-chamado>
          <p className="text-sm text-ink-muted">A visita não será feita e a empresa será avisada.</p>
          <label className="block text-sm text-ink space-y-1">
            <span>Motivo (opcional)</span>
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={MOTIVO_CANCELAR_MAX} data-motivo-cancelar-chamado />
          </label>
          {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-cancelar-chamado>{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" className="min-h-[44px] md:min-h-0" onClick={() => setAberto(false)}>Voltar</Button>
            <Button type="button" variant="danger" className="min-h-[44px] md:min-h-0" onClick={cancelar} loading={enviando} data-confirmar-cancelar-chamado>Cancelar chamado</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
