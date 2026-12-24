"use client";

import Link from "next/link";
import { FileText, Package, ShoppingCart } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { DICA_DATA_COMPRA, URL_COMPRAS } from "@/lib/financeiro/compras-relatorio";
import {
  AJUDA_ITENS_COMPRA, ROTULO_VISAO_COMPRAS, SUB_VISAO_COMPRAS, TITULO_VISAO_COMPRAS, VISOES_COMPRAS, dataBrCompra, hrefComprasVisao, hrefDaCompra, unitarioDaCompra,
  type ItemCompra, type LinhaNotaCompra, type LinhaProdutoCompra, type VisaoCompras,
} from "@/lib/financeiro/compras-detalhe";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { NumeroRegistros } from "@/components/relatorios/numero-registros";
import { hrefDosRegistros } from "@/lib/relatorios/registros";
import { SemResultado } from "@/components/ui/sem-dado";

/** As quatro visões das compras (categorias, produtos, notas e itens), num seletor só */
export function VisoesCompras({ visao, navegar }: { visao: VisaoCompras; navegar: (m: Record<string, string | null>) => void }) {
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="O que ver" data-visao-compras>
      {VISOES_COMPRAS.map((v) => (
        <button key={v} type="button" onClick={() => navegar({ visao: v === "categorias" ? null : v, pagina: null })} aria-pressed={visao === v} data-visao={v}
          className={cn("px-2.5 sm:px-3 py-1 text-sm font-medium rounded-md transition-colors whitespace-nowrap", visao === v ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
          {ROTULO_VISAO_COMPRAS[v]}
        </button>
      ))}
    </div>
  );
}

type Pagina<T> = { linhas: T[]; linhasTotal: number; pagina: number; porPagina: number };
export interface ComprasDetalheViewProps {
  visao: Exclude<VisaoCompras, "categorias">;
  periodo: PeriodoTela;
  produtos: { linhas: LinhaProdutoCompra[]; total: { produtos: number; valor: number; notas: number; fornecedores: number }; comprado: number; semItens: { notas: number; valor: number } } | null;
  notas: (Pagina<LinhaNotaCompra> & { total: { notas: number; valor: number; fornecedores: number } }) | null;
  itens: (Pagina<ItemCompra> & { total: { itens: number; bruto: number; desconto: number; acrescimo: number; valor: number; notas: number }; comprado: number }) | null;
}

const valor = (v: number | null) => (v === null ? "–" : valorSemMoeda(v));
const qtd = (v: number, un: string) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`;
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
const th = "text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";
const thE = "text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap";
const tdE = "px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted";
const primeira = "sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-40 sm:min-w-[260px]";
const ICONE = { produtos: Package, notas: FileText, itens: ShoppingCart } as const;

/** Compras por produto, Relação das compras e Relação dos produtos comprados (lib/financeiro/compras-detalhe.ts) */
export function ComprasDetalheView(p: ComprasDetalheViewProps) {
  const navegar = useNavegarRelatorio(URL_COMPRAS);
  const params = { ...paramsDoPeriodo(p.periodo), visao: p.visao };
  const filtrar = (m: Record<string, string | null>) => navegar({ ...m, pagina: null });
  const Icone = ICONE[p.visao];

  return (
    <div className="space-y-3" data-relatorio-compras={p.visao}>
      <CabecalhoRelatorio id={`compras-${p.visao}`} icone={<Icone className="w-5 h-5 text-ink-muted" />} titulo={TITULO_VISAO_COMPRAS[p.visao]} sub={SUB_VISAO_COMPRAS[p.visao]} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-compras>
        <VisoesCompras visao={p.visao} navegar={navegar} />
        <BarraPeriodo atualizar periodo={p.periodo} navegar={filtrar} permitirTodos rotulo="Data" dica={DICA_DATA_COMPRA} />
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefComprasVisao(params, f)} /></div>
      </div>

      {p.produtos && <Produtos {...p.produtos} periodo={p.periodo} />}
      {p.notas && <Notas {...p.notas} navegar={navegar} />}
      {p.itens && <Itens {...p.itens} navegar={navegar} />}
    </div>
  );
}

function Produtos({ linhas, total, comprado, semItens, periodo }: NonNullable<ComprasDetalheViewProps["produtos"]> & { periodo: PeriodoTela }) {
  /** Cada compra de um produto (sem ele, as de todos) */
  const compras = (chave: string | null, medida: string | undefined, v: number, texto: string) => (
    <NumeroRegistros href={hrefDosRegistros({ fonte: "itens-compra", periodo, medida, valor: v, campos: chave ? { item: chave } : undefined })} valor={v} texto={texto} />
  );
  const maiorPct = Math.max(1, ...linhas.map((l) => l.percentual));
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-compras-produtos>
        <CartaoResumo rotulo="Total comprado" valor={valorSemMoeda(comprado)} forte data-cartao-compras="total" />
        <CartaoResumo rotulo="Produtos diferentes" valor={String(total.produtos)} sub={`${total.notas} ${total.notas === 1 ? "compra" : "compras"}`} data-cartao-compras="produtos" />
        <CartaoResumo rotulo="Fornecedores" valor={String(total.fornecedores)} data-cartao-compras="fornecedores" />
        <CartaoResumo rotulo="Compras sem itens" valor={valorSemMoeda(semItens.valor)} sub={`${semItens.notas} ${semItens.notas === 1 ? "compra" : "compras"}`} data-cartao-compras="sem-itens" />
      </div>
      {linhas.length === 0 ? <Vazio texto="Nenhuma compra com itens no período." /> : (
        <section className="card overflow-hidden" data-tabela-compras-produtos>
          <Titulo titulo="Por produto" contagem={`${linhas.length} ${linhas.length === 1 ? "produto" : "produtos"}`} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className={primeira}>Produto</th>
                  <th className={th}>Quantidade</th>
                  <th className={th}>Compras</th>
                  <th className={th}>Fornecedores</th>
                  <th className={th}>Valor</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border min-w-[180px]">% do total</th>
                  <th className={th}>Custo médio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.map((l) => (
                  <tr key={l.chave} className="hover:bg-surface-alt/40" data-produto-compra={l.chave}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">
                      {l.chave.startsWith("d:") ? l.nome : <Link href={`/estoque/${l.chave}`} className="hover:text-acento hover:underline">{l.nome}</Link>}
                    </th>
                    <td className={cn(celula, "text-ink-muted")}>{compras(l.chave, "quantidade", l.quantidade, qtd(l.quantidade, l.unidade))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{compras(l.chave, undefined, l.notas, String(l.notas))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.fornecedores}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{compras(l.chave, "liquido", l.valor, valor(l.valor))}</td>
                    <td className="px-3 py-2 border-l border-surface-border">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 rounded bg-surface-alt overflow-hidden" aria-hidden>
                          <div className="h-full rounded bg-primary-600" style={{ width: `${(l.percentual / maiorPct) * 100}%` }} />
                        </div>
                        <span className="w-12 text-right tabular-nums text-xs text-ink-muted">{pct(l.percentual)}</span>
                      </div>
                    </td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.custoMedio)}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-produto-compra="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className={celula} />
                  <td className={celula}>{compras(null, undefined, total.notas, String(total.notas))}</td>
                  <td className={celula}>{total.fornecedores}</td>
                  <td className={celula}>{compras(null, "liquido", total.valor, valor(total.valor))}</td>
                  <td className="px-3 py-2 border-l border-surface-border" />
                  <td className={celula} />
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function Notas({ linhas, linhasTotal, pagina, porPagina, total, navegar }: NonNullable<ComprasDetalheViewProps["notas"]> & { navegar: (m: Record<string, string | null>) => void }) {
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3" data-resumo-compras-notas>
        <CartaoResumo rotulo="Total comprado" valor={valorSemMoeda(total.valor)} forte data-cartao-compras="total" />
        <CartaoResumo rotulo="Compras" valor={String(total.notas)} data-cartao-compras="notas" />
        <CartaoResumo rotulo="Fornecedores" valor={String(total.fornecedores)} data-cartao-compras="fornecedores" />
      </div>
      {linhasTotal === 0 ? <Vazio texto="Nenhuma compra no período." /> : (
        <section className="card overflow-hidden" data-tabela-compras-notas>
          <Titulo titulo="Compras" contagem={`${linhasTotal} ${linhasTotal === 1 ? "compra" : "compras"}`} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr><th className={primeira}>Fornecedor</th><th className={thE}>Data</th><th className={thE}>Nota ou pedido</th><th className={thE}>Categoria</th><th className={th}>Itens</th><th className={th}>Valor</th></tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.map((l) => (
                  <tr key={l.notaId} className="hover:bg-surface-alt/40" data-nota-compra={l.notaId}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">{l.fornecedor}</th>
                    <td className={cn(tdE, "tabular-nums")}>{dataBrCompra(l.dia)}</td>
                    <td className={tdE}><Link href={hrefDaCompra(l)} className="hover:text-acento hover:underline">{l.numero}</Link></td>
                    <td className={tdE}>{l.categoria}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.itens}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(l.valor)}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-nota-compra="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className="border-l border-surface-border" colSpan={4} />
                  <td className={celula}>{valor(total.valor)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <Paginacao total={linhasTotal} pagina={pagina} porPagina={porPagina} rotulo="compras" onNavegar={(m) => navegar(m)} />
        </section>
      )}
    </>
  );
}

function Itens({ linhas, linhasTotal, pagina, porPagina, total, comprado, navegar }: NonNullable<ComprasDetalheViewProps["itens"]> & { navegar: (m: Record<string, string | null>) => void }) {
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3" data-resumo-compras-itens>
        <CartaoResumo rotulo="Valor dos itens" valor={valorSemMoeda(total.valor)} sub={`de ${valorSemMoeda(comprado)} comprados`} forte data-cartao-compras="total" />
        <CartaoResumo rotulo="Itens" valor={String(total.itens)} sub={`${total.notas} ${total.notas === 1 ? "compra" : "compras"}`} data-cartao-compras="itens" />
      </div>
      {linhasTotal === 0 ? <Vazio texto="Nenhum item no período." /> : (
        <section className="card overflow-hidden" data-tabela-compras-itens>
          <Titulo titulo="Itens das compras" contagem={`${linhasTotal} ${linhasTotal === 1 ? "item" : "itens"}`} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr><th className={primeira}>Produto</th><th className={thE}>Data</th><th className={thE}>Nota ou pedido</th><th className={thE}>Fornecedor</th><th className={th}>Quantidade</th><th className={th}>Valor unitário</th><th className={th}>Valor bruto</th><th className={th}>Desconto</th><th className={th}>Frete e outros</th><th className={th}>Valor líquido</th></tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {linhas.map((l) => (
                  <tr key={`${l.notaId}-${l.numeroItem}`} className="hover:bg-surface-alt/40" data-item-compra>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">{l.nome}</th>
                    <td className={cn(tdE, "tabular-nums")}>{dataBrCompra(l.dia)}</td>
                    <td className={tdE}><Link href={hrefDaCompra(l)} className="hover:text-acento hover:underline">{l.numero}</Link></td>
                    <td className={tdE}>{l.fornecedor}</td>
                    <td className={cn(celula, "text-ink-muted")}>{qtd(l.quantidade, l.unidade)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(unitarioDaCompra(l))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.bruto)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.desconto)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.acrescimo)}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(l.valor)}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-item-compra="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className="border-l border-surface-border" colSpan={5} />
                  <td className={celula}>{valor(total.bruto)}</td>
                  <td className={celula}>{valor(total.desconto)}</td>
                  <td className={celula}>{valor(total.acrescimo)}</td>
                  <td className={celula}>{valor(total.valor)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <Paginacao total={linhasTotal} pagina={pagina} porPagina={porPagina} rotulo="itens" onNavegar={(m) => navegar(m)} />
        </section>
      )}
    </>
  );
}

function Titulo({ titulo, contagem }: { titulo: string; contagem: string }) {
  return (
    <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">{titulo} <Dica rotulo="O valor de cada item" texto={AJUDA_ITENS_COMPRA} /></h2>
      <span className="text-xs text-ink-muted">{contagem}</span>
    </div>
  );
}

const Vazio = ({ texto }: { texto: string }) => <div className="card"><SemResultado periodo frase={texto} data-vazio /></div>;
