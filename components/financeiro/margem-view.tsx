"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Percent, X } from "lucide-react";
import { PaginacaoRelatorio } from "@/components/relatorios/paginacao-relatorio";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  ROTULO_VISAO, SINGULAR_VISAO, SUB_MARGEM, visaoNaFrase, TITULO_MARGEM, colunasMargem, visoesPermitidas, hrefMargem, rotuloMesLongo,
  type ColunaMargem, type EntidadeMargem, type LinhaMargem, type MesMargem, type ValoresMargem, type VisaoMargem,
} from "@/lib/financeiro/margem";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";

export interface MargemViewProps {
  periodo: PeriodoTela;
  visao: VisaoMargem;
  /** Tem Custo de pessoal: vê a visão por técnico */
  verFolha?: boolean;
  linhas: LinhaMargem[];
  /** A página da lista (lib/relatorios/pagina.ts): as linhas acima são só as dela; os totais são de todas */
  pagina?: { pagina: number; porPagina: number; total: number };
  total: ValoresMargem;
  meses: MesMargem[];
  item: EntidadeMargem | null;
}

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
/** Como a receita chega em cada linha, quando não é óbvio */
const DICA_VISAO: Partial<Record<VisaoMargem, string>> = {
  os: "A mensalidade do contrato não pertence a uma OS: entra em Por contrato e em Por cliente.",
  cliente: "Todas as contas a receber do cliente, com a mensalidade do contrato, menos os custos das OS e das obras dele.",
  tecnico: "Receita, material e despesa de cada OS divididos pelas horas de quem trabalhou nela. A mão de obra é o custo da própria pessoa. A mensalidade do contrato não entra.",
};
/** Uma ⓘ só por título: o que vale para toda visão e, depois, o que é da visão aberta */
const DICA_VALORES = "Receita pela competência e material pelo custo de compra na data; mão de obra são as horas concluídas × o custo por hora de quem trabalhou. Despesa de campo entra quando aprovada, e terceiros, pelas contas a pagar da obra.";
const dicaValores = (v: VisaoMargem) => [DICA_VALORES, DICA_VISAO[v]].filter(Boolean).join(" ");

/** Uma célula de valor: o custo com o sinal (como a DRE), o lucro e a margem negativos em vermelho */
function Celula({ c, v, forte }: { c: ColunaMargem; v: ValoresMargem; forte?: boolean }) {
  const x = v[c.chave];
  const negativo = typeof x === "number" && x < 0 && (c.chave === "lucro" || c.chave === "margem");
  return (
    <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", negativo && "text-atrasado", c.custo && "text-ink-muted", forte && "font-semibold", c.chave === "lucro" && "bg-surface-alt/40")}
      data-margem={c.chave}>
      {c.tipo === "percentual" ? pct(x) : x === null ? "–" : valorSemMoeda(c.custo ? -x || 0 : x)}
    </td>
  );
}

/**
 * Margem (lib/financeiro/margem.ts), no visual dos relatórios: o período, a visão (OS, obra, contrato, cliente ou
 * técnico), a tabela com a receita, cada custo, o lucro bruto e a margem, e o mês a mês (de todas as linhas, ou da
 * escolhida com o clique). O Exportar leva as duas tabelas.
 */
