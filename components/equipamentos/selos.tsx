import { ShieldAlert, ShieldCheck, ShieldX, ShieldOff } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import {
  situacaoGarantia, LABELS_SITUACAO_GARANTIA, COR_SITUACAO_GARANTIA,
} from "@/lib/equipamento-garantia";
import { ROTULO_SITUACAO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { StatusPill } from "@/components/ui/status-pill";

const ICONE_GARANTIA = { vigente: ShieldCheck, vencendo: ShieldAlert, vencida: ShieldX } as const;

/** Selo da situação atual com defeito (Parado ou Atenção, lib/equipamento/situacao-atual); Normal não leva selo */
export function SituacaoSelo({ situacao, className }: { situacao: SituacaoEquipamento | null | undefined; className?: string }) {
  if (situacao !== "PARADO" && situacao !== "COM_RESTRICAO") return null;
  return (
    <StatusPill tom={situacao === "PARADO" ? "atrasado" : "atencao"} tamanho="sm" data-situacao-equipamento={situacao} className={className}>
      {ROTULO_SITUACAO[situacao]}
    </StatusPill>
  );
}

/** Selo Ativo/Inativo. */
export function StatusSelo({ ativo, className }: { ativo: boolean; className?: string }) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap",
      ativo ? "text-ok-texto bg-ok-claro" : "text-ink-muted bg-surface-linha",
      className,
    )}>
      <span className={cn("w-1.5 h-1.5 rounded-full", ativo ? "bg-ok" : "bg-ink-subtle")} />
      {ativo ? "Ativo" : "Inativo"}
    </span>
  );
}

/**
 * Selo da garantia: em garantia / vencendo (nos dias de aviso da empresa, `avisoDias`; sem eles, 30) / vencida.
 * `compacto` mostra só a data de fim (listagem); senão, rótulo + data (perfil).
 */
export function GarantiaSelo({ fim, compacto, className, avisoDias }: { fim: Date | string | null | undefined; compacto?: boolean; className?: string; avisoDias?: number }) {
  const sit = situacaoGarantia(fim, undefined, avisoDias);
  if (!fim || !sit) {
    return compacto
      ? <span className="text-xs text-ink-subtle">—</span>
      : (
        <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full text-ink-muted bg-surface-linha", className)}>
          <ShieldOff className="w-3 h-3" /> Sem garantia
        </span>
      );
  }
  const Icone = ICONE_GARANTIA[sit];
  return (
    <span
      title={`${LABELS_SITUACAO_GARANTIA[sit]} · até ${formatarData(fim)}`}
      className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap", COR_SITUACAO_GARANTIA[sit], className)}
    >
      <Icone className="w-3 h-3" />
      {compacto ? formatarData(fim) : `${LABELS_SITUACAO_GARANTIA[sit]} · ${formatarData(fim)}`}
    </span>
  );
}
