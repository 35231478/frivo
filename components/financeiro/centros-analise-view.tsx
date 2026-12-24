"use client";

import { Fragment, useState } from "react";
import { Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_CENTROS, BASE_CENTROS, SUB_CENTROS, TITULO_CENTROS, URL_CENTROS, hrefCentros, seriesCentros,
  type AnaliseCentros, type ValoresLinha,
} from "@/lib/financeiro/centros-analise";
import { AJUDA_BASE, ROTULO_SITUACAO_VALOR, SITUACOES, type ValoresSituacao } from "@/lib/financeiro/analise-base";
import { SEM_CENTRO_ID } from "@/lib/financeiro/dre-centros";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrosParaUrl, SEM, type FiltroMontado } from "@/lib/relatorios/montador";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import { AbrirNivel, BotaoNiveis } from "@/components/relatorios/abrir-nivel";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { Dica } from "@/components/ui/dica";
import { VisoesCentros } from "@/components/financeiro/centros-lancamentos-view";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { CabecalhoRelatorio, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDaAnalise } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface CentrosAnaliseViewProps extends AnaliseCentros {
  periodo: PeriodoTela;
  base: Base;
  filtros: FiltroMontado[];
  comRateio: number;
}

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const valor = valorSemMoeda;

/**
 * Análise por centros de custo (lib/financeiro/centros-analise.ts), no visual dos relatórios: o período (o ano sem
 * escolha), a data, as pílulas, os totais, o gráfico do saldo mensal, a tabela por centro, que abre por categoria, com o
 * em aberto, o vencido e o baixado, e o saldo mês a mês.
 */
