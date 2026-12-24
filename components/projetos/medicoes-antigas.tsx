"use client";

import Link from "next/link";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CLASSE_STATUS_MEDICAO, cn, formatarData, LABELS_STATUS_MEDICAO, LABELS_TIPO_MEDICAO } from "@/lib/utils";
import { rotuloMedicao, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { reais } from "@/lib/projetos/planilha";
import type { MedicaoAntigaDaObra } from "@/lib/projetos/medicao-antiga-server";

/**
 * O-6 (PR B): o que já foi faturado desta obra pela medição de Financeiro › Medições (antes das medições da obra), só
 * leitura. O nome e a situação são os da tela de Faturas. O número abre a fatura lá (com Financeiro › Medições). Some quando não há nenhuma.
 */
export function MedicoesAntigasObra({ medicoes, className }: { medicoes: MedicaoAntigaDaObra[]; className?: string }) {
  const { pode } = usePermissoes();
  if (!medicoes.length) return null;
  const abre = pode("financeiro", "medicoes");
  const vivas = medicoes.filter((m) => m.status !== "CANCELADA");
  const total = Math.round(vivas.reduce((s, m) => s + m.valorLiquido, 0) * 100) / 100;
  return (
    <section className={cn("card p-4 space-y-2", className)} data-medicoes-antigas>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Faturado em Financeiro › Faturas</h2>
        <p className="text-sm text-ink-muted tabular-nums" data-total-antigas>{reais(total)}</p>
      </div>
      <ul className="divide-y divide-surface-border/60 text-sm">
        {medicoes.map((m) => {
          const href = `/financeiro/faturas/${m.id}`;
          return (
            <li key={m.id} className="py-2 grid grid-cols-2 sm:grid-cols-[8rem_1fr_9rem_8rem] gap-x-2 gap-y-0.5 items-center" data-medicao-antiga={m.numero}>
              {abre ? <Link href={href} className="font-medium text-acento hover:underline tabular-nums">{rotuloMedicao(m)}</Link> : <span className="font-medium tabular-nums">{rotuloMedicao(m)}</span>}
              <span className="text-ink-muted text-right sm:text-left">{m.avulsa ? "Avulsa" : LABELS_TIPO_MEDICAO[m.tipo as keyof typeof LABELS_TIPO_MEDICAO] ?? m.tipo} · {formatarData(m.criadoEm)}</span>
              <span><span className={CLASSE_STATUS_MEDICAO[m.status as keyof typeof CLASSE_STATUS_MEDICAO]}>{rotuloStatusMedicao(m, LABELS_STATUS_MEDICAO)}</span></span>
              <span className={cn("text-right tabular-nums", m.status === "CANCELADA" ? "text-ink-muted line-through" : "font-medium")}>{reais(m.valorLiquido)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
