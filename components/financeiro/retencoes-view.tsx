"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Filter, Percent, Sheet } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  CHAVES_RETENCAO, MESES_RETENCOES, ROTULO_RETENCAO, hrefExportarRetencoes, hrefRetencoes, rotuloLancamento, valorDoImposto,
  type LinhaResumo, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";

const AJUDA = "O que os clientes retiveram nas faturas e nas receitas avulsas da Nova receita (ISS retido, IR, PIS, COFINS, CSLL e INSS), pela competência da conta a receber, a mesma data da DRE. Use para conferir as guias com o contador. Na DRE, essas retenções aparecem em Deduções da receita.";
const dataBR = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const v = (n: number) => (n ? valorSemMoeda(n) : "–");

/**
 * Retenções na fonte (lib/financeiro/relatorio-retencoes): ano e mês (valem no "Filtrar relatório"), o Excel com as
 * três abas, e três tabelas: por mês, por cliente e as faturas (cada uma abre a fatura; a receita avulsa abre a conta a receber).
 */
export function RetencoesView({ relatorio: r, anos }: { relatorio: RelatorioRetencoes; anos: number[] }) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState({ ano: r.ano, mes: r.mes ?? 0 });
  const mudouFiltro = rascunho.ano !== r.ano || rascunho.mes !== (r.mes ?? 0);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const periodo = r.mes ? `${MESES_RETENCOES[r.mes - 1]} de ${r.ano}` : String(r.ano);
  const th = "px-3 py-2 text-right font-medium whitespace-nowrap";
  const td = "px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
  const cabImpostos = CHAVES_RETENCAO.map((k) => <th key={k} className={th}>{ROTULO_RETENCAO[k]}</th>);
  const celulas = (l: LinhaResumo) => (
    <>
      <td className={td}>{v(l.base)}</td>
      {CHAVES_RETENCAO.map((k) => <td key={k} className={td} data-imposto={k}>{v(l.valores[k])}</td>)}
      <td className={cn(td, "font-semibold")} data-total-retido>{v(l.total)}</td>
    </>
  );
  // `comContagem`: a tabela tem a coluna de quantos lançamentos (Por cliente): o total dela vem antes dos valores
  const linhaTotal = (rotulo: string, colunasAntes: number, comContagem = false) => (
    <tr className="border-t-2 border-surface-border bg-surface-alt/60 font-semibold" data-linha-total>
      <td className="px-3 py-2" colSpan={colunasAntes}>{rotulo}</td>
      {comContagem && <td className={td} data-total-lancamentos>{r.totais.faturas}</td>}
      {celulas(r.totais)}
    </tr>
  );

  return (
    <div className="space-y-3" data-relatorio-retencoes>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Percent className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <h1 className="page-title flex items-center gap-2">Retenções na fonte <Dica texto={AJUDA} /></h1>
            <p className="text-sm text-ink-muted">Por mês, imposto e cliente, pela competência da conta a receber.</p>
          </div>
        </div>
        <Link href={URL_RELATORIOS} className={botao} data-voltar-relatorios><ArrowLeft className="w-4 h-4" /> Relatórios</Link>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-retencoes>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Ano
          <select value={rascunho.ano} onChange={(e) => setRascunho((x) => ({ ...x, ano: Number(e.target.value) }))} className={campo} data-filtro-ano>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Mês
          <select value={rascunho.mes} onChange={(e) => setRascunho((x) => ({ ...x, mes: Number(e.target.value) }))} className={cn(campo, "min-w-36")} data-filtro-mes>
            <option value={0}>Ano todo</option>
            {MESES_RETENCOES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <Button onClick={() => router.push(hrefRetencoes({ ano: rascunho.ano, mes: rascunho.mes || null }))} variant={mudouFiltro ? "primary" : "secondary"} data-filtrar-relatorio>
          <Filter className="w-4 h-4" /> Filtrar relatório
        </Button>
        <a href={hrefExportarRetencoes({ ano: r.ano, mes: r.mes })} download className={cn(botao, "sm:ml-auto")} data-exportar-retencoes>
          <Sheet className="w-4 h-4" /> Exportar Excel
        </a>
      </div>

      <div className="grid gap-3 sm:grid-cols-3" data-cards-retencoes>
        <div className="card px-4 py-3">
          <p className="text-xs text-ink-muted">Total retido em {periodo}</p>
          <p className="text-xl font-semibold tabular-nums" data-card-total>{formatarMoeda(r.totais.total)}</p>
        </div>
        <div className="card px-4 py-3">
          <p className="text-xs text-ink-muted">Valor das notas com retenção</p>
          <p className="text-xl font-semibold tabular-nums" data-card-base>{formatarMoeda(r.totais.base)}</p>
        </div>
        <div className="card px-4 py-3">
          <p className="text-xs text-ink-muted">Lançamentos com retenção</p>
          <p className="text-xl font-semibold tabular-nums" data-card-faturas>{r.totais.faturas}</p>
        </div>
      </div>

      <section className="card overflow-hidden" data-secao-retencoes="mes">
        <h2 className="px-4 py-3 text-base font-semibold text-ink border-b border-surface-border">Por mês e imposto</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-alt text-ink-muted">
              <tr><th className="px-3 py-2 text-left font-medium">Mês</th><th className={th}>Valor das notas</th>{cabImpostos}<th className={th}>Total retido</th></tr>
            </thead>
            <tbody>
              {r.porMes.map((m) => (
                <tr key={m.mes} className="border-t border-surface-border" data-linha-mes={m.mes}>
                  <td className="px-3 py-1.5">{MESES_RETENCOES[m.mes - 1]}/{r.ano}</td>
                  {celulas(m)}
                </tr>
              ))}
              {linhaTotal("Total", 1)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card overflow-hidden" data-secao-retencoes="cliente">
        <h2 className="px-4 py-3 text-base font-semibold text-ink border-b border-surface-border">Por cliente</h2>
        {r.porCliente.length === 0 ? <p className="px-4 py-6 text-sm text-ink-muted" data-sem-retencoes>Nenhum lançamento com retenção em {periodo}.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-ink-muted">
                <tr><th className="px-3 py-2 text-left font-medium">Cliente</th><th className={th}>Lançamentos</th><th className={th}>Valor das notas</th>{cabImpostos}<th className={th}>Total retido</th></tr>
              </thead>
              <tbody>
                {r.porCliente.map((c) => (
                  <tr key={c.clienteId} className="border-t border-surface-border" data-linha-cliente={c.clienteId}>
                    <td className="px-3 py-1.5"><Link href={`/clientes/${c.clienteId}`} className="text-acento hover:underline">{c.cliente}</Link></td>
                    <td className={td}>{c.faturas}</td>
                    {celulas(c)}
                  </tr>
                ))}
                {linhaTotal("Total", 1, true)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden" data-secao-retencoes="faturas">
        <h2 className="px-4 py-3 text-base font-semibold text-ink border-b border-surface-border">Faturas e receitas avulsas</h2>
        {r.itens.length === 0 ? <p className="px-4 py-6 text-sm text-ink-muted">Nenhum lançamento com retenção em {periodo}.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Competência</th><th className="px-3 py-2 text-left font-medium">Fatura</th>
                  <th className="px-3 py-2 text-left font-medium">Cliente</th><th className={th}>Valor da nota</th>{cabImpostos}<th className={th}>Total retido</th>
                </tr>
              </thead>
              <tbody>
                {r.itens.map((i) => (
                  <tr key={i.contaId} className="border-t border-surface-border" data-linha-fatura={i.medicaoId ?? i.contaId}>
                    <td className="px-3 py-1.5 tabular-nums">{dataBR(i.dia)}</td>
                    <td className="px-3 py-1.5">
                      {i.medicaoId ? (
                        <Link href={`/financeiro/faturas/${i.medicaoId}`} className="text-acento hover:underline" data-abrir-fatura>{rotuloLancamento(i)}</Link>
                      ) : (
                        // Receita avulsa (Nova receita): sem fatura, abre a conta a receber
                        <span className="inline-flex items-center gap-1.5">
                          <Link href={`/financeiro/contas-receber?q=${encodeURIComponent(i.numero)}&periodo=todos`} className="text-acento hover:underline" data-abrir-conta>{i.numero}</Link>
                          <span className="text-[11px] text-ink-muted" data-origem-avulsa>Receita avulsa</span>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 truncate max-w-64">{i.cliente}</td>
                    <td className={td}>{v(i.base)}</td>
                    {CHAVES_RETENCAO.map((k) => <td key={k} className={td}>{v(valorDoImposto(i, k))}</td>)}
                    <td className={cn(td, "font-semibold")}>{v(i.total)}</td>
                  </tr>
                ))}
                {linhaTotal("Total", 3)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