export function CentrosAnaliseView(p: CentrosAnaliseViewProps) {
  const mensal = useQuadroRelatorio({ titulo: "Saldo mês a mês" });
  const ir = useNavegarRelatorio(URL_CENTROS);
  const navegar = (m: Record<string, string | null>) => ir({ ...m, ...("f_centro" in m && { centro: null }), ...("f_categoria" in m && { categoria: null }) });
  const params = { base: p.base, filtros: filtrosParaUrl(p.filtros), ...paramsDoPeriodo(p.periodo) };
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) => setAbertos((a) => { const n = new Set(a); if (!n.delete(id)) n.add(id); return n; });
  const niveis = { algumAberto: abertos.size > 0, expandir: () => setAbertos(new Set(p.linhas.map((l) => l.id))), recolher: () => setAbertos(new Set()) };
  const quadro = useQuadroRelatorio({ titulo: TITULO_CENTROS, niveis });
  /** Os lançamentos de um centro de custo (sem ele, de todos), de uma categoria dele ou de um mês */
  const lancamentos = (l: { id: string } | null, o: { categoria?: string | null; mes?: string } = {}) => (tipo: "receitas" | "despesas" | null) =>
    hrefDaAnalise({ periodo: p.periodo, base: p.base, filtros: p.filtros, tipo, ...o, ...(l && { centro: l.id === SEM_CENTRO_ID ? null : l.id }) });
  const perda = p.linhas.some((l) => l.situacao.perda !== 0);
  const situacoes = SITUACOES.filter((k) => k !== "perda" || perda);
  const vazio = p.linhas.length === 0;
  const series = seriesCentros(p, p.filtros.find((f) => f.id === "centro")?.opcoes.map((o) => (o.valor === SEM ? SEM_CENTRO_ID : o.valor)));

  return (
    <div className="space-y-3" data-relatorio-centros>
      <CabecalhoRelatorio id="analise-centros" icone={<Target className="w-5 h-5 text-ink-muted" />} titulo={TITULO_CENTROS} sub={SUB_CENTROS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-centros>
        <VisoesCentros visao="resumo" navegar={navegar} />
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo={ROTULO_BASE[p.base]} dica={AJUDA_BASE[p.base]} />
        <FiltrarPeriodoPor base={p.base} padrao={BASE_CENTROS} navegar={navegar} />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefCentros(params, f)} /></div>
      </div>

      <FaixaPilulas filtros={p.filtros} navegar={navegar} />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-total-centros>
        {[
          { k: "receitas", rotulo: "Receitas", v: valorSemMoeda(p.total.receitas) },
          { k: "despesas", rotulo: "Despesas", v: valorSemMoeda(p.total.despesas) },
          { k: "saldo", rotulo: "Saldo", v: valorSemMoeda(p.total.saldo), neg: p.total.saldo < 0 },
          { k: "margem", rotulo: "Margem", v: pct(p.total.margem), neg: (p.total.margem ?? 0) < 0 },
        ].map((c) => (
          <div key={c.k} className="card px-4 py-3" data-total={c.k}>
            <p className="text-xs text-ink-muted">{c.rotulo}</p>
            <p className={cn("text-lg font-semibold tabular-nums text-ink", c.neg && "text-atrasado")}>{c.v}</p>
          </div>
        ))}
      </div>

      {vazio ? (
        <div className="card"><SemResultado periodo frase="Nenhuma conta com valor neste período." data-vazio /></div>
      ) : (
        <>
          <section className="card py-3" data-grafico-centros>
            <h2 className="px-3 pb-2 text-sm font-semibold text-ink">Saldo mensal por centro de custo</h2>
            <GraficoMensal meses={p.meses} series={series} tipo="linhas" titulo="Saldo mensal por centro de custo" />
          </section>

          <div {...quadro.cartao}>
            <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Por centro de custo
                <Dica rotulo="De onde vem cada valor" texto={AJUDA_CENTROS} />
              </h2>
              <span className="flex items-center gap-3">
                {p.comRateio > 0 && <span className="text-xs text-ink-muted" data-com-rateio>{p.comRateio} {p.comRateio === 1 ? "conta dividida" : "contas divididas"} pelo rateio</span>}
                <BotaoNiveis {...niveis} />
              </span>
            </div>
            {quadro.barra}
            <div {...quadro.rolagem}>
              <table className="min-w-full text-sm" data-tabela-centros>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[260px]">Centro de custo e categoria</th>
                    {["Receitas", "Despesas", "Saldo", "Margem", ...situacoes.map((k) => ROTULO_SITUACAO_VALOR[k])].map((t) => <th key={t} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{t}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <Fragment key={l.id}>
                      <tr className="hover:bg-surface-alt/40" data-centro={l.id}>
                        <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">
                          <AbrirNivel aberto={abertos.has(l.id)} nome={l.nome} aoAlternar={() => alternar(l.id)}>
                            {l.nome}{!l.ativo && <span className="ml-1.5 text-xs font-normal text-ink-muted">inativo</span>}
                          </AbrirNivel>
                        </th>
                        <Celulas v={l} situacoes={situacoes} href={lancamentos(l)} />
                      </tr>
                      {abertos.has(l.id) && l.categorias.map((c) => (
                        <tr key={c.id ?? c.nome} className="hover:bg-surface-alt/40" data-categoria-centro={c.nome}>
                          <th scope="row" className="sticky left-0 z-10 bg-white text-left pl-9 pr-3 py-2 font-normal text-ink-muted max-sm:text-xs">{c.nome}</th>
                          <Celulas v={c} situacoes={situacoes} href={lancamentos(l, { categoria: c.id })} />
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold" data-centro-total>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      <Celulas v={{ ...p.total, situacao: p.situacao }} situacoes={situacoes} href={lancamentos(null)} />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div {...mensal.cartao}>
            <h2 className="px-3 py-2 border-b border-surface-border text-sm font-semibold text-ink">Saldo mês a mês</h2>
            {mensal.barra}
            <div {...mensal.rolagem}>
              <table className="min-w-full text-sm" data-tabela-saldo-mensal>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 min-w-[11rem]">Centro de custo</th>
                    {p.meses.map((m) => <th key={m.mes} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{m.rotulo}</th>)}
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border" data-total-preso="">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <tr key={l.id} data-saldo-centro={l.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink sm:whitespace-nowrap">{l.nome}</th>
                      {l.saldoMes.map((v, i) => <td key={i} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", v < 0 && "text-atrasado")}><NumeroRegistros href={lancamentos(l, { mes: p.meses[i].mes })(null)} valor={v} texto={valor(v)} /></td>)}
                      <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border font-semibold", l.saldo < 0 && "text-atrasado")} data-total-preso=""><NumeroRegistros href={lancamentos(l)(null)} valor={l.saldo} texto={valor(l.saldo)} /></td>
                    </tr>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold">
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      {p.meses.map((m) => <td key={m.mes} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", m.saldo < 0 && "text-atrasado")}><NumeroRegistros href={lancamentos(null, { mes: m.mes })(null)} valor={m.saldo} texto={valor(m.saldo)} /></td>)}
                      <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", p.total.saldo < 0 && "text-atrasado")} data-total-preso=""><NumeroRegistros href={lancamentos(null)(null)} valor={p.total.saldo} texto={valor(p.total.saldo)} /></td>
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

function Celulas({ v, situacoes, href }: { v: ValoresLinha; situacoes: readonly (keyof ValoresSituacao)[]; href: (tipo: "receitas" | "despesas" | null) => string }) {
  const td = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
  return (
    <>
      <td className={td} data-valor="receitas"><NumeroRegistros href={href("receitas")} valor={v.receitas} texto={valor(v.receitas)} /></td>
      <td className={cn(td, "text-ink-muted")} data-valor="despesas"><NumeroRegistros href={href("despesas")} valor={v.despesas} texto={valorSemMoeda(-v.despesas || 0)} /></td>
      <td className={cn(td, "font-semibold", v.saldo < 0 && "text-atrasado")} data-valor="saldo"><NumeroRegistros href={href(null)} valor={v.saldo} texto={valor(v.saldo)} /></td>
      <td className={cn(td, (v.margem ?? 0) < 0 && "text-atrasado")} data-valor="margem">{pct(v.margem)}</td>
      {situacoes.map((k) => <td key={k} className={cn(td, "text-ink-muted")} data-valor={k}>{valor(v.situacao[k])}</td>)}
    </>
  );
}
