"use client";

import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { CLASSE_ETAPA, ETAPAS_CICLO, LABELS_ETAPA, type EtapaCiclo } from "@/lib/orcamentos/ciclo";
import {
  AJUDA_ORCAMENTOS_APROVADOS, AJUDA_SITUACAO_ORCAMENTOS, SUB_SITUACAO_ORCAMENTOS, TITULO_SITUACAO_ORCAMENTOS, URL_SITUACAO_ORCAMENTOS, dataBr, hrefSituacaoOrcamentos,
  type SituacaoOrcamentos,
} from "@/lib/financeiro/situacao-orcamentos";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

export interface SituacaoOrcamentosViewProps extends Omit<SituacaoOrcamentos, "etapa"> {
  /** A página da lista (lib/relatorios/pagina.ts): as linhas acima são só as dela; os totais são de todas */
  pagina?: { pagina: number; porPagina: number; total: number };

  periodo: PeriodoTela;
  etapa: EtapaCiclo | null;
}

const valor = valorSemMoeda;
const pct = (v: number | null) => (v == null ? "–" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const plural = (n: number) => `${n} ${n === 1 ? "orçamento" : "orçamentos"}`;

/**
 * Situação dos orçamentos (lib/financeiro/situacao-orcamentos.ts): o período pela criação (padrão: o ano), a etapa; o
 * resumo com a taxa de aprovação, as etapas (a linha filtra) e os orçamentos.
 */
export function SituacaoOrcamentosView(p: SituacaoOrcamentosViewProps) {
  const etapas = useQuadroRelatorio({ titulo: TITULO_SITUACAO_ORCAMENTOS });
  const lista = useQuadroRelatorio({ titulo: TITULO_SITUACAO_ORCAMENTOS });
  const navegar = useNavegarRelatorio(URL_SITUACAO_ORCAMENTOS);
  const params = { etapa: p.etapa, ...paramsDoPeriodo(p.periodo) };
  const da = (e: EtapaCiclo[]) => p.etapas.filter((x) => e.includes(x.etapa)).reduce((t, x) => ({ q: t.q + x.quantidade, v: t.v + x.valor }), { q: 0, v: 0 });
  const aprovados = da(["APROVADO", "CONVERTIDO"]), aguardando = da(["ENVIADO", "VISUALIZADO"]);
  const maiorPct = Math.max(1, ...p.etapas.map((e) => e.percentual));

  return (
    <div className="space-y-3" data-relatorio-situacao-orcamentos>
      <CabecalhoRelatorio id="situacao-orcamentos" titulo={TITULO_SITUACAO_ORCAMENTOS} sub={SUB_SITUACAO_ORCAMENTOS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-situacao-orcamentos>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Criação" dica="Pela data em que o orçamento foi criado." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Etapa
          <select value={p.etapa ?? ""} onChange={(e) => navegar({ etapa: e.target.value || null })} data-filtro-etapa
            className="h-9 w-44 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
            <option value="">Todas</option>
            {ETAPAS_CICLO.map((e) => <option key={e} value={e}>{LABELS_ETAPA[e]}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefSituacaoOrcamentos(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-situacao-orcamentos>
        <CartaoResumo rotulo="Orçamentos no período" valor={plural(p.total.quantidade)} sub={valor(p.total.valor)} data-total-orcamentos="total" />
        <CartaoResumo rotulo="Aguardando resposta" valor={plural(aguardando.q)} sub={valor(aguardando.v)} data-total-orcamentos="aguardando" />
        <CartaoResumo rotulo="Aprovados" dica={AJUDA_ORCAMENTOS_APROVADOS} valor={plural(aprovados.q)} sub={valor(aprovados.v)} data-total-orcamentos="aprovados" />
        <CartaoResumo rotulo="Taxa de aprovação" valor={pct(p.aprovacao.quantidade)} sub={`${pct(p.aprovacao.valor)} em valor`} forte data-total-orcamentos="aprovacao" />
      </div>

      {p.total.quantidade === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhum orçamento criado no período." data-vazio /></div>
      ) : (
        <>
          <div {...etapas.cartao} data-etapas-orcamentos>
            <div className="px-3 py-2 border-b border-surface-border">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Por etapa
                <Dica rotulo="Como cada valor é calculado" texto={AJUDA_SITUACAO_ORCAMENTOS} />
              </h2>
            </div>
            {etapas.barra}
            <div {...etapas.rolagem}>
              <table className="min-w-full text-sm">
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-surface-alt text-left font-semibold px-3 py-2 w-40">Etapa</th>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Orçamentos</th>
                    <th className="text-left font-semibold px-3 py-2 border-l border-surface-border min-w-[180px]">% dos orçamentos</th>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.etapas.map((e) => (
                    <tr key={e.etapa} className={cn("hover:bg-surface-alt/40", p.etapa === e.etapa && "bg-surface-alt/60")} data-etapa-orcamentos={e.etapa}>
                      <td className={cn("max-lg:sticky max-lg:left-0 max-lg:z-10 px-3 py-2", p.etapa === e.etapa ? "max-lg:bg-surface-alt" : "max-lg:bg-white")}>
                        <button type="button" onClick={() => navegar({ etapa: p.etapa === e.etapa ? null : e.etapa })} aria-pressed={p.etapa === e.etapa} data-escolher-etapa
                          className={cn(CLASSE_ETAPA[e.etapa], "cursor-pointer")}>{e.rotulo}</button>
                      </td>
                      <td className={cn(celula, "text-ink")}>{e.quantidade}</td>
                      <td className="px-3 py-2 border-l border-surface-border">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded bg-surface-alt overflow-hidden" aria-hidden>
                            <div className="h-full rounded bg-primary-600" style={{ width: `${(e.percentual / maiorPct) * 100}%` }} />
                          </div>
                          <span className="w-12 text-right tabular-nums text-xs text-ink-muted">{pct(e.percentual)}</span>
                        </div>
                      </td>
                      <td className={cn(celula, "text-ink")}>{valor(e.valor)}</td>
                    </tr>
                  ))}
                  <tr className="bg-surface-alt/40 font-semibold" data-etapa-orcamentos="total">
                    <td className="max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-surface-alt px-3 py-2 text-ink">Total</td>
                    <td className={celula}>{p.total.quantidade}</td>
                    <td className="px-3 py-2 border-l border-surface-border" />
                    <td className={celula}>{valor(p.total.valor)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {p.motivos.length > 0 && (
            <section className="card" aria-labelledby="motivos-dos-perdidos" data-motivos-perdidos>
              <h2 id="motivos-dos-perdidos" className="flex items-center gap-1.5 px-3 py-2 border-b border-surface-border text-sm font-semibold text-ink">
                Motivos dos perdidos
                <Dica rotulo="Motivos dos perdidos" texto="Os recusados, pelo motivo dito no link ou registrado pela equipe, e os que venceram sem resposta." />
              </h2>
              <ul className="divide-y divide-surface-border text-sm">
                {p.motivos.map((m) => (
                  <li key={m.motivo} className="flex items-baseline gap-3 px-3 py-2" data-motivo-perdido>
                    <span className="min-w-0 flex-1 text-ink line-clamp-2" title={m.motivo}>{m.motivo}</span>
                    <span className="shrink-0 text-ink-muted tabular-nums">{plural(m.quantidade)}</span>
                    <span className="shrink-0 w-24 text-right text-ink tabular-nums">{valor(m.valor)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div {...lista.cartao} data-lista-orcamentos-situacao>
            <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">{p.etapa ? `Orçamentos: ${LABELS_ETAPA[p.etapa].toLowerCase()}` : "Orçamentos"}</h2>
              <span className="text-xs text-ink-muted">{plural(p.pagina?.total ?? p.orcamentos.length)}</span>
            </div>
            {p.orcamentos.length === 0 ? (
              <SemResultado compacto frase="Nenhum orçamento nesta etapa." />
            ) : (
              <>
              {lista.barra}
              <div {...lista.rolagem}>
                <table className="min-w-full text-sm">
                  <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                    <tr>
                      <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[260px]">Orçamento</th>
                      <th className="text-left font-semibold px-3 py-2">Vendedor</th>
                      <th className="text-left font-semibold px-3 py-2 whitespace-nowrap">Criado em</th>
                      <th className="text-left font-semibold px-3 py-2">Validade</th>
                      <th className="text-left font-semibold px-3 py-2">Etapa</th>
                      <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {p.orcamentos.map((o) => (
                      <tr key={o.id} className="hover:bg-surface-alt/40" data-orcamento-situacao={o.id}>
                        <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                          <LinkSePode href={`/orcamentos/${o.id}`} className="font-medium text-ink hover:text-acento hover:underline" data-abrir-orcamento>{o.codigo} · {o.nome}</LinkSePode>
                          <span className="block text-xs text-ink-muted sm:truncate max-w-[18rem]">{o.cliente}</span>
                        </th>
                        <td className="px-3 py-2 text-ink-muted whitespace-nowrap">{o.vendedor ?? "–"}</td>
                        <td className="px-3 py-2 text-ink-muted tabular-nums whitespace-nowrap">{dataBr(o.criadoEm)}</td>
                        <td className="px-3 py-2 text-ink-muted tabular-nums whitespace-nowrap">{dataBr(o.validade) || "–"}</td>
                        <td className="px-3 py-2 whitespace-nowrap"><span className={CLASSE_ETAPA[o.etapa]}>{LABELS_ETAPA[o.etapa]}</span></td>
                        <td className={cn(celula, "text-ink")}>{valor(o.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
            {p.pagina && <PaginacaoRelatorio {...p.pagina} rotulo="orçamentos" />}
          </div>
        </>
      )}
    </div>
  );
}