export function MargemView(p: MargemViewProps) {
  const quadro = useQuadroRelatorio({ titulo: TITULO_MARGEM });
  const meses = useQuadroRelatorio({ titulo: "Lucro bruto e margem por mês" });
  const router = useRouter();
  const sp = useSearchParams();
  const cols = colunasMargem(p.visao);
  const params = {
    visao: p.visao, item: p.item?.id ?? null,
    mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null,
  };
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    // O padrão da tela é o ano: o período escolhido vai na URL
    if (!["mes", "de", "ate", "periodo"].some((k) => q.get(k)) && params.periodo) q.set("periodo", params.periodo);
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    // Escolher uma linha fica na mesma página; outro filtro volta para a primeira
    if (!("item" in m)) q.delete("pagina");
    const s = q.toString();
    router.push(`${hrefMargem()}${s ? `?${s}` : ""}`);
  };
  const nome = SINGULAR_VISAO[p.visao];
  const vazio = p.linhas.length === 0;
  const mesesComValor = p.meses.filter((m) => m.receita || m.custo);

  return (
    <div className="space-y-3" data-relatorio-margem>
      <CabecalhoRelatorio id="margem" icone={<Percent className="w-5 h-5 text-ink-muted" />} titulo={TITULO_MARGEM} sub={SUB_MARGEM} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-margem>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo="Período" dica="A receita pela competência das contas, como a DRE; os custos pela data do consumo, da atividade ou da despesa." />
        <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border min-h-9" role="group" aria-label="Visão" data-visao-margem>
          {visoesPermitidas(!!p.verFolha).map((v) => (
            <button key={v} type="button" onClick={() => navegar({ visao: v === "os" ? null : v, item: null })} aria-pressed={p.visao === v} data-visao={v}
              className={cn("px-3 py-1 text-sm font-medium rounded-md transition-colors", p.visao === v ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_VISAO[v]}
            </button>
          ))}
        </div>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefMargem(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4" data-resumo-margem>
        {[
          { k: "receita", rotulo: "Receita", v: valorSemMoeda(p.total.receita) },
          { k: "custo", rotulo: "Custo total", v: valorSemMoeda(-p.total.custo || 0) },
          { k: "lucro", rotulo: "Lucro bruto", v: valorSemMoeda(p.total.lucro), neg: p.total.lucro < 0 },
          { k: "margem", rotulo: "Margem", v: pct(p.total.margem), neg: (p.total.margem ?? 0) < 0 },
        ].map((c) => (
          <div key={c.k} className="card px-4 py-3" data-total-margem={c.k}>
            <p className="text-xs text-ink-muted">{c.rotulo}</p>
            <p className={cn("text-lg font-semibold tabular-nums text-ink", c.neg && "text-atrasado")}>{c.v}</p>
          </div>
        ))}
      </div>

      <div {...quadro.cartao}>
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink" data-legenda-margem>
            Margem {visaoNaFrase(p.visao)}
            <Dica rotulo="De onde vem cada valor" texto={dicaValores(p.visao)} />
          </h2>
          {!vazio && <p className="text-xs text-ink-muted max-sm:text-right" data-aviso-linha><span className="lg:hidden">Toque</span><span className="max-lg:hidden">Clique</span> na linha para ver o mês a mês</p>}
        </div>
        {vazio ? (
          <SemResultado periodo frase="Nenhuma receita nem custo neste período." data-vazio />
        ) : (
          <>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm" data-tabela-margem>
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:w-auto sm:min-w-[260px]">{nome}</th>
                  {cols.map((c) => <th key={c.chave} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => {
                  const escolhida = p.item?.id === l.id;
                  return (
                    <tr key={l.id} className={cn("cursor-pointer hover:bg-surface-alt/40", escolhida && "bg-surface-alt/60")} data-linha-margem={l.id} aria-selected={escolhida}
                      onClick={() => navegar({ item: escolhida ? null : l.id })}>
                      <th scope="row" className={cn("sticky left-0 z-10 text-left px-3 py-2 font-normal max-sm:w-36 max-sm:text-xs", escolhida ? "bg-surface-alt" : "bg-white")}>
                        {l.href ? (
                          <Link href={l.href} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:text-acento hover:underline" data-abrir-entidade>{l.rotulo}</Link>
                        ) : <span className="font-medium text-ink">{l.rotulo}</span>}
                        {l.detalhe && <span className="block text-xs text-ink-muted sm:truncate max-w-[9rem] sm:max-w-[22rem]">{l.detalhe}</span>}
                      </th>
                      {cols.map((c) => <Celula key={c.chave} c={c} v={l} />)}
                    </tr>
                  );
                })}
                <tr className="bg-surface-alt/40 font-semibold" data-linha-margem="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 font-[inherit] text-ink max-sm:text-xs">Total</th>
                  {cols.map((c) => <Celula key={c.chave} c={c} v={p.total} forte />)}
                </tr>
              </tbody>
            </table>
          </div>
          </>
        )}
        {!vazio && p.pagina && <PaginacaoRelatorio {...p.pagina} rotulo="linhas" />}
      </div>

      {!vazio && (
        <div {...meses.cartao} data-mes-a-mes>
          <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border flex-wrap">
            <h2 className="text-sm font-semibold text-ink">Lucro bruto e margem por mês</h2>
            {p.item ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-alt border border-surface-border pl-3 pr-1 py-0.5 text-xs text-ink" data-item-margem={p.item.id}>
                {p.item.rotulo}
                <button type="button" onClick={() => navegar({ item: null })} className="p-0.5 rounded-full hover:bg-white text-ink-muted" aria-label="Ver todas" data-limpar-item><X className="w-3.5 h-3.5" /></button>
              </span>
            ) : <span className="text-xs text-ink-muted">Todas as linhas {visaoNaFrase(p.visao)}</span>}
          </div>
          {meses.barra}
          <div {...meses.rolagem}>
            <table className="min-w-full text-sm" data-tabela-meses>
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-28 sm:min-w-[160px]">Mês</th>
                  {cols.map((c) => <th key={c.chave} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.meses.map((m) => (
                  <tr key={m.mes} className={cn(!m.receita && !m.custo && "text-ink-subtle")} data-mes-margem={m.mes}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal text-ink whitespace-nowrap max-sm:text-xs" title={rotuloMesLongo(m.mes)}>{m.rotulo}</th>
                    {cols.map((c) => <Celula key={c.chave} c={c} v={m} />)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mesesComValor.length === 0 && <p className="px-3 py-3 text-xs text-ink-muted" data-sem-mes>Esta linha não tem valor neste período.</p>}
        </div>
      )}
    </div>
  );
}
