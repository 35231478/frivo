"use client";

import { Fragment, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { analiseVertical, type BaseDre, type LinhaEstruturaDre, type ValoresDre } from "@/lib/financeiro/dre";
import {
  COLUNAS_RESUMO_CENTROS, LINHA_DO_RESUMO, SUB_DRE_CENTROS, SUB_VISAO_CENTROS, hrefDreCentros, hrefValorDreCentros, tituloDreCentros, type ColunaCentro, type ResumoCentro,
} from "@/lib/financeiro/dre-centros";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { FaixaPilulas } from "@/components/relatorios/pilulas-filtro";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { GavetaLancamentosDoValor, ValorClicavel } from "@/components/relatorios/lancamentos-valor";
import { SemResultado } from "@/components/ui/sem-dado";

export interface DreCentrosViewProps {
  periodo: PeriodoTela;
  colunas: ColunaCentro[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  resumo: ResumoCentro[];
  quantidade: number;
  comRateio: number;
  base?: BaseDre;
  filtros?: FiltroMontado[];
}

const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

/**
 * DRE por centro de custo (lib/financeiro/dre-centros.ts), no visual da DRE: o período (o mesmo seletor das listas),
 * o resultado de cada centro (ou obra) e a DRE com um centro por coluna e o total no fim, que abre os grupos e as
 * categorias. Cada valor abre os lançamentos que o formam. O Exportar leva as duas tabelas (PDF, planilha e CSV).
 */
export function DreCentrosView(p: DreCentrosViewProps) {
  const router = useRouter();
  const sp = useSearchParams();
  const base = p.base ?? "competencia", caixa = base === "caixa", filtros = p.filtros ?? [], titulo = tituloDreCentros(base);
  const [av, setAv] = useState(false);
  const [valorAberto, setValorAberto] = useState<string | null>(null);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const secoes = p.linhas.flatMap((l) => (l.tipo === "secao" ? [l.secao] : []));
  // Período sem lançamentos: nenhuma seção tem grupo para abrir, e o menu Expandir/Recolher não faria nada
  const temOQueAbrir = secoes.some((s) => s.grupos.length > 0);
  const tudo = () => new Set<string>([...secoes.map((s) => s.id), ...secoes.flatMap((s) => s.grupos.map((g) => g.id))]);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const colunas = [...p.colunas.map((c, i) => ({ i, id: c.id, rotulo: c.nome, inativo: !c.ativo })), { i: p.colunas.length, id: "total", rotulo: "Total", inativo: false }];
  const total = p.colunas.length;
  const params = { mes: p.periodo.mes, de: p.periodo.de, ate: p.periodo.ate, periodo: p.periodo.tipo === "mes" || p.periodo.tipo === "intervalo" ? null : p.periodo.tipo, ref: p.periodo.ref ?? null, regime: base, filtros: filtrosParaUrl(filtros) };

  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v === null || v === "") q.delete(k); else q.set(k, v); }
    const s = q.toString();
    router.push(`${hrefDreCentros()}${s ? `?${s}` : ""}`);
  };

  /** O valor que cada linha do resumo tira da DRE: só abre quando é o da linha (o total fora de Configurar DRE não abre) */
  const valorDaLinha = (id: string | undefined, i: number) => { const l = id ? p.linhas.find((x) => (x.tipo === "secao" ? x.secao.id : x.id) === id) : null; return l ? (l.tipo === "secao" ? l.secao.valores[i] : l.valores[i]) : null; };

  const celulas = (valores: ValoresDre, chave: string, rotulo: string, destaque?: boolean) => colunas.map((c) => (
    <Fragment key={`${chave}-${c.i}`}>
      <td className={cn("px-3 py-1.5 text-right tabular-nums whitespace-nowrap border-l border-surface-border", destaque && valores[c.i] < 0 && "text-atrasado", c.i === total && "bg-surface-alt/60")}
        data-coluna={c.i} data-valor-dre data-total-preso={c.i === total ? "" : undefined}>
        <ValorClicavel valor={valores[c.i]} texto={valorSemMoeda(valores[c.i])} rotulo={`${rotulo}, ${c.rotulo}`} onAbrir={() => setValorAberto(hrefValorDreCentros(params, chave, c.id))} />
      </td>
      {av && <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-xs text-ink-muted" data-av>{pct(analiseVertical(valores[c.i], p.receitaBruta[c.i]))}</td>}
    </Fragment>
  ));

  const vazio = p.quantidade === 0;
  const quadro = useQuadroRelatorio({ titulo, niveis: { algumAberto: abertos.size > 0, expandir: () => setAbertos(tudo()), recolher: () => setAbertos(new Set()) } });

  return (
    <div className="space-y-3" data-relatorio-dre-centros>
      <CabecalhoRelatorio id={caixa ? "visao-caixa-centro" : "dre-centro-custo"} titulo={titulo} sub={caixa ? SUB_VISAO_CENTROS : SUB_DRE_CENTROS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-dre-centros>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} rotulo={caixa ? "Data da baixa" : "Competência"} dica={caixa ? "Pela data em que o dinheiro entrou ou saiu, como a Visão de caixa." : "Pela data de competência dos lançamentos, como a DRE."} />
        <label className="inline-flex items-center gap-2 text-sm text-ink h-9">
          <input type="checkbox" checked={av} onChange={(e) => setAv(e.target.checked)} data-analise-vertical /> Análise vertical
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefDreCentros(params, f)} /></div>
      </div>

      <FaixaPilulas filtros={filtros} navegar={navegar} />

      {/* O resultado de cada centro de custo (a obra, na empresa que usa um centro por obra) */}
      <div className="card overflow-hidden" data-resumo-centros>
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
          <h2 className="text-sm font-semibold text-ink">Resultado por centro de custo</h2>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted" data-legenda-rateio>
            {p.comRateio > 0 ? `${p.comRateio} ${p.comRateio === 1 ? "conta dividida" : "contas divididas"} pelo rateio` : "Pelo centro de custo de cada conta"}
            <Dica rotulo="Como cada conta entra" texto="A conta com rateio entra dividida entre as categorias e os centros de custo do rateio, na proporção salva. As margens são sobre a receita líquida." />
          </p>
        </div>
        {vazio ? (
          <SemResultado periodo frase="Nenhum lançamento neste período." data-vazio />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-32 sm:w-auto sm:min-w-[200px]">Centro de custo</th>
                  {COLUNAS_RESUMO_CENTROS.map((c) => <th key={c.chave} className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {colunas.map((col) => {
                  const r = p.resumo[col.i];
                  const ehTotal = col.i === total;
                  return (
                    <tr key={col.i} className={cn(ehTotal && "bg-surface-alt/40 font-semibold")} data-resumo-centro={ehTotal ? "total" : p.colunas[col.i].id}>
                      <th scope="row" className={cn("sticky left-0 z-10 text-left px-3 py-2 sm:whitespace-nowrap text-ink font-[inherit] max-sm:w-32 max-sm:text-xs", ehTotal ? "bg-surface-alt" : "bg-white")}>
                        {col.rotulo}{col.inativo && <span className="ml-1.5 text-xs text-ink-subtle">(inativo)</span>}
                      </th>
                      {COLUNAS_RESUMO_CENTROS.map((c) => {
                        const v = r[c.chave], linha = LINHA_DO_RESUMO[c.chave];
                        return (
                          <td key={c.chave} className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border", typeof v === "number" && v < 0 && (c.chave === "lucroBruto" || c.chave === "resultadoLiquido" || c.tipo === "percentual") && "text-atrasado")}
                            data-resumo={c.chave}>
                            {c.tipo === "percentual" ? pct(v) : v === null ? "–" : linha && valorDaLinha(linha, col.i) === v
                              ? <ValorClicavel valor={v} texto={valorSemMoeda(v)} rotulo={`${c.titulo}, ${col.rotulo}`} onAbrir={() => setValorAberto(hrefValorDreCentros(params, linha, col.id))} />
                              : valorSemMoeda(v)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div {...quadro.cartao}>
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-surface-border">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink" data-legenda-dre>
            {titulo}
            <Dica rotulo="De onde vem cada seção" texto="A seção de cada valor vem do grupo da categoria no plano (3.01, 4.01…), como na DRE. O total fecha com o relatório do mesmo período." />
          </h2>
          {temOQueAbrir && (
            <MenuAcoes rotulo="Expandir ou recolher" largura="min-w-48" dadosGatilho={{ "data-expandir": "menu" }} classeGatilho={cn(botao, "max-lg:hidden")}
              gatilho={<><ChevronsUpDown className="w-4 h-4" /> Expandir/Recolher <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="expandir-tudo" icone={ChevronsUpDown} onClick={() => { fechar(); setAbertos(tudo()); }}>Expandir tudo</ItemMenu>
                  <ItemMenu id="recolher-tudo" icone={ChevronsDownUp} onClick={() => { fechar(); setAbertos(new Set()); }}>Recolher tudo</ItemMenu>
                </>
              )}
            </MenuAcoes>
          )}
        </div>
        {quadro.barra}
        <div {...quadro.rolagem}>
          <table className="min-w-full text-sm" data-tabela-dre-centros>
            <thead className="bg-surface-alt/60 text-xs text-ink-muted">
              <tr>
                <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 max-sm:px-2 py-2 max-sm:!min-w-40 sm:min-w-[260px]">Descrição</th>
                {colunas.map((c) => (
                  <Fragment key={c.i}>
                    <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap" data-coluna-centro={c.i} data-total-preso={c.i === total ? "" : undefined}>{c.rotulo}</th>
                    {av && <th className="text-right font-medium px-2 py-2 whitespace-nowrap">AV%</th>}
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {p.linhas.map((l) => {
                if (l.tipo === "resultado") {
                  return (
                    <tr key={l.id} className="bg-surface-alt/40 font-semibold" data-resultado-dre={l.resultado}>
                      <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 max-sm:px-2 py-2 font-[inherit] sm:whitespace-nowrap text-ink max-sm:text-xs">{l.rotulo}</th>
                      {celulas(l.valores, l.id, l.rotulo, true)}
                    </tr>
                  );
                }
                const s = l.secao;
                const aberto = abertos.has(s.id);
                return (
                  <Fragment key={s.id}>
                    <tr className={cn("font-semibold", s.secao === "FORA" && "text-ink-muted")} data-secao-dre={s.secao}>
                      <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 max-sm:px-2 py-2 font-[inherit] sm:whitespace-nowrap max-sm:text-xs">
                        {s.grupos.length ? (
                          <button type="button" onClick={() => alternar(s.id)} className="inline-flex items-center gap-1.5 max-sm:gap-0.5 text-left text-ink hover:text-acento" aria-expanded={aberto} data-abrir-secao={s.secao}>
                            {aberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {s.rotulo}
                          </button>
                        ) : <span className="text-ink max-sm:block max-sm:pl-4 sm:pl-[1.375rem]">{s.rotulo}</span>}
                      </th>
                      {celulas(s.valores, s.id, s.rotulo)}
                    </tr>
                    {aberto && s.grupos.map((g) => {
                      const gAberto = abertos.has(g.id);
                      return (
                        <Fragment key={g.id}>
                          <tr className="font-medium" data-grupo-dre={g.rotulo}>
                            <th scope="row" className="sticky left-0 z-10 bg-white text-left font-[inherit] max-sm:pl-4 max-sm:pr-2 sm:pl-8 sm:pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs">
                              <button type="button" onClick={() => alternar(g.id)} className="inline-flex items-center gap-1.5 max-sm:gap-0.5 text-left text-ink hover:text-acento" aria-expanded={gAberto} data-abrir-grupo-dre={g.rotulo}>
                                {gAberto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />} {g.rotulo}
                              </button>
                            </th>
                            {celulas(g.valores, g.id, g.rotulo)}
                          </tr>
                          {gAberto && g.categorias.map((c) => (
                            <tr key={c.id} data-categoria-dre={c.rotulo}>
                              <th scope="row" className="sticky left-0 z-10 bg-white text-left font-normal text-ink-muted max-sm:pl-8 max-sm:pr-2 sm:pl-[4.25rem] sm:pr-3 py-1.5 sm:whitespace-nowrap max-sm:text-xs">{c.rotulo}</th>
                              {celulas(c.valores, c.id, c.rotulo)}
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <GavetaLancamentosDoValor url={valorAberto} onFechar={() => setValorAberto(null)} />
    </div>
  );
}
