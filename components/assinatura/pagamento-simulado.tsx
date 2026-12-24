"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { StatusPill } from "@/components/ui/status-pill";
import { ROTULO_COBRANCA, ROTULO_FORMA, dataBR, emAberto, reais, type FormaPagamento, type SituacaoCobranca } from "@/lib/assinatura/regras";

/**
 * SÓ NA SIMULAÇÃO: a página de pagamento no lugar da página do Asaas. "Pagar" e "Deixar vencer" passam pelo mesmo
 * tratamento do aviso do Asaas (marca a fatura, destrava o somente leitura). Não pede nem guarda dado de cartão.
 */
export function PagamentoSimulado({ cobranca }: { cobranca: { asaasCobrancaId: string; valorCentavos: number; vencimento: string; situacao: SituacaoCobranca; forma: FormaPagamento | null; notaLigada?: boolean } }) {
  const router = useRouter();
  const [situacao, setSituacao] = useState(cobranca.situacao);
  const [enviando, setEnviando] = useState(false);

  async function simular(resultado: "PAGA" | "VENCIDA", recusarNota = false) {
    setEnviando(true);
    try {
      const r = await fetch("/api/assinatura/simulacao", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cobranca: cobranca.asaasCobrancaId, resultado, recusarNota }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível simular agora. Tente de novo.", "erro"); return; }
      setSituacao(resultado);
      toast(resultado === "PAGA" ? "Pagamento simulado." : "Vencimento simulado.");
      router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="max-w-md mx-auto bg-white border border-surface-border rounded-card shadow-card p-5 space-y-4" data-pagamento-simulado>
      <div className="flex items-center gap-2">
        <h1 className="font-display text-lg font-semibold text-ink">Pagamento da fatura</h1>
        <StatusPill tom="acento" tamanho="sm">Simulação</StatusPill>
      </div>
      <p className="text-sm text-ink-muted">No lugar da página de pagamento do Asaas. Nenhum pagamento é real.</p>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <dt className="text-ink-muted">Valor</dt><dd className="font-medium text-ink tabular-nums">{reais(cobranca.valorCentavos)}</dd>
        <dt className="text-ink-muted">Vencimento</dt><dd className="text-ink tabular-nums">{dataBR(cobranca.vencimento)}</dd>
        <dt className="text-ink-muted">Forma</dt><dd className="text-ink">{cobranca.forma ? ROTULO_FORMA[cobranca.forma] : "A escolher"}</dd>
        <dt className="text-ink-muted">Situação</dt><dd data-situacao-simulada={situacao}>{ROTULO_COBRANCA[situacao]}</dd>
      </dl>
      {emAberto(situacao) ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={enviando} onClick={() => simular("PAGA")} data-simular-pagar>Pagar</button>
          {cobranca.notaLigada && (
            <button type="button" className="btn-secondary" disabled={enviando} onClick={() => simular("PAGA", true)} data-simular-recusar-nota>Pagar com nota recusada</button>
          )}
          {situacao === "PENDENTE" && (
            <button type="button" className="btn-secondary" disabled={enviando} onClick={() => simular("VENCIDA")} data-simular-vencer>Deixar vencer</button>
          )}
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-sm text-ok-texto"><CheckCircle2 className="w-4 h-4" aria-hidden /> Fatura {ROTULO_COBRANCA[situacao].toLowerCase()}.</p>
      )}
      <Link href="/configuracoes/assinatura" className="inline-block text-sm text-acento hover:underline">Voltar para Plano e faturamento</Link>
    </div>
  );
}
