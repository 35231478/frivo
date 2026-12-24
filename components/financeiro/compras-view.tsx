"use client";

import { ShoppingCart } from "lucide-react";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_COMPRAS, DICA_DATA_COMPRA, SUB_COMPRAS, TITULO_COMPRAS, URL_COMPRAS, hrefCompras, seriesCompras, type ComprasPorCategoria,
} from "@/lib/financeiro/compras-relatorio";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { VisoesCompras } from "@/components/financeiro/compras-detalhe-view";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface ComprasViewProps extends ComprasPorCategoria {
  periodo: PeriodoTela;
}

const valor = valorSemMoeda;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Compras por categoria e por mês (lib/financeiro/compras-relatorio.ts): o período pela emissão (padrão: o ano) */
export function ComprasView(p: ComprasViewProps) {
  const navegar = useNavegarRelatorio(URL_COMPRAS);
  const params = paramsDoPeriodo(p.periodo);
  const series = seriesCompras(p);
  const maior = p.linhas[0];
  /** As compras de uma categoria (sem ela, de todas) em um mês (sem ele, no período) */
  const compras = (l: { categoriaId: string | null; nome: string } | null, mes: string | null, medida: string | undefined, v: number, texto: string) => (
    <NumeroRegistros valor={v} texto={texto}
      href={hrefDosRegistros({ fonte: "compras", periodo: p.periodo, medida, valor: v, campos: { ...(l && { categoria: l.categoriaId ? l.nome : null }), ...(mes && { mes }) } })} />
  );

  return (
    <div className="space-y-3" data-relatorio-compras>
      <CabecalhoRelatorio id="compras-categorias" icone={<ShoppingCart className="w-5 h-5 text-ink-muted" />} titulo={TITULO_COMPRAS} sub={SUB_COMPRAS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-compras>
        <VisoesCompras visao="categorias" navegar={navegar} />
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Data" dica={DICA_DATA_COMPRA} />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefCompras(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-compras>
        <CartaoResumo rotulo="Total comprado" valor={valorSemMoeda(p.total.valor)} forte data-cartao-compras="total" />
        <CartaoResumo rotulo="Compras" valor={String(p.total.notas)} sub={`${p.total.fornecedores} ${p.total.fornecedores === 1 ? "fornecedor" : "fornecedores"}`} data-cartao-compras="notas" />
        <CartaoResumo rotulo="Média por mês com compra" valor={valor(p.total.mediaMes)} data-cartao-compras="media" />
        <CartaoResumo rotulo="Maior categoria" valor={maior ? pct(maior.percentual) : "–"} sub={maior?.nome} data-cartao-compras="maior" />
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhuma compra no período." data-vazio /></div>
      ) : (
        <>
          <section className="card py-3" data-grafico-compras>
            <h2 className="px-3 pb-2 text-sm font-semibold text-ink">Compras por categoria, mês a mês</h2>
            <GraficoMensal meses={p.meses} series={series} tipo="empilhadas" titulo="Compras por categoria, mês a mês" />
          </section>

          <section className="card overflow-hidden" data-tabela-compras>
            <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Por categoria
                <Dica rotulo="O que é compra" texto={AJUDA_COMPRAS} />
              </h2>
              <span className="text-xs text-ink-muted">{p.linhas.length} {p.linhas.length === 1 ? "categoria" : "categorias"}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[13rem]">Categoria</th>
                    {p.meses.map((m) => <th key={m.mes} className={th}>{m.rotulo}</th>)}
                    <th className={th}>Total</th>
                    <th className={th}>Compras</th>
                    <th className={th}>%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <tr key={l.categoriaId ?? "sem"} className="hover:bg-surface-alt/40" data-categoria-compra={l.nome}>
                      <th scope="row" className={`sticky left-0 z-10 bg-white text-left px-3 py-2 max-sm:text-xs ${l.categoriaId ? "font-medium text-ink" : "font-normal text-ink-muted"}`}>{l.nome}</th>
                      {l.valores.map((v, i) => <td key={i} className={`${celula} text-ink-muted`}>{compras(l, p.meses[i].mes, "liquido", v, valor(v))}</td>)}
                      <td className={`${celula} font-semibold text-ink`}>{compras(l, null, "liquido", l.total, valor(l.total))}</td>
                      <td className={`${celula} text-ink-muted`}>{compras(l, null, undefined, l.notas, String(l.notas))}</td>
                      <td className={`${celula} text-ink-muted`}>{pct(l.percentual)}</td>
                    </tr>
                  ))}
                  <tr className="bg-surface-alt/60 font-semibold" data-categoria-compra="total">
                    <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 max-sm:text-xs">Total</th>
                    {p.meses.map((m) => <td key={m.mes} className={celula}>{compras(null, m.mes, "liquido", m.total, valor(m.total))}</td>)}
                    <td className={celula}>{compras(null, null, "liquido", p.total.valor, valor(p.total.valor))}</td>
                    <td className={celula}>{compras(null, null, undefined, p.total.notas, String(p.total.notas))}</td>
                    <td className={celula}>100,0%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
