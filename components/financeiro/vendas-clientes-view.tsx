"use client";

import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import Link from "next/link";
import { Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_VENDAS, FAIXAS_SEM_COMPRAR, ROTULO_CURTO_VISAO_CLIENTES, ROTULO_VISAO_CLIENTES, SUB_VENDAS_CLIENTES, TITULO_VENDAS_CLIENTES, URL_VENDAS_CLIENTES, VISOES_CLIENTES, type SituacaoGrupo,
  dataBr, hrefVendasClientes, type LinhaClienteVendas, type LinhaSemComprar, type VisaoClientes,
} from "@/lib/financeiro/vendas-relatorios";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

export interface VendasClientesViewProps {
  visao: VisaoClientes;
  periodo: PeriodoTela;
  /** `maiorPct`: o maior percentual de todas as linhas (a barra de cada página fica na mesma escala) */
  maiores: { linhas: LinhaClienteVendas[]; total: { vendas: number; valor: number; clientes: number; ticket: number } & SituacaoGrupo; maiorPct?: number } | null;
  semComprar: { linhas: LinhaSemComprar[]; resumo: { ativos: number; nunca: number; mais90: number; ate30: number } } | null;
  /** A página da lista (lib/relatorios/pagina.ts): as linhas acima são só as dela; os totais são de todas */
  pagina?: { pagina: number; porPagina: number; total: number };
  minimo: number | null;
}

const valor = valorSemMoeda;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const qtd = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";

/**
 * Vendas por cliente (lib/financeiro/vendas-relatorios.ts): os maiores clientes do período (pela competência; padrão:
 * o ano) ou os clientes ativos pela última compra em todo o histórico.
 */
export function VendasClientesView(p: VendasClientesViewProps) {
  const navegar = useNavegarRelatorio(URL_VENDAS_CLIENTES);
  const maiores = p.visao === "maiores";
  const params = { visao: maiores ? null : p.visao, sem: maiores || !p.minimo ? null : String(p.minimo), ...(maiores ? paramsDoPeriodo(p.periodo) : {}) };

  return (
    <div className="space-y-3" data-relatorio-vendas-clientes={p.visao}>
      <CabecalhoRelatorio id="vendas-clientes" icone={<Users className="w-5 h-5 text-ink-muted" />} titulo={TITULO_VENDAS_CLIENTES} sub={SUB_VENDAS_CLIENTES} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-vendas-clientes>
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="O que ver" data-visao-clientes>
          {VISOES_CLIENTES.map((v) => (
            <button key={v} type="button" onClick={() => navegar({ visao: v === "maiores" ? null : v, sem: null })} aria-pressed={p.visao === v} data-visao={v}
              className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors whitespace-nowrap", p.visao === v ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              <span className="sm:hidden">{ROTULO_CURTO_VISAO_CLIENTES[v]}</span>
              <span className="max-sm:hidden">{ROTULO_VISAO_CLIENTES[v]}</span>
            </button>
          ))}
        </div>
        {maiores ? (
          <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Competência" dica="Pela competência da venda, como na DRE." />
        ) : (
          <label className="flex flex-col gap-1 text-xs text-ink-muted">
            Sem comprar há mais de
            <select value={p.minimo ?? ""} onChange={(e) => navegar({ sem: e.target.value || null })} data-filtro-sem-comprar
              className="h-9 w-44 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
              <option value="">Todos os clientes</option>
              {FAIXAS_SEM_COMPRAR.map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>
        )}
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefVendasClientes(params, f)} /></div>
      </div>

      {p.maiores && <Maiores {...p.maiores} pagina={p.pagina} periodo={p.periodo} />}
      {p.semComprar && <SemComprar {...p.semComprar} minimo={p.minimo} pagina={p.pagina} />}
    </div>
  );
}

/** As vendas de um cliente (ou de todos): a lista que soma o número */
const vendasDe = (periodo: PeriodoTela, cliente?: { clienteId: string; nome: string }) => (medida: string | undefined, v: number, texto: string) => (
  <NumeroRegistros href={hrefDosRegistros({ fonte: "vendas", periodo, medida, valor: v, campos: cliente && { cliente: cliente.clienteId || cliente.nome } })} valor={v} texto={texto} />
);

