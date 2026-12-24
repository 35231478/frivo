"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_BAIXAS, LADOS_BAIXAS, ROTULO_LADO_BAIXAS, SUB_BAIXAS, TITULO_LADO_BAIXAS, colunasBaixas, dataBaixa, hrefBaixas, nomeDaPessoa, rotuloForma,
  type BaixaAnalise, type ColunaBaixas, type ContaBaixas, type LadoBaixas, type ValoresBaixas,
} from "@/lib/financeiro/baixas";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { pilulasEmUso, useMaisFiltrosCelular } from "@/components/relatorios/mais-filtros-celular";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";

export interface BaixasViewProps {
  periodo: PeriodoTela;
  lado: LadoBaixas;
  /** Os lados que a pessoa vê (o receber com o Contas a receber, o pagar com o Contas a pagar) */
  lados: LadoBaixas[];
  conta: string | null;
  contas: { id: string; nome: string }[];
  /** As baixas da página (lib/relatorios/pagina.ts); `total` e `porConta` são de todas */
  linhas: BaixaAnalise[];
  total: ValoresBaixas;
  porConta: ContaBaixas[];
  pagina?: { pagina: number; porPagina: number; total: number };
  base?: Base;
  filtros?: FiltroMontado[];
}

const valor = valorSemMoeda;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";

/**
 * Análise de pagamentos e recebimentos (lib/financeiro/baixas.ts), no visual dos relatórios: o período pela data da
 * baixa, Recebimentos ou Pagamentos, a conta; o total de cada conta e cada baixa com a parcela, os juros, a multa, o
 * desconto, a tarifa e o que entrou ou saiu. O Exportar leva as duas tabelas.
 */
