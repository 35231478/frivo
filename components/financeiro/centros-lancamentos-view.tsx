"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ListTree } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { URL_CENTROS } from "@/lib/financeiro/centros-analise";
import {
  AJUDA_LANCAMENTOS_CENTROS, ROTULO_TIPO_LANCAMENTO, SEM_CATEGORIA, SEM_CENTRO, SUB_LANCAMENTOS_CENTROS, TIPOS_LANCAMENTO, TITULO_LANCAMENTOS_CENTROS,
  dataBrLancamento, hrefLancamentosCentros, type LancamentosCentros,
} from "@/lib/financeiro/centros-lancamentos";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { Dica } from "@/components/ui/dica";
import { SemResultado } from "@/components/ui/sem-dado";

/** A troca entre o resumo da Análise por centros de custo e a lista dos lançamentos (o período e o centro ficam) */
export function VisoesCentros({ visao, navegar }: { visao: "resumo" | "lancamentos"; navegar: (m: Record<string, string | null>) => void }) {
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="O que ver" data-visao-centros>
      {(["resumo", "lancamentos"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={visao === v} data-visao={v}
          onClick={() => navegar({ visao: v === "resumo" ? null : v, categoria: null, tipo: null, pagina: null })}
          className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors whitespace-nowrap", visao === v ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
          {v === "resumo" ? "Resumo" : "Lançamentos"}
        </button>
      ))}
    </div>
  );
}

export interface CentrosLancamentosViewProps extends Omit<LancamentosCentros, "linhas"> {
  periodo: PeriodoTela;
  linhas: LancamentosCentros["linhas"];
  linhasTotal: number;
  pagina: number;
  porPagina: number;
}

