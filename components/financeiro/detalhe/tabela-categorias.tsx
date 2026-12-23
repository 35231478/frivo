import { formatarMoeda } from "@/lib/utils";
import { rotuloCategorias, temRateio, type LinhaRateioView } from "@/lib/financeiro/rateio";

/**
 * "Informações de categoria e centro de custo": as linhas do rateio ou, sem ele, a categoria da conta. A mesma nos
 * detalhes da receita e da despesa e no Informar recebimento e pagamento.
 */
export function TabelaCategorias({ rateio, nomeCategoria, nomeCentro, valor }: {
  rateio: LinhaRateioView[] | null | undefined; nomeCategoria: string; nomeCentro: string | null; valor: number;
}) {
  const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
  const linhas = temRateio(rateio)
    ? rateio!.flatMap((l) => (l.centros.length ? l.centros.map((c, i) => ({
      chave: `${l.categoriaId}-${c.centroCustoId}`, categoria: i === 0 ? l.categoriaNome ?? "—" : "", centro: c.nome ?? "—",
      percentual: l.centros.length > 1 ? c.percentual : l.percentual, valor: c.valor, categoriaId: l.categoriaId,
    })) : [{ chave: l.categoriaId, categoria: l.categoriaNome ?? "—", centro: "—", percentual: l.percentual, valor: l.valor, categoriaId: l.categoriaId }]))
    : [{ chave: "unica", categoria: nomeCategoria, centro: nomeCentro ?? "—", percentual: 100, valor, categoriaId: "unica" }];
  return (
    <div className="overflow-x-auto" data-detalhe-rateio>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-ink-muted">
          <th className="py-1.5 pr-3 font-semibold">Categoria</th><th className="py-1.5 pr-3 font-semibold">Centro de custo</th>
          <th className="py-1.5 pr-3 font-semibold text-right">%</th><th className="py-1.5 font-semibold text-right">Valor</th>
        </tr></thead>
        <tbody className="divide-y divide-surface-linha">
          {linhas.map((l) => (
            <tr key={l.chave} data-linha-rateio-detalhe={l.categoriaId}>
              <td className="py-2 pr-3 text-ink">{l.categoria}</td>
              <td className="py-2 pr-3 text-ink-muted">{l.centro}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-ink-muted">{pct(l.percentual)}</td>
              <td className="py-2 text-right tabular-nums text-ink">{formatarMoeda(l.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {temRateio(rateio) && <p className="text-xs text-ink-muted mt-2">{rotuloCategorias(rateio!.length)} no rateio. Mude no Editar.</p>}
    </div>
  );
}