export function BaixasView(p: BaixasViewProps) {
  const contas = useQuadroRelatorio({ titulo: TITULO_LADO_BAIXAS[p.lado] });
  const lista = useQuadroRelatorio({ titulo: TITULO_LADO_BAIXAS[p.lado] });
  const router = useRouter();
  const sp = useSearchParams();
  const cols = colunasBaixas(p.lado);
  const base = p.base ?? "baixa", filtros = p.filtros ?? [];
  const params = {
    lado: p.lado, conta: p.conta, base, filtros: filtrosParaUrl(filtros),
    mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null,
  };
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    q.delete("pagina"); // outro filtro: volta para a primeira página
    const s = q.toString();
    router.push(`${hrefBaixas()}${s ? `?${s}` : ""}`);
  };
  const receber = p.lado === "receber";
  const vazio = p.linhas.length === 0;
  const juros = Math.round((p.total.juros + p.total.multa) * 100) / 100;
  const cards = [
    { k: "principal", rotulo: "Valor das parcelas", v: valor(p.total.principal), sub: `${p.total.quantidade} ${p.total.quantidade === 1 ? "baixa" : "baixas"}` },
    { k: "juros", rotulo: "Juros e multa", v: valor(juros) },
    { k: "desconto", rotulo: receber ? "Descontos e tarifas" : "Descontos", v: valor(receber ? p.total.desconto + p.total.tarifa : p.total.desconto) },
    { k: "liquido", rotulo: receber ? "Recebido" : "Pago", v: valor(p.total.liquido), forte: true },
  ];

  const Valores = ({ v, forte }: { v: ValoresBaixas | BaixaAnalise; forte?: boolean }) => (
    <>{cols.map((c: ColunaBaixas) => (
      <td key={c.chave} className={cn(celula, c.chave === "liquido" && "bg-surface-alt/40 font-medium text-ink", forte && "font-semibold", c.chave !== "liquido" && c.chave !== "principal" && "text-ink-muted")} data-baixa-valor={c.chave}>
        {valor(v[c.chave])}
      </td>
    ))}</>
  );

  const mais = useMaisFiltrosCelular(Number(base !== "baixa") + Number(!!p.conta) + pilulasEmUso(filtros));
  return (
    <div className="space-y-3" data-relatorio-baixas={p.lado}>
      <CabecalhoRelatorio id={p.lado === "pagar" ? "baixas-pagar" : "baixas"} titulo={TITULO_LADO_BAIXAS[p.lado]} sub={SUB_BAIXAS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-baixas>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo={base === "baixa" ? "Data da baixa" : ROTULO_BASE[base]} dica="O dia em que o dinheiro entrou ou saiu (o recebimento ou o pagamento informado). Estornos não entram." />
        {p.lados.length > 1 && (
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border h-9" role="group" aria-label="Recebimentos ou pagamentos" data-lado-baixas>
            {LADOS_BAIXAS.filter((l) => p.lados.includes(l)).map((l) => (
              <button key={l} type="button" onClick={() => navegar({ lado: l, conta: null, ...Object.fromEntries(Object.keys(filtrosParaUrl(filtros)).map((k) => [k, null])) })} aria-pressed={p.lado === l} data-lado={l}
                className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors", p.lado === l ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
                {ROTULO_LADO_BAIXAS[l]}
              </button>
            ))}
          </div>
        )}
        {mais.botao}
        <div {...mais.campos}>
        <FiltrarPeriodoPor base={base} padrao="baixa" navegar={navegar} />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Conta
          <select value={p.conta ?? ""} onChange={(e) => navegar({ conta: e.target.value || null })} className="h-9 w-56 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink" data-filtro-conta>
            <option value="">Todas as contas</option>
            {p.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        </div>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefBaixas(params, f)} /></div>
      </div>

      {filtros.length > 0 && <div {...mais.pilulas}><FaixaPilulas filtros={filtros} navegar={navegar} /></div>}

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-baixas>
        {cards.map((c) => (
          <div key={c.k} className="card px-4 py-3" data-total-baixas={c.k}>
            <p className="text-xs text-ink-muted">{c.rotulo}</p>
            <p className={cn("text-lg font-semibold tabular-nums text-ink", c.forte && "text-acento")}>{c.v}</p>
            {c.sub && <p className="text-xs text-ink-muted">{c.sub}</p>}
          </div>
        ))}
      </div>

      {vazio ? (
        <div className="card"><SemResultado periodo frase={`Nenhum ${receber ? "recebimento" : "pagamento"} neste período${p.conta ? " nesta conta" : ""}.`} data-vazio /></div>
      ) : (
        <>
          <div {...contas.cartao} data-por-conta>
            <div className="px-3 py-2 border-b border-surface-border">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                Por conta
                <Dica rotulo="Como cada valor é calculado" texto={AJUDA_BAIXAS[p.lado]} />
              </h2>
            </div>
            {contas.barra}
            <div {...contas.rolagem}>
              <table className="min-w-full text-sm" data-tabela-por-conta>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[220px]">Conta</th>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Baixas</th>
                    {cols.map((c) => <th key={c.chave} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{c.titulo}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.porConta.map((c) => (
                    <tr key={c.id} data-conta-baixas={c.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-medium text-ink max-sm:text-xs">{c.nome}</th>
                      <td className={cn(celula, "text-ink-muted")}>{c.valores.quantidade}</td>
                      <Valores v={c.valores} />
                    </tr>
                  ))}
                  <tr className="bg-surface-alt/40 font-semibold" data-conta-baixas="total">
                    <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                    <td className={celula}>{p.total.quantidade}</td>
                    <Valores v={p.total} forte />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div {...lista.cartao} data-lista-baixas>
            <div className="px-3 py-2 border-b border-surface-border">
              <h2 className="text-sm font-semibold text-ink">{ROTULO_LADO_BAIXAS[p.lado]} do período</h2>
            </div>
            {lista.barra}
            <div {...lista.rolagem}>
              <table className="min-w-full text-sm" data-tabela-baixas>
                <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-24">Data</th>
                    <th className="text-left font-semibold px-3 py-2 min-w-[220px]">{nomeDaPessoa(p.lado)} e descrição</th>
                    <th className="text-left font-semibold px-3 py-2 min-w-[150px]">Categoria</th>
                    <th className="text-left font-semibold px-3 py-2 min-w-[140px]">Centro de custo</th>
                    <th className="text-left font-semibold px-3 py-2 whitespace-nowrap">Conta</th>
                    <th className="text-left font-semibold px-3 py-2">Forma</th>
                    {cols.map((c) => <th key={c.chave} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{c.titulo}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {p.linhas.map((b) => (
                    <tr key={b.id} className="hover:bg-surface-alt/40" data-baixa={b.id}>
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 tabular-nums whitespace-nowrap text-ink max-sm:text-xs">{dataBaixa(b.dia)}</td>
                      <td className="px-3 py-2">
                        {b.href
                          ? <Link href={b.href} className="font-medium text-ink hover:text-acento hover:underline" data-abrir-baixa>{b.nome || "Sem nome"}</Link>
                          : <span className="font-medium text-ink">{b.nome}</span>}
                        <span className="block text-xs text-ink-muted max-sm:line-clamp-2 sm:truncate max-w-[18rem] min-[1600px]:max-w-[26rem]">{b.descricao}</span>
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{b.categoria || "–"}</td>
                      <td className="px-3 py-2 text-ink-muted">{b.centro || "–"}</td>
                      <td className="px-3 py-2 text-ink-muted whitespace-nowrap">{b.contaNome}</td>
                      <td className="px-3 py-2 text-ink-muted whitespace-nowrap">{rotuloForma(b.forma) || "–"}</td>
                      <Valores v={b} />
                    </tr>
                  ))}
                  <tr className="bg-surface-alt/40 font-semibold" data-baixa="total">
                    <td className="sticky left-0 z-10 bg-surface-alt px-3 py-2 text-ink max-sm:text-xs" colSpan={1}>Total</td>
                    <td className="px-3 py-2 text-ink-muted font-normal" colSpan={5}>{p.total.quantidade.toLocaleString("pt-BR")} {p.total.quantidade === 1 ? "baixa" : "baixas"}</td>
                    <Valores v={p.total} forte />
                  </tr>
                </tbody>
              </table>
            </div>
            {p.pagina && <PaginacaoRelatorio {...p.pagina} rotulo={p.lado === "receber" ? "recebimentos" : "pagamentos"} />}
          </div>
        </>
      )}
    </div>
  );
}
