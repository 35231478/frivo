"use client";

import { Package, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_ITENS, AJUDA_SITUACAO, SUB_ITENS, TIPOS_ITEM, TITULO_ITENS, URL_ITENS_VENDIDOS, hrefItensVendidos,
  type LinhaItemVendido, type TipoItem,
} from "@/lib/financeiro/vendas-detalhe";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface ItensVendidosViewProps {
  tipo: TipoItem;
  periodo: PeriodoTela;
  linhas: LinhaItemVendido[];
  total: { itens: number; quantidade: number; vendas: number; clientes: number; valor: number; recebido: number; aberto: number; vencido: number };
  vendido: number;
  outroTipo: number;
  semItens: { vendas: number; valor: number };
}

const valor = valorSemMoeda;
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/** Serviços prestados e Produtos vendidos (lib/financeiro/vendas-detalhe.ts): os itens das vendas do período (padrão: o ano) */
export function ItensVendidosView(p: ItensVendidosViewProps) {
  const navegar = useNavegarRelatorio(URL_ITENS_VENDIDOS);
  const params = { ...paramsDoPeriodo(p.periodo), tipo: p.tipo };
  const servico = p.tipo === "servico";
  const maiorPct = Math.max(1, ...p.linhas.map((l) => l.percentual));
  const Icone = servico ? Wrench : Package;
  /** Cada venda de um serviço ou produto (sem ele, as de todos do tipo) */
  const itens = (l: LinhaItemVendido | null, medida: string | undefined, v: number, texto: string) => (
    <NumeroRegistros href={hrefDosRegistros({ fonte: "itens-venda", periodo: p.periodo, fixos: { tipo: [servico ? "Serviço" : "Produto"] }, medida, valor: v, campos: l ? { item: l.chave } : undefined })} valor={v} texto={texto} />
  );

  return (
    <div className="space-y-3" data-relatorio-itens-vendidos={p.tipo}>
      <CabecalhoRelatorio id={p.tipo === "servico" ? "servicos-prestados" : "produtos-vendidos"} icone={<Icone className="w-5 h-5 text-ink-muted" />} titulo={TITULO_ITENS[p.tipo]} sub={SUB_ITENS[p.tipo]} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-itens-vendidos>
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="O que ver" data-tipo-itens>
          {TIPOS_ITEM.map((t) => (
            <button key={t} type="button" onClick={() => navegar({ tipo: t })} aria-pressed={p.tipo === t} data-tipo={t}
              className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors whitespace-nowrap", p.tipo === t ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {t === "servico" ? "Serviços" : "Produtos"}
            </button>
          ))}
        </div>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Competência" dica="Pela competência da venda, como na DRE." />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefItensVendidos(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-itens-vendidos>
        <CartaoResumo rotulo={servico ? "Valor dos serviços" : "Valor dos produtos"} valor={valorSemMoeda(p.total.valor)} forte
          sub={`de ${valorSemMoeda(p.vendido)} vendidos`} data-cartao-itens="valor" />
        <CartaoResumo rotulo={servico ? "Serviços diferentes" : "Produtos diferentes"} valor={String(p.total.itens)}
          sub={`${p.total.vendas} ${p.total.vendas === 1 ? "venda" : "vendas"}, ${p.total.clientes} ${p.total.clientes === 1 ? "cliente" : "clientes"}`} data-cartao-itens="itens" />
        <CartaoResumo rotulo="Recebido" valor={valorSemMoeda(p.total.recebido)} sub={`${valorSemMoeda(p.total.aberto)} em aberto`} data-cartao-itens="recebido" />
        <CartaoResumo rotulo="Vendas sem itens" valor={valorSemMoeda(p.semItens.valor)}
          sub={`${p.semItens.vendas} ${p.semItens.vendas === 1 ? "venda" : "vendas"} sem fatura, orçamento ou itens`} data-cartao-itens="sem-itens" />
      </div>

      {p.linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase={servico ? "Nenhum serviço vendido no período." : "Nenhum produto vendido no período."} data-vazio /></div>
      ) : (
        <section className="card overflow-hidden" data-tabela-itens-vendidos>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {TITULO_ITENS[p.tipo]}
              <Dica rotulo="De onde vêm os itens" texto={AJUDA_ITENS} />
            </h2>
            <span className="text-xs text-ink-muted">{p.linhas.length} {servico ? (p.linhas.length === 1 ? "serviço" : "serviços") : (p.linhas.length === 1 ? "produto" : "produtos")}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[260px]">{servico ? "Serviço" : "Produto"}</th>
                  <th className={th}>Quantidade</th>
                  <th className={th}>Vendas</th>
                  <th className={th}>Clientes</th>
                  <th className={th}>Valor</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border min-w-[180px]">% do total</th>
                  <th className={th}><span className="inline-flex items-center gap-1">Recebido <Dica rotulo="Situação financeira" texto={AJUDA_SITUACAO} /></span></th>
                  <th className={th}>Em aberto</th>
                  <th className={th}>Vencido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.chave} className="hover:bg-surface-alt/40" data-item-vendido={l.chave}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">{l.nome}</th>
                    <td className={cn(celula, "text-ink-muted")}>{itens(l, "quantidade", l.quantidade, qtd(l.quantidade))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{itens(l, undefined, l.vendas, String(l.vendas))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.clientes}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{itens(l, "liquido", l.valor, valor(l.valor))}</td>
                    <td className="px-3 py-2 border-l border-surface-border">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded bg-surface-alt overflow-hidden" aria-hidden>
                          <div className="h-full rounded bg-primary-600" style={{ width: `${(l.percentual / maiorPct) * 100}%` }} />
                        </div>
                        <span className="w-12 text-right tabular-nums text-xs text-ink-muted">{pct(l.percentual)}</span>
                      </div>
                    </td>
                    <td className={cn(celula, "text-ink-muted")}>{itens(l, "recebido", l.recebido, valor(l.recebido))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{itens(l, "aberto", l.aberto, valor(l.aberto))}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{itens(l, "vencido", l.vencido, valor(l.vencido))}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-item-vendido="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula}>{itens(null, "quantidade", p.total.quantidade, qtd(p.total.quantidade))}</td>
                  <td className={celula}>{itens(null, undefined, p.total.vendas, String(p.total.vendas))}</td>
                  <td className={celula}>{p.total.clientes}</td>
                  <td className={celula}>{itens(null, "liquido", p.total.valor, valor(p.total.valor))}</td>
                  <td className="px-3 py-2 border-l border-surface-border" />
                  <td className={celula}>{itens(null, "recebido", p.total.recebido, valor(p.total.recebido))}</td>
                  <td className={celula}>{itens(null, "aberto", p.total.aberto, valor(p.total.aberto))}</td>
                  <td className={cn(celula, p.total.vencido ? "text-atrasado" : "")}>{itens(null, "vencido", p.total.vencido, valor(p.total.vencido))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
