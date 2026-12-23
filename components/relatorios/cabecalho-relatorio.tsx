"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { voltaDoRelatorio } from "@/lib/relatorios/operacional";
import type { PeriodoTela } from "@/lib/periodo";
import { SalvarPersonalizado } from "@/components/financeiro/relatorios-personalizados";

/** O topo dos relatórios do catálogo: o ícone, o título, a linha do que mostra, Salvar filtros (Personalizados) e a volta para Relatórios */
export function CabecalhoRelatorio({ icone, titulo, sub }: { icone: ReactNode; titulo: string; sub: string }) {
  // Aberto pelos Relatórios do operacional: a volta é para lá
  const volta = voltaDoRelatorio(useSearchParams()?.get("voltar")) ?? URL_RELATORIOS;
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg">{icone}</div>
        <div>
          <h1 className="page-title">{titulo}</h1>
          <p className="text-sm text-ink-muted">{sub}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <SalvarPersonalizado nome={titulo} />
        <Link href={volta} data-voltar-relatorios
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors">
          <ArrowLeft className="w-4 h-4" /> Relatórios
        </Link>
      </div>
    </div>
  );
}

/** Troca parâmetros da URL da tela (null ou "" tira) e navega */
export function useNavegarRelatorio(base: string) {
  const router = useRouter();
  const sp = useSearchParams();
  return (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    q.delete("pagina"); // outro filtro: volta para a primeira página da lista
    const s = q.toString();
    router.push(`${base}${s ? `?${s}` : ""}`);
  };
}

/** O período da tela como parâmetros da URL (para o Exportar levar o mesmo) */
export const paramsDoPeriodo = (p: PeriodoTela) => ({
  mes: p.mes, de: p.de, ate: p.ate, periodo: p.tipo === "mes" || p.tipo === "intervalo" ? null : p.tipo, ref: p.ref ?? null,
});

/** Um cartão do resumo */
export function CartaoResumo({ rotulo, valor, sub, forte, ativo, onClick, ...dados }: {
  rotulo: string; valor: string; sub?: string; forte?: boolean; ativo?: boolean; onClick?: () => void; [k: `data-${string}`]: string;
}) {
  const corpo = (
    <>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={`text-lg font-semibold tabular-nums ${forte ? "text-acento" : "text-ink"}`}>{valor}</p>
      {sub && <p className="text-xs text-ink-muted">{sub}</p>}
    </>
  );
  if (!onClick) return <div className="card px-4 py-3" {...dados}>{corpo}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={!!ativo} {...dados}
      className={`card px-4 py-3 text-left transition-colors hover:bg-surface-alt/50 ${ativo ? "ring-2 ring-acento" : ""}`}>
      {corpo}
    </button>
  );
}
