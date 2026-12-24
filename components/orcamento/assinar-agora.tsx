"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { AprovacaoPublica } from "@/components/orcamento/aprovacao-publica";

/**
 * O cliente ao lado do vendedor (24/12): assina no aparelho dele, sem sair do orçamento. É a mesma assinatura do link
 * (nome, CPF, quadro, data, hora e IP), e a linha do tempo diz em que aparelho foi. O rascunho passa a Enviado antes.
 */
export function JanelaAssinarAgora({ orcamento, aberto, onFechar }: {
  orcamento: { id: string; codigo: string; tokenPublico: string; rascunho: boolean; nome: string; total?: string | null; quemAssina?: string | null };
  aberto: boolean; onFechar: () => void;
}) {
  const router = useRouter();
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  const { id, rascunho } = orcamento;
  useEffect(() => {
    if (!aberto) { setPronto(false); setErro(""); return; }
    if (pronto) return;
    if (!rascunho) { setPronto(true); return; }
    let vale = true;
    (async () => {
      try {
        const r = await fetch(`/api/orcamentos/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "ENVIADO" }) });
        const d = await r.json().catch(() => ({}));
        if (!vale) return;
        if (r.ok) setPronto(true); else setErro(d.erro ?? "Não foi possível abrir a assinatura. Tente de novo.");
      } catch { if (vale) setErro("Sem conexão. Tente de novo."); }
    })();
    return () => { vale = false; };
  }, [aberto, rascunho, id, pronto]);

  // Fechar sem assinar: o rascunho já virou Enviado, e a tela atrás mostra isso
  const fechar = () => { onFechar(); if (rascunho && pronto) router.refresh(); };
  return (
    <Modal aberto={aberto} onFechar={fechar} titulo="Assinatura do cliente" tamanho="md">
      <div className="space-y-4" data-modal-assinar-agora>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 text-sm text-ink">{orcamento.nome}</p>
          {orcamento.total && <p className="text-base font-semibold tabular-nums text-ink" data-total-assinar>{orcamento.total}</p>}
          <a href={`/orcamento/${orcamento.tokenPublico}`} target="_blank" rel="noreferrer" className="basis-full min-h-11 inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:underline" data-ver-proposta>
            Ver a proposta <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
        </div>
        {erro ? (
          <p role="alert" className="text-sm text-atrasado-texto flex items-center gap-1.5" data-erro-assinar><AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}</p>
        ) : pronto ? (
          <AprovacaoPublica token={orcamento.tokenPublico} noAparelho={{ nome: orcamento.quemAssina ?? "", aoAprovar: () => { toast("Proposta aprovada e assinada."); onFechar(); router.refresh(); } }} />
        ) : (
          <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo…</p>
        )}
      </div>
    </Modal>
  );
}
