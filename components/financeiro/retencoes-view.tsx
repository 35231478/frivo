"use client";

import { useState } from "react";
import Link from "next/link";
import { Filter, Percent, Receipt, Tag, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  BASE_RETENCOES, COLUNAS_IMPOSTO, MESES_RETENCOES, SITUACOES_RETENCAO, URL_RETENCOES, brutoDoItem, descontoDoItem, hrefExportarRetencoes, liquidoDoItem,
  rotuloLancamento, rotuloNotaDoItem, situacaoDoItem, valorDoImposto, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";
import { CardResumo, GradeCards } from "@/components/listagem/periodo-cards";
import { Button } from "@/components/ui/button";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { pilulasEmUso, useMaisFiltrosCelular } from "@/components/relatorios/mais-filtros-celular";
import { CabecalhoRelatorio, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import type { Base } from "@/lib/relatorios/fontes";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { AtualizarRelatorio } from "@/components/relatorios/periodo-ano";
import { SemResultado } from "@/components/ui/sem-dado";

const AJUDA = "O que os clientes retiveram (ISS, IRRF, PIS, COFINS, CSLL e INSS), pela competência, como na DRE; pelo vencimento ou pela baixa, a nota entra no primeiro dia. Use para conferir as guias com o contador.";
const TEXTO_SEM_ICMS = "Sem ICMS e IPI: são impostos de produto (NF-e); aqui só entram as retenções das notas de serviço.";
const dataBR = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const v = valorSemMoeda;

/**
 * Retenções na fonte no formato do "Relatório de impostos" do Conta Azul (lib/financeiro/relatorio-retencoes): ano,
 * mês, situação da nota fiscal e cliente (valem no "Filtrar relatório"), os cartões de totais e uma linha por nota
 * (valor bruto, desconto, cada imposto, total de impostos e valor líquido). O Excel leva a mesma lista e as abas por
 * mês e por cliente. A fatura abre a fatura; a receita avulsa abre a conta a receber.
 */
export function RetencoesView({ relatorio: r, anos }: { relatorio: RelatorioRetencoes & { base?: Base; filtros?: FiltroMontado[] }; anos: number[] }) {
  const navegar = useNavegarRelatorio(URL_RETENCOES);
  const base = r.base ?? BASE_RETENCOES, filtros = r.filtros ?? [], escolhas = { base, filtros: filtrosParaUrl(filtros) };
  const inicial = { ano: r.ano, mes: r.mes ?? 0, situacao: r.filtro.situacao ?? "", cliente: r.filtro.cliente ?? "" };
  const [rascunho, setRascunho] = useState(inicial);
  const mudouFiltro = (Object.keys(inicial) as (keyof typeof inicial)[]).some((k) => rascunho[k] !== inicial[k]);
  const campo = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink";
  const periodo = r.mes ? `${MESES_RETENCOES[r.mes - 1]} de ${r.ano}` : String(r.ano);
  const th = "px-3 py-2 text-right font-medium whitespace-nowrap";
  const thE = "px-3 py-2 text-left font-medium whitespace-nowrap";
  const td = "px-3 py-1.5 text-right tabular-nums whitespace-nowrap";
  const filtrar = () => navegar({ ano: String(rascunho.ano), mes: rascunho.mes ? String(rascunho.mes) : null, situacao: rascunho.situacao || null, cliente: rascunho.cliente || null });
  const notas = r.totais.faturas;

  const mais = useMaisFiltrosCelular(Number(!!r.filtro.situacao) + Number(!!r.filtro.cliente) + Number(base !== BASE_RETENCOES) + pilulasEmUso(filtros));
  return (
    <div className="space-y-3" data-relatorio-retencoes>
      <CabecalhoRelatorio id="retencoes" titulo="Retenções na fonte" ajuda={AJUDA}
        sub="Uma linha por nota, com cada imposto que o cliente reteve." />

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
        {mais.botao}
        <div {...mais.campos}>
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
        <FiltrarPeriodoPor base={base} padrao={BASE_RETENCOES} navegar={navegar} />
        </div>
        <Button onClick={filtrar} variant={mudouFiltro ? "primary" : "secondary"} data-filtrar-relatorio>
          <Filter className="w-4 h-4" /> Filtrar relatório
        </Button>
        <AtualizarRelatorio />
        <div className="sm:ml-auto"><ExportarRelatorio href={(formato) => hrefExportarRetencoes({ ano: r.ano, mes: r.mes, situacao: r.filtro.situacao, cliente: r.filtro.cliente, ...escolhas }, formato)} /></div>
      </div>

      {filtros.length > 0 && <div {...mais.pilulas}><FaixaPilulas filtros={filtros} navegar={navegar} /></div>}

      {/* Cartões compactos: o que a lista abaixo soma */}
      <GradeCards colunas={4}>
        <CardResumo id="bruto" rotulo="Valor bruto" icone={Receipt} cor="text-ink-muted" v={r.somas.bruto} legenda={`${notas} ${notas === 1 ? "nota" : "notas"} em ${periodo}`} />
        <CardResumo id="desconto" rotulo="Desconto" icone={Tag} cor="text-ink-muted" v={r.somas.desconto} legenda="Nos serviços" />
        <CardResumo id="retido" rotulo="Total de impostos retidos" icone={Percent} cor="text-atrasado-texto" v={r.totais.total} legenda="Retido pelos clientes" />
        <CardResumo id="liquido" rotulo="Valor líquido" icone={Wallet} cor="text-ok-texto" v={r.somas.liquido} legenda="O que os clientes pagam" />
      </GradeCards>

      <section className="card overflow-hidden" data-secao-retencoes="notas">
        {r.itens.length === 0 ? <SemResultado periodo frase={`Nenhuma nota com retenção em ${periodo}.`} data-sem-retencoes /> : (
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
