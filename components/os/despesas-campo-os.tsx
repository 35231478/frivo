"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { PAGAMENTO_ESCRITORIO, type StatusDespesa } from "@/lib/tecnico/despesas";
import type { DespesaEscritorio } from "@/lib/execucao/despesas";

const TOM: Record<StatusDespesa, TomStatus> = { PENDENTE: "atencao", APROVADA: "ok", RECUSADA: "atrasado" };
const ROTULO: Record<StatusDespesa, string> = { PENDENTE: "A aprovar", APROVADA: "Aprovada", RECUSADA: "Recusada" };

/**
 * A aba DESPESAS da OS (como no Field): a lista das despesas de campo desta OS e "Adicionar despesa"; sem nenhuma, o
 * vazio do Field (o 0, "Nenhuma despesa adicionada." e o texto curto). O custo da OS soma só as aprovadas.
 * Por enquanto quem lança é o técnico, no app (com a foto do cupom): o botão fica desabilitado com o motivo, e lançar
 * pelo escritório está nas pendências (docs/os-field/cliques.md).
 */
/**
 * O que a despesa virou no financeiro (nativo): paga pelo colaborador e aprovada → conta a pagar de reembolso, criada
 * sozinha na aprovação (lib/execucao/despesas.ts → ligarAoReembolso); paga pela empresa → só o custo da OS.
 */
export function noFinanceiro(d: Pick<DespesaEscritorio, "status" | "pagamento" | "reembolso" | "contaPagar">): string {
  if (d.status === "RECUSADA") return "Recusada: não entra no custo nem no financeiro.";
  if (d.status === "PENDENTE") return d.pagamento === "PROPRIO" ? "Ao aprovar, vira conta a pagar de reembolso ao colaborador." : "Ao aprovar, entra no custo da OS.";
  const conta = d.reembolso ?? d.contaPagar;
  const situacao = (st: string) => (st === "PAGO_TOTAL" ? "paga" : st === "CANCELADO" ? "cancelada" : "a pagar");
  if (conta) return `Reembolso na conta a pagar ${conta.numero} · ${situacao(conta.status)}.`;
  return d.pagamento === "PROPRIO" ? "Aprovada: reembolso sem conta ligada." : "Paga pela empresa: entra no custo da OS.";
}

export const MOTIVO_SEM_DESPESA_ESCRITORIO = "Por enquanto, a despesa é lançada pelo técnico, no app, com a foto do cupom.";
export function DespesasCampoOs({ osId }: { osId: string }) {
  const [lista, setLista] = useState<DespesaEscritorio[] | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${osId}/despesas-campo`, { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json())?.despesas : null))
      .then((l) => { if (vivo) setLista(Array.isArray(l) ? l : []); }, () => { if (vivo) setLista([]); });
    return () => { vivo = false; };
  }, [osId]);
  if (lista === null) return <p className="text-sm text-ink-muted py-6 text-center" aria-busy="true">Carregando as despesas…</p>;
  const botao = (
    <span title={MOTIVO_SEM_DESPESA_ESCRITORIO} className="inline-flex">
      <button type="button" disabled aria-disabled="true" aria-label={`Adicionar despesa: ${MOTIVO_SEM_DESPESA_ESCRITORIO}`} data-adicionar-despesa
        className="btn-secondary inline-flex items-center gap-1.5 px-3 opacity-60 cursor-not-allowed">
        Adicionar despesa <Plus className="w-4 h-4" aria-hidden />
      </button>
    </span>
  );
  if (!lista.length) return (
    <section className="rounded-card bg-white border border-surface-border p-4" data-despesas-vazio>
      <div className="flex flex-col items-center text-center gap-2 py-8">
        <span className="w-12 h-12 rounded-full bg-surface-page border border-surface-border flex items-center justify-center text-lg font-semibold text-ink-muted">0</span>
        <p className="text-sm font-medium text-ink">Nenhuma despesa adicionada.</p>
        <p className="text-xs text-ink-muted">As despesas de campo desta OS aparecem aqui. {MOTIVO_SEM_DESPESA_ESCRITORIO}</p>
        <div className="mt-2">{botao}</div>
      </div>
    </section>
  );
  const custo = Math.round(lista.filter((d) => d.status === "APROVADA").reduce((t, d) => t + d.valor, 0) * 100) / 100;
  return (
    <section className="rounded-card bg-white border border-surface-border p-4 space-y-3" data-secao-despesas-campo>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-ink inline-flex items-center gap-2">
          <ReceiptText className="w-4 h-4 text-ink-muted" /> Despesas de campo
          <Dica rotulo="Despesas de campo" texto="Lançadas pelo técnico no app, com foto do cupom. O custo da OS soma só as aprovadas." />
        </h3>
        <span className="text-sm text-ink-muted ml-auto">Custo aprovado <span className="font-bold text-ink tabular-nums" data-custo-despesas>{formatarMoeda(custo)}</span></span>
        {botao}
      </div>
      <ul className="divide-y divide-surface-linha">
        {lista.map((d) => (
          <li key={d.id} className="py-2 flex flex-wrap items-center gap-2 text-sm" data-despesa-os={d.status}>
            <span className="font-medium text-ink">{d.categoriaNome}</span>
            <span className="text-ink-muted">{d.colaborador} · {d.data.split("-").reverse().join("/")} · {PAGAMENTO_ESCRITORIO[d.pagamento]}</span>
            <StatusPill tom={TOM[d.status]} tamanho="sm">{ROTULO[d.status]}</StatusPill>
            <span className="ml-auto font-semibold text-ink tabular-nums">{formatarMoeda(d.valor)}</span>
            <span className="basis-full text-xs text-ink-muted" data-despesa-financeiro>{noFinanceiro(d)}</span>
          </li>
        ))}
      </ul>
      <Link href={`/financeiro/despesas-campo?os=${osId}`} className="text-sm text-acento hover:underline" data-abrir-despesas-os>Abrir no financeiro</Link>
    </section>
  );
}
