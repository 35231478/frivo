"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Filter, Percent, Receipt, Sheet, Tag, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  COLUNAS_IMPOSTO, MESES_RETENCOES, SITUACOES_RETENCAO, brutoDoItem, descontoDoItem, hrefExportarRetencoes, hrefRetencoes, liquidoDoItem,
  rotuloLancamento, rotuloNotaDoItem, situacaoDoItem, valorDoImposto, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";
import { CardResumo, GradeCards } from "@/components/listagem/periodo-cards";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";

const AJUDA = "O que os clientes retiveram nas faturas e nas receitas avulsas da Nova receita (ISS retido, IRRF, PIS, COFINS, CSLL e INSS), pela competência da conta a receber, a mesma data da DRE. Use para conferir as guias com o contador. Na DRE, essas retenções aparecem em Deduções da receita.";
const TEXTO_SEM_ICMS = "Sem ICMS e IPI: são impostos de produto (NF-e); aqui só entram as retenções das notas de serviço.";
const dataBR = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const v = (n: number) => (n ? valorSemMoeda(n) : "–");

/**
 * Retenções na fonte no formato do "Relatório de impostos" do Conta Azul (lib/financeiro/relatorio-retencoes): ano,
 * mês, situação da nota fiscal e cliente (valem no "Filtrar relatório"), os cartões de totais e uma linha por nota
 * (valor bruto, desconto, cada imposto, total de impostos e valor líquido). O Excel leva a mesma lista e as abas por
 * mês e por cliente. A fatura abre a fatura; a receita avulsa abre a conta a receber.
 */
export function RetencoesView({ relatorio: r, anos }: { relatorio: RelatorioRetencoes; anos: number[] }) {
  const router = useRouter();
  const inicial = { ano: r.ano, mes: r.mes ?? 0, situacao: r.filtro.situacao ?? "", cliente: r.filtro.cliente ?? "" };
  const [rascunho, setRascunho] = useState(inicial);
  const mudouFiltro = (Object.keys(inicial) as (keyof typeof inicial)[]).some((k) => rascunho[k] !== inicial[k]);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const periodo = r.mes ? `${MESES_RETENCOES[r.mes - 1]} de ${r.ano}` : String(r.ano);
  const th = "px-3 py-2 text-right font-medium whitespace-nowrap";
  const thE = "px-3 py-2 text-left font-medium whitespace-nowrap";
  const td = "px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
  const filtrar = () => router.push(hrefRetencoes({ ano: rascunho.ano, mes: rascunho.mes || null, situacao: rascunho.situacao || null, cliente: rascunho.cliente || null }));
  const notas = r.totais.faturas;

  return (
    <div className="space-y-3" data-relatorio-retencoes>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Percent className="w-5 h-5 text-ink-muted" /></div>
          <div>
            <TituloComEstrela id="retencoes" nome={"Retenções na fonte"}>
              <h1 className="page-title flex items-center gap-2">Retenções na fonte <Dica texto={AJUDA} /></h1>
            </TituloComEstrela>
            <p className="text-sm text-ink-muted">Uma linha por nota, com cada imposto retido, pela competência da conta a receber.</p>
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
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Situação da nota fiscal
          <select value={rascunho.situacao} onChange={(e) => setRascunho((x) => ({ ...x, situacao: e.target.value }))} className={cn(campo, "min-w-40")} data-filtro-situacao>
            <option value="">Todas</option>
            {SITUACOES_RETENCAO.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Cliente
          <select value={rascunho.cliente} onChange={(e) => setRascunho((x) => ({ ...x, cliente: e.target.value }))} className={cn(campo, "min-w-48 max-w-72")} data-filtro-cliente>
            <option value="">Todos</option>
            {r.clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <Button onClick={filtrar} variant={mudouFiltro ? "primary" : "secondary"} data-filtrar-relatorio>
          <Filter className="w-4 h-4" /> Filtrar relatório
        </Button>
        <a href={hrefExportarRetencoes({ ano: r.ano, mes: r.mes, situacao: r.filtro.situacao, cliente: r.filtro.cliente })} download className={cn(botao, "sm:ml-auto")} data-exportar-retencoes>
          <Sheet className="w-4 h-4" /> Exportar
        </a>
      </div>

      {/* Cartões compactos: o que a lista abaixo soma */}
      <GradeCards colunas={4}>
        <CardResumo id="bruto" rotulo="Valor bruto" icone={Receipt} cor="text-ink-muted" v={r.somas.bruto} legenda={`${notas} ${notas === 1 ? "nota" : "notas"} em ${periodo}`} />
        <CardResumo id="desconto" rotulo="Desconto" icone={Tag} cor="text-ink-muted" v={r.somas.desconto} legenda="Nos serviços" />
        <CardResumo id="retido" rotulo="Total de impostos retidos" icone={Percent} cor="text-atrasado-texto" v={r.totais.total} legenda="Retido pelos clientes" />
        <CardResumo id="liquido" rotulo="Valor líquido" icone={Wallet} cor="text-ok-texto" v={r.somas.liquido} legenda="O que os clientes pagam" />
      </GradeCards>

      <section className="card overflow-hidden" data-secao-retencoes="notas">
        {r.itens.length === 0 ? <p className="px-4 py-6 text-sm text-ink-muted" data-sem-retencoes>Nenhuma nota com retenção em {periodo}.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-tabela-impostos>
              <thead className="bg-surface-alt text-ink-muted">
                <tr>
                  <th className={thE}>Data</th><th className={thE}>Nota fiscal</th><th className={thE}>Venda</th><th className={thE}>Cliente</th>
                  <th className={th}>Valor bruto</th><th className={th}>Desconto</th>
                  {COLUNAS_IMPOSTO.map((c) => <th key={c.chave} className={th}>{c.rotulo}</th>)}
                  <th className={th}>Total de impostos</th><th className={th}>Valor líquido</th>
                </tr>
              </thead>
              <tbody>
                {r.itens.map((i) => (
                  <tr key={i.contaId} className="border-t border-surface-border" data-linha-fatura={i.medicaoId ?? i.contaId} data-situacao-nota={situacaoDoItem(i)}>
                    <td className="px-3 py-1.5 tabular-nums">{dataBR(i.dia)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap" data-nota-fiscal>{rotuloNotaDoItem(i)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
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
                    <td className={td} data-valor-bruto>{v(brutoDoItem(i))}</td>
                    <td className={td} data-desconto>{v(descontoDoItem(i))}</td>
                    {COLUNAS_IMPOSTO.map((c) => <td key={c.chave} className={td} data-imposto={c.chave}>{v(valorDoImposto(i, c.chave))}</td>)}
                    <td className={cn(td, "font-semibold")} data-total-retido>{v(i.total)}</td>
                    <td className={td} data-valor-liquido>{v(liquidoDoItem(i))}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-surface-border bg-surface-alt/60 font-semibold" data-linha-total>
                  <td className="px-3 py-2" colSpan={4}>Total</td>
                  <td className={td}>{v(r.somas.bruto)}</td>
                  <td className={td}>{v(r.somas.desconto)}</td>
                  {COLUNAS_IMPOSTO.map((c) => <td key={c.chave} className={td} data-imposto={c.chave}>{v(r.totais.valores[c.chave])}</td>)}
                  <td className={td} data-total-retido>{v(r.totais.total)}</td>
                  <td className={td} data-valor-liquido>{v(r.somas.liquido)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="px-4 py-2 text-xs text-ink-muted border-t border-surface-border" data-sem-icms>{TEXTO_SEM_ICMS}</p>
      </section>
    </div>
  );
}
