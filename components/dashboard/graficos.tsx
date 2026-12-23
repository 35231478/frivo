"use client";

import { useState } from "react";
import Link from "next/link";
import { cn, formatarMoeda } from "@/lib/utils";
import { neutro, serieGrafico } from "@/lib/ui/tokens";
import { escalaEixo, moedaCurta } from "@/lib/financeiro/grafico-meses";
import { escalaComSinal, hrefDiaNoExtrato, type DiaFluxo } from "@/lib/financeiro/fluxo-diario";
import { hrefFaturamentoMes, VALOR_OCULTO } from "@/lib/dashboard/visao-geral";
import { useValoresOcultos } from "@/components/dashboard/valores";

/**
 * Os dois gráficos da Visão geral, no desenho do gráfico do Fluxo de caixa (components/financeiro/grafico-fluxo-diario):
 * barras em CSS e a linha em SVG, as cores de série de lib/ui/tokens, sem animação e sem gradiente. Cada barra abre a
 * lista que ela soma. Com os valores ocultos, o eixo e o detalhe escondem o R$ (a forma do gráfico continua).
 */

const ENTRADA = serieGrafico.serie1;
const SAIDA = serieGrafico.serie2;
const LINHA = neutro.texto;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const diaCurto = (dia: string) => `${dia.slice(8, 10)} ${MESES[Number(dia.slice(5, 7)) - 1]}`;

function Legenda({ itens }: { itens: { rotulo: string; amostra: React.ReactNode }[] }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-4 text-xs text-ink-muted" data-legenda>
      {itens.map((i) => <span key={i.rotulo} className="flex items-center gap-1.5">{i.amostra}{i.rotulo}</span>)}
    </div>
  );
}

/**
 * O detalhe da barra sob o mouse ou o foco: centrado na coluna (`coluna` de `n`), mas sem passar da borda do gráfico
 * (no painel estreito, o detalhe aberto para o lado saía do cartão no meio do gráfico)
 */
function Detalhe({ titulo, linhas, coluna, n }: { titulo: string; linhas: [string, number][]; coluna: number; n: number }) {
  const ocultos = useValoresOcultos();
  const centro = ((coluna + 0.5) / n) * 100;
  return (
    <div className="absolute z-10 top-0 w-48 rounded-lg border border-surface-border bg-white shadow-elevated p-2.5 text-xs pointer-events-none"
      style={{ left: `clamp(0px, calc(${centro}% - 6rem), calc(100% - 12rem))` }} data-detalhe-grafico>
      <p className="font-medium text-ink mb-1">{titulo}</p>
      {linhas.map(([r, v]) => (
        <p key={r} className="flex justify-between gap-3 text-ink-muted"><span>{r}</span><span className="text-ink tabular-nums">{ocultos ? VALOR_OCULTO : formatarMoeda(v)}</span></p>
      ))}
    </div>
  );
}

/** A altura da área das barras: o eixo Y tem a MESMA altura (e não a do gráfico com a faixa dos dias/meses embaixo),
 *  para cada rótulo ficar na altura da sua linha de grade e o "0" na linha de base */
const ALTURA = "h-48";

function EixoY({ marcas, y }: { marcas: number[]; y: (v: number) => number }) {
  const ocultos = useValoresOcultos();
  return (
    <div className={cn("relative w-12 shrink-0 self-start", ALTURA)} aria-hidden="true" data-eixo-y>
      {marcas.map((m) => (
        <span key={m} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-ink-muted tabular-nums whitespace-nowrap" style={{ top: `${y(m)}%` }}>
          {ocultos ? (m === 0 ? "0" : "•••") : moedaCurta(m, { prefixo: false })}
        </span>
      ))}
    </div>
  );
}

