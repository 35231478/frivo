"use client";

import Link from "next/link";
import { SalvarPersonalizado } from "@/components/financeiro/relatorios-personalizados";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  AJUDA_CENTROS, SUB_CENTROS, TITULO_CENTROS, hrefCentros, seriesCentros,
  type AnaliseCentros, type LinhaCentro, type MesCentros, type ValoresCentro,
} from "@/lib/financeiro/centros-analise";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { GraficoMensal } from "@/components/relatorios/grafico-mensal";
import { Dica } from "@/components/ui/dica";
import { VisoesCentros } from "@/components/financeiro/centros-lancamentos-view";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";

export interface CentrosAnaliseViewProps {
  periodo: PeriodoTela;
  linhas: LinhaCentro[];
  total: ValoresCentro;
  meses: MesCentros[];
  centro: AnaliseCentros["centro"];
  opcoes: AnaliseCentros["opcoes"];
  comRateio: number;
}

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const valor = (v: number) => (v ? valorSemMoeda(v) : "–");

/**
 * Análise por centros de custo (lib/financeiro/centros-analise.ts), no visual dos relatórios: o período (o ano sem
 * escolha), o centro, os totais, o gráfico do saldo mensal de cada centro, a tabela por centro e o saldo mês a mês.
 */
export function CentrosAnaliseView(p: CentrosAnaliseViewProps) {
  const quadro = useQuadroRelatorio({ titulo: TITULO_CENTROS });
  const mensal = useQuadroRelatorio({ titulo: "Saldo mês a mês" });
  const router = useRouter();
  const sp = useSearchParams();
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const params = {
    centro: p.centro?.id ?? null,
    mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null,
  };
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    if (!["mes", "de", "ate", "periodo"].some((k) => q.get(k)) && params.periodo) q.set("periodo", params.periodo);
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`${hrefCentros()}${s ? `?${s}` : ""}`);
  };
  const vazio = p.linhas.length === 0;
  const series = seriesCentros({ linhas: p.linhas, total: p.total, meses: p.meses, centro: p.centro, opcoes: p.opcoes });

  return (
    <div className="space-y-3" data-relatorio-centros>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Target className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <h1 className="page-title">{TITULO_CENTROS}</h1>
            <p className="text-sm text-ink-muted">{SUB_CENTROS}</p>
          </div>
        </div>
        <div className="flex items-center gap-2"><SalvarPersonalizado nome={TITULO_CENTROS} /><Link href={URL_RELATORIOS} className={botao} data-voltar-relatorios><ArrowLeft className="w-4 h-4" /> Relatórios</Link></div>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-centros>
        <VisoesCentros visao="resumo" navegar={navegar} />
        <BarraPeriodo periodo={p.periodo} navegar={navegar} rotulo="Competência" dica="As contas pela competência, como a DRE." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Centro de custo
          <select className="h-9 min-w-[14rem] rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" value={p.centro?.id ?? ""} onChange={(e) => navegar({ centro: e.target.value || null })} data-filtro-centro>
            <option value="">Todos os centros</option>
            {p.opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefCentros(params, f)} /></div>
      </div>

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
              {p.comRateio > 0 && <p className="text-xs text-ink-muted" data-com-rateio>{p.comRateio} {p.comRateio === 1 ? "conta dividida" : "contas divididas"} pelo rateio</p>}
            </div>
            {quadro.barra}
            <div {...quadro.rolagem}>
              <table className="min-w-full text-sm" data-tabela-centros>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 min-w-[11rem] sm:min-w-[260px]">Centro de custo</th>
                    {["Receitas", "Despesas", "Saldo", "Margem"].map((t) => <th key={t} className="text-right font-semibold px-3 py-2 border-l border-surface-border">{t}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <tr key={l.id} className="hover:bg-surface-alt/40" data-centro={l.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink">
                        <button type="button" className="text-left hover:text-acento hover:underline" onClick={() => navegar({ centro: p.centro ? null : l.id })} data-escolher-centro>{l.nome}</button>
                        {!l.ativo && <span className="ml-1.5 text-xs font-normal text-ink-muted">inativo</span>}
                      </th>
                      <Celulas v={l} />
                    </tr>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold" data-centro-total>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      <Celulas v={p.total} />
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
                      {l.saldoMes.map((v, i) => <td key={i} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", v < 0 && "text-atrasado")}>{valor(v)}</td>)}
                      <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border font-semibold", l.saldo < 0 && "text-atrasado")} data-total-preso="">{valor(l.saldo)}</td>
                    </tr>
                  ))}
                  {p.linhas.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold">
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      {p.meses.map((m) => <td key={m.mes} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", m.saldo < 0 && "text-atrasado")}>{valor(m.saldo)}</td>)}
                      <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", p.total.saldo < 0 && "text-atrasado")} data-total-preso="">{valor(p.total.saldo)}</td>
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

function Celulas({ v }: { v: ValoresCentro }) {
  const td = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
  return (
    <>
      <td className={td} data-valor="receitas">{valor(v.receitas)}</td>
      <td className={cn(td, "text-ink-muted")} data-valor="despesas">{v.despesas ? valorSemMoeda(-v.despesas) : "–"}</td>
      <td className={cn(td, "font-semibold", v.saldo < 0 && "text-atrasado")} data-valor="saldo">{valor(v.saldo)}</td>
      <td className={cn(td, (v.margem ?? 0) < 0 && "text-atrasado")} data-valor="margem">{pct(v.margem)}</td>
    </>
  );
}
