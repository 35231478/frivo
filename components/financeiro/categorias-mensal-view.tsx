"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { BASE_ANALISE } from "@/lib/financeiro/analise-categorias";
import { AJUDA_BASE } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import {
  ROTULO_TIPO_CATEGORIAS, SUB_CATEGORIAS_MES, TIPOS_CATEGORIAS_MES, TITULO_CATEGORIAS_MES, hrefCategoriasMes, seriesCategoriasMes,
  type CategoriasMensal, type LinhaCategoriaMes, type TipoCategoriasMes,
} from "@/lib/financeiro/categorias-mensal";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDaAnalise } from "@/lib/relatorios/registros";
import { SEM_CATEGORIA } from "@/lib/financeiro/fluxo-mensal";
import { SemResultado } from "@/components/ui/sem-dado";

export interface CategoriasMensalViewProps {
  periodo: PeriodoTela;
  tipo: TipoCategoriasMes;
  base: Base;
  filtros: FiltroMontado[];
  meses: CategoriasMensal["meses"];
  linhas: LinhaCategoriaMes[];
  total: number;
}

const valor = valorSemMoeda;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

function Alternar<T extends string>({ itens, atual, rotulo, aoEscolher, dado }: { itens: readonly T[]; atual: T; rotulo: (v: T) => string; aoEscolher: (v: T) => void; dado: string }) {
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" {...{ [`data-${dado}`]: "" }}>
      {itens.map((v) => (
        <button key={v} type="button" onClick={() => aoEscolher(v)} aria-pressed={atual === v} data-opcao={v}
          className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors", atual === v ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
          {rotulo(v)}
        </button>
      ))}
    </div>
  );
}

/**
 * Gráfico de receitas e despesas por categoria (lib/financeiro/categorias-mensal.ts): o período (o ano sem escolha),
 * a data que vale, as pílulas, receitas ou despesas; as barras empilhadas de cada mês e a tabela categoria × mês.
 */
export function CategoriasMensalView(p: CategoriasMensalViewProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const params = {
    tipo: p.tipo, base: p.base, filtros: filtrosParaUrl(p.filtros),
    mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null,
  };
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    if (!["mes", "de", "ate", "periodo"].some((k) => q.get(k)) && params.periodo) q.set("periodo", params.periodo);
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`${hrefCategoriasMes()}${s ? `?${s}` : ""}`);
  };
  const series = seriesCategoriasMes({ tipo: p.tipo, meses: p.meses, linhas: p.linhas, total: p.total });
  const nome = ROTULO_TIPO_CATEGORIAS[p.tipo];
  const quadro = useQuadroRelatorio({ titulo: TITULO_CATEGORIAS_MES });
  /** Os lançamentos de uma categoria (sem ela, de todas) em um mês (sem ele, no período). O nome repetido em duas categorias não abre */
  const lancamentos = (l: LinhaCategoriaMes | null, mes: string | null, v: number) => (
    <NumeroRegistros valor={v} texto={valor(v)} href={l && !l.categoriaId && l.nome !== SEM_CATEGORIA ? null
      : hrefDaAnalise({ periodo: p.periodo, base: p.base, filtros: p.filtros, tipo: p.tipo, mes, ...(l && { categoria: l.categoriaId }) })} />
  );
  const mesesComValor = p.meses.filter((m) => m.total).length;

  return (
    <div className="space-y-3" data-relatorio-categorias-mes>
      <CabecalhoRelatorio id="categorias-mensal" icone={<BarChart3 className="w-5 h-5 text-ink-muted" />} titulo={TITULO_CATEGORIAS_MES} sub={SUB_CATEGORIAS_MES} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-categorias-mes>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo={ROTULO_BASE[p.base]} dica={AJUDA_BASE[p.base]} />
        <FiltrarPeriodoPor base={p.base} padrao={BASE_ANALISE} navegar={(m) => navegar({ ...m, lado: null })} />
        <Alternar itens={TIPOS_CATEGORIAS_MES} atual={p.tipo} rotulo={(v) => ROTULO_TIPO_CATEGORIAS[v]} aoEscolher={(v) => navegar({ tipo: v === "receitas" ? null : v })} dado="tipo-categorias" />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefCategoriasMes(params, f)} /></div>
      </div>

      <FaixaPilulas filtros={p.filtros} navegar={(m) => navegar({ ...m, contas: null })} />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-3" data-total-categorias-mes>
        <div className="card px-4 py-3" data-total="total">
          <p className="text-xs text-ink-muted">{nome} no período</p>
          <p className="text-lg font-semibold tabular-nums text-ink">{valorSemMoeda(p.total)}</p>
        </div>
        <div className="card px-4 py-3" data-total="media">
          <p className="text-xs text-ink-muted">Média por mês com valor</p>
          <p className="text-lg font-semibold tabular-nums text-ink">{valorSemMoeda(mesesComValor ? Math.round((p.total / mesesComValor) * 100) / 100 : 0)}</p>
        </div>
        <div className="card px-4 py-3 max-md:col-span-2" data-total="maior">
          <p className="text-xs text-ink-muted">Maior categoria</p>
          <p className="text-lg font-semibold text-ink truncate" title={p.linhas[0]?.nome}>{p.linhas[0] ? `${p.linhas[0].nome} (${pct(p.linhas[0].percentual)})` : "–"}</p>
        </div>
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhum lançamento no período." data-vazio /></div>
      ) : (
        <>
          <section className="card py-3" data-grafico-categorias-mes>
            <h2 className="px-3 pb-2 text-sm font-semibold text-ink">{nome} por categoria, mês a mês</h2>
            <GraficoMensal meses={p.meses} series={series} tipo="empilhadas" titulo={`${nome} por categoria, mês a mês`} />
          </section>

          <div {...quadro.cartao}>
            {quadro.barra}
            <div {...quadro.rolagem}>
              <table className="min-w-full text-sm" data-tabela-categorias-mes>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:w-auto sm:min-w-[11rem]">Categoria</th>
                    {p.meses.map((m) => <th key={m.mes} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{m.rotulo}</th>)}
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border" data-total-preso="">Total</th>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <tr key={l.nome} className="hover:bg-surface-alt/40" data-categoria-mes={l.nome}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink sm:whitespace-nowrap max-sm:text-xs">{l.nome}</th>
                      {l.valores.map((v, i) => <td key={i} className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border">{lancamentos(l, p.meses[i].mes, v)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border font-semibold" data-valor="total" data-total-preso="">{lancamentos(l, null, l.total)}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border text-ink-muted">{pct(l.percentual)}</td>
                    </tr>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold" data-categoria-total>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      {p.meses.map((m) => <td key={m.mes} className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border">{lancamentos(null, m.mes, m.total)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border" data-total-preso="">{lancamentos(null, null, p.total)}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border">100,0%</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
