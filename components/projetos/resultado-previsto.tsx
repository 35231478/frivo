"use client";

import { cn } from "@/lib/utils";
import { LABEL_RECEITA, type ResultadoPrevisto } from "@/lib/projetos/custo";
import { reais } from "@/lib/projetos/planilha";

const margemTexto = (m: number | null) => (m === null ? "—" : `${m.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

/**
 * O resultado previsto da obra (O-2, PR B): a receita (o valor fechado, ou o que houver), o custo por grupo, o lucro e a
 * margem. Só chega à tela de quem vê o custo da obra (o servidor não manda para os demais).
 */
export function ResultadoPrevistoCartao({ resultado, className, onAbrirCusto }: { resultado: ResultadoPrevisto; className?: string; onAbrirCusto?: () => void }) {
  const negativo = resultado.lucro !== null && resultado.lucro < 0;
  return (
    <section className={cn("card p-4 space-y-3", className)} data-resultado-previsto>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-ink">Resultado previsto</h2>
        {onAbrirCusto && <button type="button" className="text-xs text-acento hover:underline" onClick={onAbrirCusto} data-abrir-custo>Planilha de custo</button>}
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div data-resultado-receita>
          <dt className="text-xs text-ink-muted">{resultado.origemReceita ? LABEL_RECEITA[resultado.origemReceita] : "Receita"}</dt>
          <dd className="text-base font-semibold text-ink tabular-nums">{resultado.receita === null ? "—" : reais(resultado.receita)}</dd>
        </div>
        <div data-resultado-custo>
          <dt className="text-xs text-ink-muted">Custo previsto</dt>
          <dd className="text-base font-semibold text-ink tabular-nums">{resultado.temCusto ? reais(resultado.custo) : "—"}</dd>
        </div>
        <div data-resultado-lucro>
          <dt className="text-xs text-ink-muted">Lucro</dt>
          <dd className={cn("text-base font-semibold tabular-nums", negativo ? "text-atrasado-texto" : "text-ink")}>{resultado.lucro === null || !resultado.temCusto ? "—" : reais(resultado.lucro)}</dd>
        </div>
        <div data-resultado-margem>
          <dt className="text-xs text-ink-muted">Margem</dt>
          <dd className={cn("text-base font-semibold tabular-nums", negativo ? "text-atrasado-texto" : "text-ink")}>{resultado.temCusto ? margemTexto(resultado.margem) : "—"}</dd>
        </div>
      </dl>
      {resultado.temCusto && (
        <ul className="grid grid-cols-1 sm:grid-cols-5 gap-x-3 gap-y-1 text-xs border-t border-surface-border pt-2" data-resultado-grupos>
          {resultado.grupos.map((g) => (
            <li key={g.grupo} className="flex justify-between gap-2 sm:block" data-grupo={g.grupo}>
              <span className="text-ink-muted">{g.rotulo}</span> <span className="tabular-nums text-ink sm:block">{reais(g.valor)}</span>
            </li>
          ))}
        </ul>
      )}
      {/* Na própria aba Planilha de custo o vazio já aparece logo abaixo: a linha só vale no Resumo (que abre a aba) */}
      {!resultado.temCusto && onAbrirCusto && <p className="text-xs text-ink-muted" data-sem-custo>Sem planilha de custo</p>}
    </section>
  );
}
