"use client";

import { LinkSePode } from "@/components/ui/link-se-pode";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { dataBr } from "@/lib/financeiro/vendas-relatorios";
import {
  AJUDA_SITUACAO, ROTULO_SITUACAO, SITUACOES_VENDA, SUB_RELACAO_VENDAS, TITULO_RELACAO_VENDAS, URL_RELACAO_VENDAS, hrefRelacaoVendas,
  type LinhaRelacaoVenda, type SituacaoVenda, type TotaisVendas,
} from "@/lib/financeiro/vendas-detalhe";
import { seriesDoGrafico } from "@/lib/relatorios/grafico-mensal";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { SemResultado } from "@/components/ui/sem-dado";

export interface RelacaoVendasViewProps {
  periodo: PeriodoTela;
  situacao: SituacaoVenda | null;
  vendedor: string | null;
  vendedores: { id: string; nome: string }[];
  linhas: LinhaRelacaoVenda[];
  linhasTotal: number;
  pagina: number;
  porPagina: number;
  total: TotaisVendas;
  meses: { mes: string; rotulo: string; vendas: number; valor: number }[];
  porSituacao: Record<SituacaoVenda, { vendas: number; valor: number }>;
}

const valor = valorSemMoeda;
// As 14 colunas cabem em 1440 sem rolar para o lado: a coluna Cliente fica com o que sobra
const celula = "!px-1.5 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold !px-1.5 py-2 border-l border-surface-border whitespace-nowrap";
const thE = "text-left font-semibold !px-1.5 py-2 border-l border-surface-border whitespace-nowrap";
const CLIENTE = "sticky left-0 z-10 text-left px-3 py-2 max-sm:w-40 sm:w-full sm:max-w-0 sm:min-w-[160px]";
const selectCls = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
const SELO: Record<SituacaoVenda, string> = {
  recebida: "bg-surface-alt text-ink-muted", aberto: "bg-primary-50 text-primary-700", vencida: "bg-atrasado-claro text-atrasado", perda: "bg-surface-alt text-ink-subtle",
};

