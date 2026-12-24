import { cn, formatarMoeda } from "@/lib/utils";

/** O que falta pagar do filtro, numa conta bancária (`id` nulo: as contas sem conta de pagamento) */
export interface APagarNaConta { id: string | null; nome: string; quantidade: number; aberto: number }

/**
 * Contas a pagar › com Vencidos, Vencem hoje ou A vencer escolhido, quanto sai de cada conta bancária: o saldo que
 * precisa estar lá. Clicar filtra a lista por ela; clicar de novo tira.
 */
export function APagarPorConta({ contas, escolhida, onEscolher }: { contas: APagarNaConta[]; escolhida: string | null; onEscolher: (id: string | null) => void }) {
  if (!contas.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-surface-border print:hidden" data-a-pagar-por-conta>
      <span className="text-xs text-ink-muted">A pagar por conta</span>
      {contas.map((c) => {
        const valor = c.id ?? "branco", ativa = escolhida === valor;
        return (
          <button key={valor} type="button" aria-pressed={ativa} onClick={() => onEscolher(ativa ? null : valor)} data-a-pagar-conta={valor}
            title={`${c.quantidade} ${c.quantidade === 1 ? "conta" : "contas"}`}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 max-md:min-h-11 text-sm hover:bg-surface-alt", ativa ? "border-primary-500 bg-primary-50" : "border-surface-border bg-white")}>
            <span className="text-ink">{c.nome}</span><strong className="tabular-nums text-ink">{formatarMoeda(c.aberto)}</strong>
          </button>
        );
      })}
    </div>
  );
}
