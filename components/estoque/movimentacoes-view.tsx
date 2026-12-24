"use client";

import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { LABEL_ORIGEM_EXTRATO, LABEL_TIPO_EXTRATO, type OrigemExtrato, type TipoExtrato } from "@/lib/estoque/regras";
import {
  ORIGENS_MOV, SUB_MOVIMENTACOES, TIPOS_MOV, TITULO_MOVIMENTACOES, URL_MOVIMENTACOES, dataHoraBr, hrefMovimentacoes, origemDaLinha,
  type LinhaMovimentacao, type resumoMovimentacoes,
} from "@/lib/estoque/relatorios-estoque";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";

export interface MovimentacoesViewProps {
  periodo: PeriodoTela;
  tipo: TipoExtrato | null;
  origem: OrigemExtrato | null;
  linhas: LinhaMovimentacao[];
  total: number;
  pagina: number;
  porPagina: number;
  resumo: ReturnType<typeof resumoMovimentacoes>;
  comCusto: boolean;
}

const qtd = (v: number) => `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";
const thE = "text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Movimentações de estoque (lib/estoque/relatorios-estoque.ts): o razão de todos os produtos no período (padrão: o mês) */
export function MovimentacoesView(p: MovimentacoesViewProps) {
  const navegar = useNavegarRelatorio(URL_MOVIMENTACOES);
  const params = { ...paramsDoPeriodo(p.periodo), tipo: p.tipo, origem: p.origem };
  // Trocar um filtro volta à primeira página
  const filtrar = (m: Record<string, string | null>) => navegar({ ...m, pagina: null });

  return (
    <div className="space-y-3" data-relatorio-movimentacoes>
      <CabecalhoRelatorio id="movimentacoes-estoque" icone={<ArrowLeftRight className="w-5 h-5 text-ink-muted" />} titulo={TITULO_MOVIMENTACOES} sub={SUB_MOVIMENTACOES} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-movimentacoes>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={(m) => filtrar(m)} permitirTodos dica="Pela data de cada movimento." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Tipo
          <select className="h-9 w-40 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" value={p.tipo ?? ""} onChange={(e) => filtrar({ tipo: e.target.value || null })} data-filtro-tipo>
            <option value="">Todos os tipos</option>
            {TIPOS_MOV.map((t) => <option key={t} value={t}>{LABEL_TIPO_EXTRATO[t]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Origem
          <select className="h-9 w-44 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" value={p.origem ?? ""} onChange={(e) => filtrar({ origem: e.target.value || null })} data-filtro-origem>
            <option value="">Todas as origens</option>
            {ORIGENS_MOV.map((o) => <option key={o} value={o}>{LABEL_ORIGEM_EXTRATO[o]}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefMovimentacoes(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6" data-resumo-movimentacoes>
        {p.resumo.map((r) => (
          <CartaoResumo key={r.tipo} rotulo={r.rotulo} valor={String(r.movimentos)}
            sub={p.comCusto && r.valor ? valorSemMoeda(r.valor) : r.movimentos === 1 ? "movimento" : "movimentos"}
            ativo={p.tipo === r.tipo} onClick={() => filtrar({ tipo: p.tipo === r.tipo ? null : r.tipo })} data-cartao-movimentacoes={r.tipo} />
        ))}
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhuma movimentação no período." data-vazio /></div>
      ) : (
        <section className="card overflow-hidden" data-tabela-movimentacoes>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[15rem]">Produto</th>
                  <th className={thE}>Data</th>
                  <th className={thE}>Tipo</th>
                  <th className={thE}>Origem</th>
                  <th className={th}>Quantidade</th>
                  <th className={th}>Saldo depois</th>
                  {p.comCusto && <th className={th}>Custo unitário</th>}
                  {p.comCusto && <th className={th}>Valor</th>}
                  <th className={thE}>Usuário</th>
                  <th className={thE}>Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.id} className="hover:bg-surface-alt/40" data-movimentacao={l.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal">
                      <Link href={`/estoque/${l.produtoId}`} title={l.produto} className="block font-medium text-ink hover:underline truncate max-w-[9rem] sm:max-w-[18rem] max-sm:text-xs">{l.produto}</Link>
                    </th>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted tabular-nums">{dataHoraBr(l.data)}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink">{LABEL_TIPO_EXTRATO[l.tipo]}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{origemDaLinha(l)}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{l.locais ? l.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) : qtd(l.quantidade)} <span className="text-xs font-normal text-ink-muted">{l.unidade}</span></td>
                    <td className={cn(celula, "text-ink-muted")}>{l.saldoApos.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</td>
                    {p.comCusto && <td className={cn(celula, "text-ink-muted")}>{l.custoUnitario == null ? "–" : valorSemMoeda(l.custoUnitario)}</td>}
                    {p.comCusto && <td className={cn(celula, "text-ink-muted")}>{l.valor == null ? "–" : valorSemMoeda(l.valor)}</td>}
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.usuario ?? "–"}</td>
                    <td className="px-3 py-2 border-l border-surface-border text-ink-muted"><span className="block truncate max-w-[22rem]" title={l.observacao ?? undefined}>{l.observacao ?? "–"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2 border-t border-surface-border">
            <Paginacao total={p.total} pagina={p.pagina} porPagina={p.porPagina} rotulo="movimentações" onNavegar={(m) => navegar(m)} />
          </div>
        </section>
      )}
    </div>
  );
}
