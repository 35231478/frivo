"use client";

import Link from "next/link";
import { baixarPeloLink } from "@/lib/baixar-cliente";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, PieChart } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { serieGrafico } from "@/lib/ui/tokens";
import { LADOS_ANALISE, ROTULO_LADO, hrefCategoriaNoExtrato, type ItemCategoria, type LadoAnalise } from "@/lib/financeiro/analise-categorias";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { SemResultado } from "@/components/ui/sem-dado";

export interface AnaliseCategoriasViewProps {
  periodo: PeriodoTela;
  dias: { de: string; ate: string };
  lado: LadoAnalise;
  receitas: ItemCategoria[];
  despesas: ItemCategoria[];
  totalReceitas: number;
  totalDespesas: number;
  resultado: number;
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  contasParam: string;
  /** Voltar ao diário do mesmo mês e contas */
  hrefVoltar: string;
}

/**
 * Análise por categorias (docs/fluxo-extrato/proposta.md, Parte 4.3), o relatório avançado do fluxo de caixa. Sem o
 * print do Conta Azul: feita pelo rascunho, no padrão dele. O período, as contas e Realizado ou Previsto; as
 * receitas e as despesas por categoria, a maior primeiro, com a parte de cada uma no total; o resultado do período.
 * Cada categoria abre o extrato filtrado nela.
 */
export function AnaliseCategoriasView(p: AnaliseCategoriasViewProps) {
  const router = useRouter();
  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`/financeiro/fluxo-caixa/categorias${s ? `?${s}` : ""}`);
  };
  const exportar = () => { baixarPeloLink(`/api/financeiro/fluxo-caixa/exportar?visao=categorias&${new URLSearchParams(window.location.search)}`); };
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Link href={p.hrefVoltar} className="p-2 bg-surface-alt rounded-lg text-ink-muted hover:text-ink" aria-label="Voltar ao fluxo de caixa" data-voltar-fluxo><ArrowLeft className="w-5 h-5" /></Link>
          <h1 className="page-title">Análise por categorias</h1>
        </div>
        <button type="button" onClick={exportar} className={botao} data-exportar-analise><Download className="w-4 h-4" /> Exportar</button>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-analise>
        <BarraPeriodo periodo={p.periodo} navegar={navegar} />
        <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-surface-alt border border-surface-border sm:ml-auto" role="group" aria-label="Previsto ou realizado" data-lado-analise>
          {LADOS_ANALISE.map((l) => (
            <button key={l} type="button" onClick={() => navegar({ lado: l === "previsto" ? "previsto" : null })} aria-pressed={p.lado === l} data-lado={l}
              className={cn("px-3 py-1.5 text-sm font-medium rounded-md transition-colors", p.lado === l ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_LADO[l]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3" data-resumo-analise>
        <Numero rotulo="Receitas" valor={p.totalReceitas} dado="receitas" />
        <Numero rotulo="Despesas" valor={-p.totalDespesas} dado="despesas" />
        <Numero rotulo="Resultado" valor={p.resultado} dado="resultado" destaque />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Secao titulo="Receitas por categoria" itens={p.receitas} total={p.totalReceitas} cor={serieGrafico.serie1} tipo="ENTRADA" p={p} />
        <Secao titulo="Despesas por categoria" itens={p.despesas} total={p.totalDespesas} cor={serieGrafico.serie2} tipo="SAIDA" p={p} />
      </div>
    </div>
  );
}

function Numero({ rotulo, valor, dado, destaque }: { rotulo: string; valor: number; dado: string; destaque?: boolean }) {
  return (
    <div className="card px-4 py-3" data-numero={dado}>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={cn("text-lg font-semibold tabular-nums", destaque && valor < 0 ? "text-atrasado" : "text-ink")}>{formatarMoeda(valor)}</p>
    </div>
  );
}

function Secao({ titulo, itens, total, cor, tipo, p }: {
  titulo: string; itens: ItemCategoria[]; total: number; cor: string; tipo: "ENTRADA" | "SAIDA"; p: AnaliseCategoriasViewProps;
}) {
  const maior = Math.max(...itens.map((i) => i.valor), 0) || 1;
  return (
    <section id={tipo === "ENTRADA" ? "receitas" : "despesas"} className="card overflow-hidden scroll-mt-4" data-secao-analise={tipo === "ENTRADA" ? "receitas" : "despesas"}>
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-surface-border">
        <h2 className="text-sm font-semibold text-ink flex items-center gap-2"><PieChart className="w-4 h-4 text-ink-muted" /> {titulo}</h2>
        <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(total)}</span>
      </header>
      {itens.length === 0 ? (
        <SemResultado compacto periodo frase="Nenhum lançamento no período." data-secao-vazia />
      ) : (
        <ul className="divide-y divide-surface-border">
          {itens.map((i) => {
            const href = hrefCategoriaNoExtrato(i, tipo, { ...p.dias, contas: p.contasParam || null, lado: p.lado });
            const corpo = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 text-ink sm:truncate" title={i.nome}>{i.nome}</span>
                  <span className="shrink-0 tabular-nums text-ink"><span className="text-ink-muted mr-2">{i.percentual.toLocaleString("pt-BR")}%</span>{formatarMoeda(i.valor)}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-surface-alt overflow-hidden" aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${(i.valor / maior) * 100}%`, background: cor }} />
                </div>
              </>
            );
            return (
              <li key={i.nome} data-categoria-analise={i.nome}>
                {href
                  ? <Link href={href} className="block px-4 py-2.5 hover:bg-surface-alt/60" title={`${i.quantidade} ${i.quantidade === 1 ? "lançamento" : "lançamentos"}`}>{corpo}</Link>
                  : <div className="px-4 py-2.5" title={`${i.quantidade} ${i.quantidade === 1 ? "lançamento" : "lançamentos"}`}>{corpo}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