/** O nome do dia para o leitor de tela; com os valores ocultos, sem os R$ */
function rotuloDoDia(d: DiaFluxo, ocultos: boolean) {
  if (ocultos) return `${diaCurto(d.dia)}: abrir o extrato do dia`;
  const valores = [`recebimentos ${formatarMoeda(d.recebimentos)}`, `pagamentos ${formatarMoeda(d.pagamentos)}`, `saldo ${formatarMoeda(d.saldoFinal)}`];
  return `${diaCurto(d.dia)}: ${valores.join(", ")}. Abrir o extrato do dia`;
}

/** Fluxo de caixa diário: recebimentos para cima, pagamentos para baixo e a linha do saldo no fim de cada dia */
export function GraficoFluxoPainel({ dias }: { dias: DiaFluxo[] }) {
  const ocultos = useValoresOcultos();
  const [ativo, setAtivo] = useState<number | null>(null);
  const { piso, topo, marcas } = escalaComSinal(
    Math.min(0, ...dias.flatMap((d) => [-d.pagamentos, d.saldoFinal])),
    Math.max(0, ...dias.flatMap((d) => [d.recebimentos, d.saldoFinal])),
  );
  const faixa = topo - piso || 1;
  const y = (v: number) => ((topo - v) / faixa) * 100;
  const alt = (v: number) => (Math.max(0, v) / faixa) * 100;
  const zero = y(0);
  const n = dias.length;
  const pontos = dias.map((d, i) => `${i + 0.5},${y(d.saldoFinal)}`).join(" ");
  const sel = ativo === null ? null : dias[ativo];
  return (
    <div data-grafico-fluxo-painel>
      <div className="flex gap-1">
        <EixoY marcas={marcas} y={y} />
        <div className="flex-1 min-w-0">
          <div className={cn("relative", ALTURA)} data-area-grafico onMouseLeave={() => setAtivo(null)}>
            {marcas.map((m) => <div key={m} data-grade className={cn("absolute inset-x-0 border-t", m === 0 ? "border-surface-campo" : "border-surface-linha")} style={{ top: `${y(m)}%` }} />)}
            <div className="absolute inset-0 flex">
              {dias.map((d, i) => (
                <Link key={d.dia} href={hrefDiaNoExtrato(d.dia)} className="relative flex-1 h-full focus:outline-none focus-visible:bg-acento/10"
                  onMouseEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)} data-dia-painel={d.dia}
                  aria-label={rotuloDoDia(d, ocultos)}>
                  {ativo === i && <span className="absolute inset-0 bg-acento/5 rounded pointer-events-none" />}
                  <span className="absolute inset-x-[22%] rounded-t-[2px]" style={{ bottom: `${100 - zero}%`, height: `${alt(d.recebimentos)}%`, background: ENTRADA }} data-barra="recebimentos" />
                  <span className="absolute inset-x-[22%] rounded-b-[2px]" style={{ top: `${zero}%`, height: `${alt(d.pagamentos)}%`, background: SAIDA }} data-barra="pagamentos" />
                </Link>
              ))}
            </div>
            <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true">
              <polyline points={pontos} fill="none" stroke={LINHA} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" data-linha-saldo />
            </svg>
            {dias.map((d, i) => (
              <span key={d.dia} aria-hidden className="absolute w-1.5 h-1.5 -ml-[3px] -mt-[3px] rounded-full pointer-events-none" style={{ left: `${((i + 0.5) / n) * 100}%`, top: `${y(d.saldoFinal)}%`, background: LINHA }} />
            ))}
            {sel && ativo !== null && (
              <Detalhe titulo={`${diaCurto(sel.dia)}${sel.futuro ? " (previsto)" : ""}`} linhas={[["Recebimentos", sel.recebimentos], ["Pagamentos", sel.pagamentos], ["Saldo", sel.saldoFinal]]}
                coluna={ativo} n={n} />
            )}
          </div>
          <div className="flex mt-1.5" aria-hidden="true">
            {dias.map((d, i) => (
              <span key={d.dia} className={cn("flex-1 text-center text-[10px] tabular-nums whitespace-nowrap", d.ehHoje ? "font-semibold text-ink" : "text-ink-muted", i % 2 === 1 && !d.ehHoje && "max-sm:invisible")}>
                {d.ehHoje ? "hoje" : d.dia.slice(8, 10)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <Legenda itens={[
        { rotulo: "Recebimentos", amostra: <span className="w-2.5 h-2.5 rounded-sm" style={{ background: ENTRADA }} aria-hidden /> },
        { rotulo: "Pagamentos", amostra: <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SAIDA }} aria-hidden /> },
        { rotulo: "Saldo", amostra: <span className="w-3 h-0.5 rounded" style={{ background: LINHA }} aria-hidden /> },
      ]} />
    </div>
  );
}

