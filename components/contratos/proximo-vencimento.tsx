import { PLANILHA } from "@/lib/planilha";
import { textoVencidas, type VencimentosDoContrato } from "@/lib/contratos/proximo-vencimento";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

/** Próximo vencimento do contrato, igual na lista e no contrato aberto: a data da próxima cobrança e, embaixo, as vencidas */
export function ProximoVencimento({ v }: { v: VencimentosDoContrato }) {
  return (
    <span className="flex flex-col items-start gap-0.5">
      {v.proximo
        ? <span className={cn(PLANILHA.data, "text-ink")} data-proximo-vencimento={v.proximo.data} title={`Vence em ${formatarData(v.proximo.data)}: ${formatarMoeda(v.proximo.valor)}`}>{formatarData(v.proximo.data)}</span>
        : <span className="text-ink-subtle" data-sem-proximo-vencimento>—</span>}
      {v.vencidas && (
        <span className="text-[11px] font-medium text-atrasado-texto" data-cobrancas-vencidas={v.vencidas.quantidade}
          title={`${formatarMoeda(v.vencidas.valor)} em aberto${v.vencidas.desde ? `, desde ${formatarData(v.vencidas.desde)}` : ""}`}>{textoVencidas(v.vencidas.quantidade)}</span>
      )}
    </span>
  );
}
