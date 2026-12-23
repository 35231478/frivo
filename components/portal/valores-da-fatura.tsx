import type { APagarDaFatura } from "@/lib/financeiro/retencoes";
import { formatarMoeda } from "@/lib/utils";

/** Fatura com impostos retidos no portal: o valor dela, o retido e o que o cliente paga (igual ao boleto), em destaque */
export function ValoresDaFatura({ pagar }: { pagar: APagarDaFatura }) {
  return (
    <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-xs text-ink-muted tabular-nums text-right" data-valores-fatura>
      <dt>Valor da fatura</dt><dd>{formatarMoeda(pagar.fatura)}</dd>
      <dt>Impostos retidos</dt><dd>- {formatarMoeda(pagar.retido)}</dd>
      <dt className="self-center text-sm font-semibold text-ink">Valor a pagar</dt><dd className="text-base font-semibold text-ink" data-valor-a-pagar>{formatarMoeda(pagar.aPagar)}</dd>
    </dl>
  );
}