/** Relação de vendas (lib/financeiro/vendas-detalhe.ts): cada venda do período (padrão: o ano), o total por mês e a situação */
export function RelacaoVendasView(p: RelacaoVendasViewProps) {
  const navegar = useNavegarRelatorio(URL_RELACAO_VENDAS);
  const params = { ...paramsDoPeriodo(p.periodo), situacao: p.situacao, vendedor: p.vendedor };
  const filtrar = (m: Record<string, string | null>) => navegar({ ...m, pagina: null });
  const series = seriesDoGrafico([{ id: "vendas", nome: "Valor vendido", valores: p.meses.map((m) => m.valor) }], "Outros");
  const situacoes = SITUACOES_VENDA.filter((s) => s !== "perda" || p.porSituacao.perda.vendas > 0);

  return (
    <div className="space-y-3" data-relatorio-relacao-vendas>
      <CabecalhoRelatorio id="vendas-relacao" titulo={TITULO_RELACAO_VENDAS} sub={SUB_RELACAO_VENDAS}
        acoes={<ExportarRelatorio href={(f) => hrefRelacaoVendas(params, f)} />} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-relacao-vendas>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={(m) => filtrar(m)} permitirTodos rotulo="Competência" dica="Pela competência da venda, como na DRE." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Vendedor
          <select className={cn(selectCls, "w-52")} value={p.vendedor ?? ""} onChange={(e) => filtrar({ vendedor: e.target.value || null })} data-filtro-vendedor>
            <option value="">Todos os vendedores</option>
            {p.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            <option value="sem">Sem vendedor</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Situação
          <select className={cn(selectCls, "w-40")} value={p.situacao ?? ""} onChange={(e) => filtrar({ situacao: e.target.value || null })} data-filtro-situacao>
            <option value="">Todas</option>
            {SITUACOES_VENDA.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
          </select>
        </label>
      </div>

      <div className={cn("grid gap-3 grid-cols-2", situacoes.length === 4 ? "md:grid-cols-5" : "md:grid-cols-4")} data-resumo-relacao-vendas>
        <CartaoResumo rotulo="Valor vendido" valor={valorSemMoeda(p.total.valor)} forte
          sub={`${p.total.vendas} ${p.total.vendas === 1 ? "venda" : "vendas"}`} data-cartao-relacao="valor" />
        {situacoes.map((s) => (
          <CartaoResumo key={s} rotulo={s === "aberto" ? "Em aberto, a vencer" : `${ROTULO_SITUACAO[s]}s`} valor={valorSemMoeda(p.porSituacao[s].valor)}
            sub={`${p.porSituacao[s].vendas} ${p.porSituacao[s].vendas === 1 ? "venda" : "vendas"}`}
            ativo={p.situacao === s} onClick={() => filtrar({ situacao: p.situacao === s ? null : s })} data-cartao-relacao={s} />
        ))}
      </div>

      {p.total.vendas > 0 && (
        <section className="card p-4" data-grafico-relacao-vendas>
          <h2 className="text-sm font-semibold text-ink mb-2">Total por mês</h2>
          <GraficoMensal meses={p.meses} series={series} tipo="empilhadas" titulo="Valor vendido por mês" />
        </section>
      )}

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhuma venda no período." data-vazio /></div>
      ) : (
        <section className="card overflow-hidden" data-tabela-relacao-vendas>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Vendas
              <Dica rotulo="Recebido, em aberto e vencido" texto={AJUDA_SITUACAO} />
            </h2>
            <span className="text-xs text-ink-muted">{p.linhasTotal} {p.linhasTotal === 1 ? "venda" : "vendas"}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className={cn(CLIENTE, "bg-surface-alt font-semibold")}>Cliente</th>
                  <th className={thE}>Data</th>
                  <th className={thE}>Origem</th>
                  <th className={thE}>Nota fiscal</th>
                  <th className={thE}>Situação da nota</th>
                  <th className={thE}>Negociação</th>
                  <th className={thE}>Vendedor</th>
                  <th className={th}>Valor bruto</th>
                  <th className={th}>Desconto</th>
                  <th className={th}>Valor líquido</th>
                  <th className={th}>Recebido</th>
                  <th className={th}>Em aberto</th>
                  <th className={th}>Vencido</th>
                  <th className={thE}>Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.contaId} className="hover:bg-surface-alt/40" data-venda={l.contaId}>
                    <th scope="row" className={cn(CLIENTE, "bg-white font-normal max-sm:text-xs")}>
                      <span className="block font-medium text-ink">{l.cliente}</span>
                      <LinkSePode href={l.href} title={l.descricao} className="block text-xs text-ink-muted hover:text-acento hover:underline max-w-[9rem] sm:!max-w-full [overflow-wrap:anywhere] sm:truncate">{l.descricao}</LinkSePode>
                    </th>
                    <td className="!px-1.5 py-2 border-l border-surface-border tabular-nums whitespace-nowrap text-ink-muted">{dataBr(l.dia)}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.origem}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border tabular-nums whitespace-nowrap text-ink-muted">{l.nota || "–"}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.notaSituacao || "–"}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.negociacao}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.vendedor}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.bruto)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.desconto)}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(l.valor)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.recebido)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.aberto)}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{valor(l.vencido)}</td>
                    <td className="!px-1.5 py-2 border-l border-surface-border whitespace-nowrap">
                      <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-medium", SELO[l.situacao])} data-situacao={l.situacao}>{ROTULO_SITUACAO[l.situacao]}</span>
                    </td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-venda="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className="border-l border-surface-border" colSpan={6} />
                  <td className={celula}>{valor(p.total.bruto)}</td>
                  <td className={celula}>{valor(p.total.desconto)}</td>
                  <td className={celula}>{valor(p.total.valor)}</td>
                  <td className={celula}>{valor(p.total.recebido)}</td>
                  <td className={celula}>{valor(p.total.aberto)}</td>
                  <td className={cn(celula, p.total.vencido ? "text-atrasado" : "")}>{valor(p.total.vencido)}</td>
                  <td className="border-l border-surface-border" />
                </tr>
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 empty:hidden"><Paginacao total={p.linhasTotal} pagina={p.pagina} porPagina={p.porPagina} rotulo="vendas" onNavegar={(m) => navegar(m)} /></div>
        </section>
      )}
    </div>
  );
}
