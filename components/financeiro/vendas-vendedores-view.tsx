"use client";

import { BadgeDollarSign } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_VENDEDOR, SUB_VENDAS_VENDEDORES, TITULO_VENDAS_VENDEDORES, URL_VENDAS_VENDEDORES, hrefVendasVendedores, type LinhaVendedor, type SituacaoGrupo,
} from "@/lib/financeiro/vendas-relatorios";
import { AJUDA_SITUACAO } from "@/lib/financeiro/vendas-detalhe";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface VendasVendedoresViewProps {
  periodo: PeriodoTela;
  linhas: LinhaVendedor[];
  total: { vendas: number; valor: number; clientes: number; ticket: number } & SituacaoGrupo;
}

const valor = valorSemMoeda;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Vendas por vendedor (lib/financeiro/vendas-relatorios.ts): o período pela competência (padrão: o ano), um vendedor por linha */
export function VendasVendedoresView(p: VendasVendedoresViewProps) {
  const quadro = useQuadroRelatorio({ titulo: TITULO_VENDAS_VENDEDORES });
  const navegar = useNavegarRelatorio(URL_VENDAS_VENDEDORES);
  const params = paramsDoPeriodo(p.periodo);
  const vendedores = p.linhas.filter((l) => l.vendedorId).length;
  const maiorPct = Math.max(1, ...p.linhas.map((l) => l.percentual));
  /** As vendas de um vendedor (sem ele, as de todos) */
  const vendas = (l: LinhaVendedor | null, medida: string | undefined, v: number, texto: string) => (
    <NumeroRegistros href={hrefDosRegistros({ fonte: "vendas", periodo: p.periodo, medida, valor: v, campos: l ? { vendedor: l.vendedorId } : undefined })} valor={v} texto={texto} />
  );

  return (
    <div className="space-y-3" data-relatorio-vendas-vendedores>
      <CabecalhoRelatorio id="vendas-vendedores" icone={<BadgeDollarSign className="w-5 h-5 text-ink-muted" />} titulo={TITULO_VENDAS_VENDEDORES} sub={SUB_VENDAS_VENDEDORES} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-vendas-vendedores>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Competência" dica="Pela competência da venda, como na DRE." />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefVendasVendedores(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-vendas-vendedores>
        <CartaoResumo rotulo="Valor vendido" valor={valorSemMoeda(p.total.valor)} forte data-cartao-vendedores="valor" />
        <CartaoResumo rotulo="Vendas" valor={String(p.total.vendas)} sub={`${p.total.clientes} ${p.total.clientes === 1 ? "cliente" : "clientes"}`} data-cartao-vendedores="vendas" />
        <CartaoResumo rotulo="Vendedores com venda" valor={String(vendedores)} data-cartao-vendedores="vendedores" />
        <CartaoResumo rotulo="Ticket médio" valor={valor(p.total.ticket)} sub="por venda" data-cartao-vendedores="ticket" />
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhuma venda no período." data-vazio /></div>
      ) : (
        <div {...quadro.cartao} data-tabela-vendedores>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Por vendedor
              <Dica rotulo="De quem é cada venda" texto={AJUDA_VENDEDOR} />
            </h2>
            <span className="text-xs text-ink-muted">{p.linhas.length} {p.linhas.length === 1 ? "linha" : "linhas"}</span>
          </div>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[240px]">Vendedor</th>
                  <th className={th}>Vendas</th>
                  <th className={th}>Clientes</th>
                  <th className={th}>Valor vendido</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border min-w-[200px]">% do total</th>
                  <th className={th}>Ticket médio</th>
                  <th className={th}><span className="inline-flex items-center gap-1">Recebido <Dica rotulo="Situação financeira" texto={AJUDA_SITUACAO} /></span></th>
                  <th className={th}>Em aberto</th>
                  <th className={th}>Vencido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.vendedorId ?? "sem"} className="hover:bg-surface-alt/40" data-vendedor={l.vendedorId ?? "sem"}>
                    <th scope="row" className={cn("sticky left-0 z-10 bg-white text-left px-3 py-2 max-sm:text-xs", l.vendedorId ? "font-medium text-ink" : "font-normal text-ink-muted")}>{l.nome}</th>
                    <td className={cn(celula, "text-ink-muted")}>{vendas(l, undefined, l.vendas, String(l.vendas))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.clientes}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{vendas(l, "liquido", l.valor, valor(l.valor))}</td>
                    <td className="px-3 py-2 border-l border-surface-border">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded bg-surface-alt overflow-hidden" aria-hidden>
                          <div className={cn("h-full rounded", l.vendedorId ? "bg-primary-600" : "bg-ink-subtle")} style={{ width: `${(l.percentual / maiorPct) * 100}%` }} />
                        </div>
                        <span className="w-12 text-right tabular-nums text-xs text-ink-muted">{pct(l.percentual)}</span>
                      </div>
                    </td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.ticket)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{vendas(l, "recebido", l.recebido, valor(l.recebido))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{vendas(l, "aberto", l.aberto, valor(l.aberto))}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{vendas(l, "vencido", l.vencido, valor(l.vencido))}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-vendedor="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula}>{vendas(null, undefined, p.total.vendas, String(p.total.vendas))}</td>
                  <td className={celula}>{p.total.clientes}</td>
                  <td className={celula}>{vendas(null, "liquido", p.total.valor, valor(p.total.valor))}</td>
                  <td className="px-3 py-2 border-l border-surface-border" />
                  <td className={celula}>{valor(p.total.ticket)}</td>
                  <td className={celula}>{vendas(null, "recebido", p.total.recebido, valor(p.total.recebido))}</td>
                  <td className={celula}>{vendas(null, "aberto", p.total.aberto, valor(p.total.aberto))}</td>
                  <td className={cn(celula, p.total.vencido ? "text-atrasado" : "")}>{vendas(null, "vencido", p.total.vencido, valor(p.total.vencido))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
