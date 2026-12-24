"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_IMPOSTOS_NOTAS, FEDERAIS, FILTROS_ISS, ROTULO_FILTRO_ISS, ROTULO_SITUACAO_NOTA, SITUACOES_NOTA, SUB_IMPOSTOS_NOTAS, TITULO_IMPOSTOS_NOTAS,
  URL_IMPOSTOS_NOTAS, dataBr, hrefImpostosNotas, rotuloNota, type FiltroIss, type LinhaImpostos, type SituacaoNota, type TotaisImpostos,
} from "@/lib/financeiro/impostos-notas";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { useMaisFiltrosCelular } from "@/components/relatorios/mais-filtros-celular";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { Dica } from "@/components/ui/dica";
import { SemResultado } from "@/components/ui/sem-dado";

export interface ImpostosNotasViewProps {
  periodo: PeriodoTela;
  filtro: FiltroIss | null;
  situacao: SituacaoNota;
  clientes: { id: string; nome: string }[];
  cliente: { id: string; nome: string } | null;
  linhas: LinhaImpostos[];
  /** A página da lista (lib/relatorios/pagina.ts): as linhas acima são só as dela; os totais são de todas */
  pagina?: { pagina: number; porPagina: number; total: number };
  total: TotaisImpostos;
}

const valor = valorSemMoeda;
const aliquota = (v: number | null) => (v == null ? "–" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`);
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/**
 * Impostos por nota fiscal (lib/financeiro/impostos-notas.ts): o período pela autorização (padrão: o mês), o filtro do
 * ISS e uma linha por NFS-e com o ISS e as retenções federais; o total de cada imposto no rodapé.
 */
export function ImpostosNotasView(p: ImpostosNotasViewProps) {
  const navegar = useNavegarRelatorio(URL_IMPOSTOS_NOTAS);
  const params = { iss: p.filtro, situacao: p.situacao, cliente: p.cliente?.id ?? null, ...paramsDoPeriodo(p.periodo) };
  const canceladas = p.situacao === "canceladas";
  const selectCls = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const t = p.total;

  const mais = useMaisFiltrosCelular(Number(!!p.filtro) + Number(canceladas) + Number(!!p.cliente));
  return (
    <div className="space-y-3" data-relatorio-impostos-notas>
      <CabecalhoRelatorio id="impostos-notas" titulo={TITULO_IMPOSTOS_NOTAS} sub={SUB_IMPOSTOS_NOTAS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-impostos-notas>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Autorização" dica="Pela data em que a prefeitura autorizou a nota." />
        {mais.botao}
        <div {...mais.campos}>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          ISS
          <select value={p.filtro ?? ""} onChange={(e) => navegar({ iss: e.target.value || null })} data-filtro-iss
            className="h-9 w-52 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
            <option value="">Todas as notas</option>
            {FILTROS_ISS.map((f) => <option key={f} value={f}>{ROTULO_FILTRO_ISS[f]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Situação da nota fiscal
          <select value={p.situacao} onChange={(e) => navegar({ situacao: e.target.value === "canceladas" ? "canceladas" : null, cliente: null })} data-filtro-situacao-nota
            className={cn(selectCls, "w-44")}>
            {SITUACOES_NOTA.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO_NOTA[s]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Cliente
          <select value={p.cliente?.id ?? ""} onChange={(e) => navegar({ cliente: e.target.value || null })} data-filtro-cliente
            className={cn(selectCls, "w-72 max-w-full")}>
            <option value="">Todos os clientes</option>
            {p.clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        </div>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefImpostosNotas(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-impostos-notas>
        <CartaoResumo rotulo={canceladas ? "Notas canceladas" : "Notas autorizadas"} valor={String(t.notas)} sub={`${valorSemMoeda(t.valorServicos)} em serviços`} data-cartao-impostos="notas" />
        <CartaoResumo rotulo={canceladas ? "ISS das notas canceladas" : "ISS a recolher"} valor={valorSemMoeda(t.issRecolher)} forte data-cartao-impostos="iss-recolher" />
        <CartaoResumo rotulo="ISS retido pelo tomador" valor={valorSemMoeda(t.issRetido)} data-cartao-impostos="iss-retido" />
        <CartaoResumo rotulo="Retenções federais" valor={valorSemMoeda(t.totalFederais)} sub="PIS, COFINS, IRRF, CSLL e INSS" data-cartao-impostos="federais" />
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase={canceladas ? "Nenhuma nota cancelada no período." : "Nenhuma nota autorizada no período."} data-vazio /></div>
      ) : (
        <div className="card overflow-hidden" data-tabela-impostos-notas>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Notas
              <Dica rotulo="Como cada imposto é calculado" texto={AJUDA_IMPOSTOS_NOTAS} />
            </h2>
            <span className="text-xs text-ink-muted">{t.notas} {t.notas === 1 ? "nota" : "notas"}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[230px]">Nota</th>
                  <th className={th}>Serviços</th>
                  <th className={th}>Base</th>
                  <th className={th}>ISS</th>
                  {FEDERAIS.map((d) => <th key={d.chave} className={th}>{d.rotulo}</th>)}
                  <th className={th}>Total retido</th>
                  <th className={th}>Líquido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.id} className="hover:bg-surface-alt/40" data-nota-impostos={l.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                      <Link href={`/financeiro/notas-fiscais?q=${encodeURIComponent(l.numero ?? "")}&periodo=todos`} className="font-medium text-ink hover:text-acento hover:underline" data-abrir-nota>
                        {rotuloNota(l.numero)}
                      </Link>
                      <span title={[dataBr(l.dia), l.cliente, l.fatura?.rotulo].filter(Boolean).join(" · ")} className="block text-xs text-ink-muted max-w-[8.5rem] sm:max-w-[16rem] [overflow-wrap:anywhere] sm:truncate">
                        {dataBr(l.dia)} · {l.cliente}
                        {l.fatura && <> · <Link href={`/financeiro/faturas/${l.fatura.id}`} className="hover:text-acento hover:underline">{l.fatura.rotulo}</Link></>}
                      </span>
                    </th>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.valorServicos)}</td>
                    <td className={cn(celula, "text-ink")}>{valor(l.base)}</td>
                    <td className={cn(celula, "text-ink")}>
                      {valor(l.iss)}
                      <span className="block text-[11px] text-ink-muted">{aliquota(l.aliquotaIss)}{l.issRetido ? " · retido" : ""}</span>
                    </td>
                    {FEDERAIS.map((d) => <td key={d.chave} className={cn(celula, "text-ink-muted")}>{valor(l.federais[d.chave])}</td>)}
                    <td className={cn(celula, "text-ink")}>{valor(l.totalRetido)}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(l.liquido)}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-nota-impostos="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula}>{valor(t.valorServicos)}</td>
                  <td className={celula}>{valor(t.base)}</td>
                  <td className={celula}>{valor(t.iss)}</td>
                  {FEDERAIS.map((d) => <td key={d.chave} className={celula}>{valor(t.federais[d.chave])}</td>)}
                  <td className={celula}>{valor(t.totalRetido)}</td>
                  <td className={celula}>{valor(t.liquido)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {p.pagina && <PaginacaoRelatorio {...p.pagina} rotulo="notas" />}
        </div>
      )}
    </div>
  );
}
