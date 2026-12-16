import { cn, formatarMoeda } from "@/lib/utils";
import type { LinhaRateioView } from "@/lib/financeiro/rateio";

const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;

/** As linhas do rateio de uma conta (categoria, %, valor e os centros de cada linha), para o detalhe e a gaveta */
export function ListaRateio({ linhas }: { linhas: readonly LinhaRateioView[] }) {
  return (
    <ul className="divide-y divide-surface-border text-sm border border-surface-border rounded-lg" data-detalhe-rateio>
      {linhas.map((l) => (
        <li key={l.categoriaId} className="px-3 py-2 space-y-0.5" data-linha-rateio-detalhe={l.categoriaId}>
          <div className="flex items-center gap-3">
            <span className="min-w-0 truncate font-medium text-ink">{l.categoriaNome ?? "—"}</span>
            <span className="ml-auto tabular-nums text-ink-muted shrink-0">{pct(l.percentual)}</span>
            <span className="tabular-nums font-medium text-ink shrink-0 w-28 text-right">{formatarMoeda(l.valor)}</span>
          </div>
          {l.centros.map((c) => (
            <div key={c.centroCustoId} className="flex items-center gap-3 text-xs text-ink-muted pl-3" data-centro-rateio-detalhe={c.centroCustoId}>
              <span className="min-w-0 truncate">{c.nome ?? "—"}</span>
              {l.centros.length > 1 && <span className="ml-auto tabular-nums shrink-0">{pct(c.percentual)}</span>}
              <span className={cn("tabular-nums shrink-0 w-28 text-right", l.centros.length === 1 && "ml-auto")}>{formatarMoeda(c.valor)}</span>
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}