/** Faturamento: uma barra por mês do ano corrente; cada barra abre as receitas do mês na Visão de competência */
export function GraficoFaturamento({ meses, mesAtual, naCompetencia = false }: { meses: { mes: string; valor: number }[]; mesAtual: string; naCompetencia?: boolean }) {
  const ocultos = useValoresOcultos();
  const [ativo, setAtivo] = useState<number | null>(null);
  const { topo, marcas } = escalaEixo(Math.max(0, ...meses.map((m) => m.valor)));
  const y = (v: number) => (1 - v / (topo || 1)) * 100;
  const n = meses.length;
  const sel = ativo === null ? null : meses[ativo];
  return (
    <div data-grafico-faturamento>
      <div className="flex gap-1">
        <EixoY marcas={marcas} y={y} />
        <div className="flex-1 min-w-0">
          <div className={cn("relative", ALTURA)} data-area-grafico onMouseLeave={() => setAtivo(null)}>
            {marcas.map((m) => <div key={m} data-grade className={cn("absolute inset-x-0 border-t", m === 0 ? "border-surface-campo" : "border-surface-linha")} style={{ top: `${y(m)}%` }} />)}
            <div className="absolute inset-0 flex">
              {meses.map((m, i) => {
                const nome = MESES[Number(m.mes.slice(5, 7)) - 1];
                const destino = naCompetencia ? "abrir as vendas do mês" : "abrir as contas a receber do mês";
                return (
                  <Link key={m.mes} href={hrefFaturamentoMes(m.mes, naCompetencia)} className="relative flex-1 h-full focus:outline-none focus-visible:bg-acento/10"
                    onMouseEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)} data-mes-painel={m.mes}
                    aria-label={ocultos ? `${nome}: ${destino}` : `${nome}: ${formatarMoeda(m.valor)}. ${destino[0].toUpperCase()}${destino.slice(1)}`}>
                    {ativo === i && <span className="absolute inset-0 bg-acento/5 rounded pointer-events-none" />}
                    <span className="absolute inset-x-[18%] bottom-0 rounded-t-[2px]" style={{ height: `${100 - y(m.valor)}%`, background: ENTRADA }} data-barra="faturamento" />
                  </Link>
                );
              })}
            </div>
            {sel && ativo !== null && (
              <Detalhe titulo={MESES[Number(sel.mes.slice(5, 7)) - 1]} linhas={[["Vendas", sel.valor]]}
                coluna={ativo} n={n} />
            )}
          </div>
          <div className="flex mt-1.5" aria-hidden="true">
            {meses.map((m) => (
              <span key={m.mes} className={cn("flex-1 text-center text-[10px] max-sm:text-[9px]", m.mes === mesAtual ? "font-semibold text-ink" : "text-ink-muted")}>
                {MESES[Number(m.mes.slice(5, 7)) - 1]}
              </span>
            ))}
          </div>
        </div>
      </div>
      <Legenda itens={[{ rotulo: "Vendas", amostra: <span className="w-2.5 h-2.5 rounded-sm" style={{ background: ENTRADA }} aria-hidden /> }]} />
    </div>
  );
}
