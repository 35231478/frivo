"use client";

import Link from "next/link";
import { SalvarPersonalizado } from "@/components/financeiro/relatorios-personalizados";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { LADOS_ANALISE, ROTULO_LADO, type LadoAnalise } from "@/lib/financeiro/analise-categorias";
import {
  ROTULO_TIPO_CATEGORIAS, SUB_CATEGORIAS_MES, TIPOS_CATEGORIAS_MES, TITULO_CATEGORIAS_MES, hrefCategoriasMes, seriesCategoriasMes,
  type CategoriasMensal, type LinhaCategoriaMes, type TipoCategoriasMes,
} from "@/lib/financeiro/categorias-mensal";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";

export interface CategoriasMensalViewProps {
  periodo: PeriodoTela;
  tipo: TipoCategoriasMes;
  lado: LadoAnalise;
  meses: CategoriasMensal["meses"];
  linhas: LinhaCategoriaMes[];
  total: number;
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  contasParam: string;
}

const valor = (v: number) => (v ? valorSemMoeda(v) : "–");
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
 * as contas, receitas ou despesas, realizado ou previsto; as barras empilhadas de cada mês e a tabela categoria × mês.
 */
export function CategoriasMensalView(p: CategoriasMensalViewProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const params = {
    tipo: p.tipo, lado: p.lado, contas: p.contasParam || null,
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
  const mesesComValor = p.meses.filter((m) => m.total).length;

  return (
    <div className="space-y-3" data-relatorio-categorias-mes>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><BarChart3 className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <h1 className="page-title">{TITULO_CATEGORIAS_MES}</h1>
            <p className="text-sm text-ink-muted">{SUB_CATEGORIAS_MES}</p>
          </div>
        </div>
        <div className="flex items-center gap-2"><SalvarPersonalizado nome={TITULO_CATEGORIAS_MES} /><Link href={URL_RELATORIOS} className={botao} data-voltar-relatorios><ArrowLeft className="w-4 h-4" /> Relatórios</Link></div>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-categorias-mes>
        <BarraPeriodo periodo={p.periodo} navegar={navegar} dica="No realizado, pela data do recebimento ou do pagamento; no previsto, pela data de previsão ou de vencimento." />
        <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />
        <Alternar itens={TIPOS_CATEGORIAS_MES} atual={p.tipo} rotulo={(v) => ROTULO_TIPO_CATEGORIAS[v]} aoEscolher={(v) => navegar({ tipo: v === "receitas" ? null : v })} dado="tipo-categorias" />
        <Alternar itens={LADOS_ANALISE} atual={p.lado} rotulo={(v) => ROTULO_LADO[v]} aoEscolher={(v) => navegar({ lado: v === "previsto" ? v : null })} dado="lado-categorias" />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefCategoriasMes(params, f)} /></div>
      </div>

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
                      {l.valores.map((v, i) => <td key={i} className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border">{valor(v)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border font-semibold" data-valor="total" data-total-preso="">{valor(l.total)}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border text-ink-muted">{pct(l.percentual)}</td>
                    </tr>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold" data-categoria-total>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      {p.meses.map((m) => <td key={m.mes} className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border">{valor(m.total)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border" data-total-preso="">{valor(p.total)}</td>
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