const valor = (v: number) => (v ? valorSemMoeda(v) : "–");
const select = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
const td = "px-3 py-2 border-l border-surface-border whitespace-nowrap";
const tdNum = cn(td, "text-right tabular-nums");
const th = "font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Lançamentos por categoria e centro de custo (lib/financeiro/centros-lancamentos.ts) */
export function CentrosLancamentosView(p: CentrosLancamentosViewProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const per = { mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null };
  const params = { ...per, centro: p.filtros.centro?.id ?? null, categoria: p.filtros.categoria?.id ?? null, tipo: p.filtros.tipo };
  const navegar = (m: Record<string, string | null>, manterPagina = false) => {
    const q = new URLSearchParams(sp.toString());
    if (!["mes", "de", "ate", "periodo"].some((k) => q.get(k)) && per.periodo) q.set("periodo", per.periodo);
    if (!manterPagina) q.delete("pagina");
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`${URL_CENTROS}${s ? `?${s}` : ""}`);
  };
  const t = p.total;

  return (
    <div className="space-y-3" data-relatorio-centros-lancamentos>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><ListTree className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <h1 className="page-title">{TITULO_LANCAMENTOS_CENTROS}</h1>
            <p className="text-sm text-ink-muted">{SUB_LANCAMENTOS_CENTROS}</p>
          </div>
        </div>
        <Link href={URL_RELATORIOS} className={botao} data-voltar-relatorios><ArrowLeft className="w-4 h-4" /> Relatórios</Link>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-centros>
        <VisoesCentros visao="lancamentos" navegar={navegar} />
        <BarraPeriodo periodo={p.periodo} navegar={navegar} rotulo="Competência" dica="As contas pela competência, como a DRE." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Centro de custo
          <select className={cn(select, "w-52 max-w-full")} value={p.filtros.centro?.id ?? ""} onChange={(e) => navegar({ centro: e.target.value || null, categoria: null })} data-filtro-centro>
            <option value="">Todos os centros</option>
            {p.centros.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Categoria
          <select className={cn(select, "w-52 max-w-full")} value={p.filtros.categoria?.id ?? ""} onChange={(e) => navegar({ categoria: e.target.value || null })} data-filtro-categoria>
            <option value="">Todas as categorias</option>
            {p.categorias.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Tipo
          <select className={cn(select, "w-48")} value={p.filtros.tipo ?? ""} onChange={(e) => navegar({ tipo: e.target.value || null })} data-filtro-tipo>
            <option value="">Receitas e despesas</option>
            {TIPOS_LANCAMENTO.map((x) => <option key={x} value={x}>{ROTULO_TIPO_LANCAMENTO[x]}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefLancamentosCentros(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-total-lancamentos>
        {[
          { k: "receitas", rotulo: "Receitas", v: valorSemMoeda(t.receitas) },
          { k: "despesas", rotulo: "Despesas", v: valorSemMoeda(t.despesas) },
          { k: "saldo", rotulo: "Saldo", v: valorSemMoeda(t.saldo), neg: t.saldo < 0 },
          { k: "lancamentos", rotulo: "Lançamentos", v: String(t.lancamentos), sub: t.rateados ? `${t.rateados} ${t.rateados === 1 ? "parte" : "partes"} de rateio` : undefined },
        ].map((c) => (
          <div key={c.k} className="card px-4 py-3" data-total={c.k}>
            <p className="text-xs text-ink-muted">{c.rotulo}</p>
            <p className={cn("text-lg font-semibold tabular-nums text-ink", c.neg && "text-atrasado")}>{c.v}</p>
            {c.sub && <p className="text-xs text-ink-muted">{c.sub}</p>}
          </div>
        ))}
      </div>

      {p.linhasTotal === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhum lançamento neste período." data-vazio /></div>
      ) : (
        <>
          <section className="card overflow-hidden" data-grupos-lancamentos>
            <h2 className="px-3 py-2 border-b border-surface-border text-sm font-semibold text-ink">Por centro e categoria</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 min-w-[10rem]">Centro de custo</th>
                    <th className={cn(th, "text-left")}>Categoria</th>
                    {["Lançamentos", "Receitas", "Despesas", "Saldo"].map((x) => <th key={x} className={cn(th, "text-right")}>{x}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.grupos.map((g) => (
                    <tr key={`${g.centroId}|${g.categoriaId}`} className="hover:bg-surface-alt/40" data-grupo-lancamentos>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink whitespace-nowrap">{g.centro}</th>
                      <td className={cn(td, "text-ink-muted")}>
                        <button type="button" className="text-left hover:text-acento hover:underline"
                          onClick={() => navegar({ centro: g.centroId ?? SEM_CENTRO, categoria: g.categoriaId ?? SEM_CATEGORIA })}>{g.categoria}</button>
                      </td>
                      <td className={cn(tdNum, "text-ink-muted")}>{g.lancamentos}</td>
                      <td className={tdNum}>{valor(g.receitas)}</td>
                      <td className={cn(tdNum, "text-ink-muted")}>{g.despesas ? valorSemMoeda(-g.despesas) : "–"}</td>
                      <td className={cn(tdNum, "font-semibold", g.saldo < 0 && "text-atrasado")}>{valor(g.saldo)}</td>
                    </tr>
                  ))}
                  {p.grupos.length > 1 && (
                    <tr className="bg-surface-alt/60 font-semibold" data-grupo-lancamentos="total">
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2">Total</th>
                      <td className={td} />
                      <td className={tdNum}>{t.lancamentos}</td>
                      <td className={tdNum}>{valor(t.receitas)}</td>
                      <td className={tdNum}>{t.despesas ? valorSemMoeda(-t.despesas) : "–"}</td>
                      <td className={cn(tdNum, t.saldo < 0 && "text-atrasado")}>{valor(t.saldo)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card overflow-hidden" data-tabela-lancamentos-centros>
            <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Lançamentos
                <Dica rotulo="De onde vem cada linha" texto={AJUDA_LANCAMENTOS_CENTROS} />
              </h2>
              <span className="text-xs text-ink-muted">{p.linhasTotal} {p.linhasTotal === 1 ? "lançamento" : "lançamentos"}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[260px]">Lançamento</th>
                    <th className={cn(th, "text-left")}>Competência</th>
                    <th className={cn(th, "text-left")}>Categoria</th>
                    <th className={cn(th, "text-left")}>Centro de custo</th>
                    <th className={cn(th, "text-right")}>Valor da conta</th>
                    <th className={cn(th, "text-right")}>Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((l) => (
                    <tr key={l.chave} className="hover:bg-surface-alt/40" data-lancamento-centro>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                        {l.href ? <Link href={l.href} className="font-medium text-ink hover:text-acento hover:underline">{l.descricao}</Link> : <span className="font-medium text-ink">{l.descricao}</span>}
                        {l.nome && <span className="block text-xs text-ink-muted truncate max-w-[18rem]">{l.nome}</span>}
                      </th>
                      <td className={cn(td, "tabular-nums text-ink-muted")}>{dataBrLancamento(l.dia)}</td>
                      <td className={cn(td, "text-ink-muted")}>{l.categoria}</td>
                      <td className={cn(td, "text-ink-muted")}>{l.centro}</td>
                      <td className={cn(tdNum, "text-ink-muted")} data-valor-conta>{l.rateado ? valorSemMoeda(l.valorConta) : "–"}</td>
                      <td className={cn(tdNum, "font-medium", l.tipo === "SAIDA" ? "text-ink-muted" : "text-ink")}>{valorSemMoeda(l.tipo === "ENTRADA" ? l.valor : -l.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginacao total={p.linhasTotal} pagina={p.pagina} porPagina={p.porPagina} rotulo="lançamentos" onNavegar={(m) => navegar(m, true)} />
          </section>
        </>
      )}
    </div>
  );
}