function Maiores({ linhas, total, maiorPct: maiorDeTodas, pagina, periodo }: NonNullable<VendasClientesViewProps["maiores"]> & { pagina?: VendasClientesViewProps["pagina"]; periodo: PeriodoTela }) {
  const doTotal = vendasDe(periodo);
  const maiorPct = maiorDeTodas ?? Math.max(1, ...linhas.map((l) => l.percentual));
  const quadro = useQuadroRelatorio({ titulo: "Maiores clientes" });
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-vendas-clientes>
        <CartaoResumo rotulo="Valor vendido" valor={valorSemMoeda(total.valor)} forte data-cartao-vendas="valor" />
        <CartaoResumo rotulo="Vendas" valor={String(total.vendas)} data-cartao-vendas="vendas" />
        <CartaoResumo rotulo="Clientes que compraram" valor={String(total.clientes)} data-cartao-vendas="clientes" />
        <CartaoResumo rotulo="Ticket médio" valor={valor(total.ticket)} sub="por venda" data-cartao-vendas="ticket" />
      </div>
      {linhas.length === 0 ? (
        <div className="card"><SemResultado periodo frase="Nenhuma venda no período." data-vazio /></div>
      ) : (
        <div {...quadro.cartao} data-tabela-maiores-clientes>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Maiores clientes
              <Dica rotulo="O que conta como venda" texto={AJUDA_VENDAS} />
            </h2>
            <span className="text-xs text-ink-muted">{qtd(pagina?.total ?? linhas.length, "cliente", "clientes")}</span>
          </div>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[260px]">Cliente</th>
                  <th className={th}>Vendas</th>
                  <th className={th}>Valor vendido</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border min-w-[200px]">% do total</th>
                  <th className={th}>% acumulado</th>
                  <th className={th}>Ticket médio</th>
                  <th className={th}>Última venda</th>
                  <th className={th}>Recebido</th>
                  <th className={th}>Em aberto</th>
                  <th className={th}>Vencido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.map((l) => { const doCliente = vendasDe(periodo, l); return (
                  <tr key={l.clienteId} className="hover:bg-surface-alt/40" data-cliente-vendas={l.clienteId}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                      <span className="text-ink-muted tabular-nums mr-1.5">{l.posicao}.</span>
                      {l.clienteId ? <Link href={`/clientes/${l.clienteId}`} className="font-medium text-ink hover:text-acento hover:underline">{l.nome}</Link> : l.nome}
                    </th>
                    <td className={cn(celula, "text-ink-muted")}>{doCliente(undefined, l.vendas, String(l.vendas))}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{doCliente("liquido", l.valor, valor(l.valor))}</td>
                    <td className="px-3 py-2 border-l border-surface-border">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded bg-surface-alt overflow-hidden" aria-hidden>
                          <div className="h-full rounded bg-primary-600" style={{ width: `${(l.percentual / maiorPct) * 100}%` }} />
                        </div>
                        <span className="w-12 text-right tabular-nums text-xs text-ink-muted">{pct(l.percentual)}</span>
                      </div>
                    </td>
                    <td className={cn(celula, "text-ink-muted")}>{pct(l.acumulado)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.ticket)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{dataBr(l.ultima)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{doCliente("recebido", l.recebido, valor(l.recebido))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{doCliente("aberto", l.aberto, valor(l.aberto))}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{doCliente("vencido", l.vencido, valor(l.vencido))}</td>
                  </tr>
                ); })}
                <tr className="bg-surface-alt/40 font-semibold" data-cliente-vendas="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula}>{doTotal(undefined, total.vendas, String(total.vendas))}</td>
                  <td className={celula}>{doTotal("liquido", total.valor, valor(total.valor))}</td>
                  <td className="px-3 py-2 border-l border-surface-border" />
                  <td className={celula} />
                  <td className={celula}>{valor(total.ticket)}</td>
                  <td className={celula} />
                  <td className={celula}>{doTotal("recebido", total.recebido, valor(total.recebido))}</td>
                  <td className={celula}>{doTotal("aberto", total.aberto, valor(total.aberto))}</td>
                  <td className={cn(celula, total.vencido ? "text-atrasado" : "")}>{doTotal("vencido", total.vencido, valor(total.vencido))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {pagina && <PaginacaoRelatorio {...pagina} rotulo="clientes" />}
        </div>
      )}
    </>
  );
}

function SemComprar({ linhas, resumo, minimo, pagina }: NonNullable<VendasClientesViewProps["semComprar"]> & { minimo: number | null; pagina?: VendasClientesViewProps["pagina"] }) {
  const quadro = useQuadroRelatorio({ titulo: "Sem comprar" });
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-sem-comprar>
        <CartaoResumo rotulo="Clientes ativos" valor={String(resumo.ativos)} data-cartao-sem-comprar="ativos" />
        <CartaoResumo rotulo="Compraram nos últimos 30 dias" valor={String(resumo.ate30)} data-cartao-sem-comprar="ate30" />
        <CartaoResumo rotulo="Sem comprar há mais de 90 dias" valor={String(resumo.mais90)} forte data-cartao-sem-comprar="mais90" />
        <CartaoResumo rotulo="Nunca compraram" valor={String(resumo.nunca)} data-cartao-sem-comprar="nunca" />
      </div>
      {linhas.length === 0 ? (
        <div className="card"><SemResultado frase="Nenhum cliente nesta faixa." data-vazio /></div>
      ) : (
        <div {...quadro.cartao} data-tabela-sem-comprar>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {minimo ? `Sem comprar há mais de ${minimo} dias` : "Clientes pela última compra"}
              <Dica rotulo="O que conta como compra" texto={AJUDA_VENDAS} />
            </h2>
            <span className="text-xs text-ink-muted">{qtd(pagina?.total ?? linhas.length, "cliente", "clientes")}</span>
          </div>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[300px]">Cliente</th>
                  <th className={th}>Última compra</th>
                  <th className={th}>Dias sem comprar</th>
                  <th className={th}>Vendas no histórico</th>
                  <th className={th}>Valor no histórico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.map((l) => (
                  <tr key={l.clienteId} className="hover:bg-surface-alt/40" data-cliente-sem-comprar={l.clienteId}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                      {l.clienteId ? <Link href={`/clientes/${l.clienteId}`} className="font-medium text-ink hover:text-acento hover:underline">{l.nome}</Link> : l.nome}
                    </th>
                    <td className={cn(celula, "text-ink-muted")}>{l.ultima ? dataBr(l.ultima) : "Nunca comprou"}</td>
                    <td className={cn(celula, l.dias != null && l.dias > 90 ? "text-atrasado font-medium" : "text-ink")}>{l.dias == null ? "–" : l.dias}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.vendas || "–"}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagina && <PaginacaoRelatorio {...pagina} rotulo="clientes" />}
        </div>
      )}
    </>
  );
}
