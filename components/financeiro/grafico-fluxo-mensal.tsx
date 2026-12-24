"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { cn, formatarMoeda } from "@/lib/utils";
import { neutro, serieGrafico } from "@/lib/ui/tokens";
import { moedaCurta } from "@/lib/financeiro/grafico-meses";
import { escalaComSinal, hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { rotuloMesCurto, type MesFluxo, type VerMensal } from "@/lib/financeiro/fluxo-mensal";

const ENTRADA = serieGrafico.serie1;
const SAIDA = serieGrafico.serie2;
const LINHA_SALDO = neutro.texto;

/** Realizado: barra cheia. Previsto: a mesma cor só no contorno (barra vazada), para não depender só da cor */
const cheia = (cor: string): CSSProperties => ({ background: cor });
const vazada = (cor: string): CSSProperties => ({ boxShadow: `inset 0 0 0 1.5px ${cor}` });

type Lado = "previsto" | "realizado";
const BARRAS: { id: string; rotulo: string; campo: "recebimentos" | "pagamentos"; lado: Lado; amostra: CSSProperties }[] = [
  { id: "recebimentos-previsto", rotulo: "Recebimentos previstos", campo: "recebimentos", lado: "previsto", amostra: vazada(ENTRADA) },
  { id: "recebimentos-realizado", rotulo: "Recebimentos realizados", campo: "recebimentos", lado: "realizado", amostra: cheia(ENTRADA) },
  { id: "pagamentos-previsto", rotulo: "Pagamentos previstos", campo: "pagamentos", lado: "previsto", amostra: vazada(SAIDA) },
  { id: "pagamentos-realizado", rotulo: "Pagamentos realizados", campo: "pagamentos", lado: "realizado", amostra: cheia(SAIDA) },
];
const LINHAS: { lado: Lado; rotulo: string; tracejada: boolean }[] = [
  { lado: "previsto", rotulo: "Saldo previsto", tracejada: true },
  { lado: "realizado", rotulo: "Saldo realizado", tracejada: false },
];

/**
 * O gráfico do fluxo mensal (Parte 4.2): os doze meses, com as barras de recebimentos e pagamentos (previsto vazado,
 * realizado cheio) e as linhas do saldo previsto (tracejada) e realizado, no mesmo eixo. "Previsto" ou "Realizado"
 * no seletor mostra só aquele lado. Passar o mouse num mês mostra os números; a tabela embaixo é a versão em texto.
 * Varredura 16/12 (item 2.6): cada mês era um botão que não levava a lugar nenhum; agora abre o fluxo diário daquele
 * mês, com o mesmo filtro de conta (e lá cada dia abre o extrato).
 */
export function GraficoFluxoMensal({ meses, ver, contasParam, semSaldo }: {
  meses: MesFluxo[]; ver: VerMensal; contasParam?: string | null;
  /** Com filtro de centro de custo: só as barras (a conta bancária não tem centro) */
  semSaldo?: boolean;
}) {
  const lados: Lado[] = ver === "ambos" || ver === "diferenca" ? ["previsto", "realizado"] : [ver];
  const barras = BARRAS.filter((b) => lados.includes(b.lado));
  const linhas = LINHAS.filter((l) => !semSaldo && lados.includes(l.lado));
  const valores = meses.flatMap((m) => [...barras.map((b) => m[b.campo][b.lado]), ...linhas.map((l) => m.saldoFinal[l.lado])]);
  const { piso, topo, marcas } = escalaComSinal(Math.min(0, ...valores), Math.max(0, ...valores));
  const faixa = topo - piso || 1;
  const y = (v: number) => ((topo - v) / faixa) * 100;
  const zero = y(0);
  const [ativo, setAtivo] = useState<number | null>(null);
  const sel = ativo === null ? null : meses[ativo];
  const rotulo = (m: MesFluxo) =>
    `${rotuloMesCurto(m.mes)}: ${[...barras.map((b) => `${b.rotulo.toLowerCase()} ${formatarMoeda(m[b.campo][b.lado])}`), ...linhas.map((l) => `${l.rotulo.toLowerCase()} ${formatarMoeda(m.saldoFinal[l.lado])}`)].join(", ")}`;

  return (
    <div data-grafico-fluxo-mensal>
      {/* -mt-2 pt-2: a caixa que rola corta o que passa dela, e a primeira marca do eixo saía pela metade */}
      <div className="overflow-x-auto -mx-1 px-1 -mt-2 pt-2">
        <div className="flex gap-2 min-w-[640px]">
          <div className="relative h-56 w-14 sm:w-16 shrink-0" aria-hidden="true" data-eixo-y>
            {marcas.map((m) => (
              <span key={m} className="absolute right-0 -translate-y-1/2 text-[10px] sm:text-[11px] text-ink-muted tabular-nums whitespace-nowrap" style={{ top: `${y(m)}%` }}>
                {moedaCurta(m)}
              </span>
            ))}
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-56" onMouseLeave={() => setAtivo(null)}>
              {marcas.map((m) => (
                <div key={m} className={cn("absolute inset-x-0 border-t", m === 0 ? "border-surface-campo" : "border-surface-linha")} style={{ top: `${y(m)}%` }} />
              ))}
              <div className="absolute inset-0 flex">
                {meses.map((m, i) => (
                  <Link
                    key={m.mes} href={hrefFluxoDiario(m.mes, contasParam)} className="relative flex-1 h-full focus:outline-none focus-visible:bg-acento/10"
                    onMouseEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)}
                    aria-label={`${rotulo(m)}. Abrir o fluxo diário do mês`} data-mes-grafico={m.mes}
                  >
                    {ativo === i && <span className="absolute inset-y-0 inset-x-0.5 bg-acento/5 rounded pointer-events-none" />}
                    <span className="absolute inset-x-[12%] flex items-end gap-[2px]" style={{ bottom: `${100 - zero}%`, top: 0 }}>
                      {barras.map((b) => (
                        <span key={b.id} className="flex-1 rounded-t-[3px]"
                          style={{ height: `${(Math.max(0, m[b.campo][b.lado]) / faixa) * 100 * (100 / Math.max(zero, 1))}%`, ...b.amostra }} data-barra={b.id} />
                      ))}
                    </span>
                  </Link>
                ))}
              </div>
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${meses.length} 100`} preserveAspectRatio="none" aria-hidden="true">
                {linhas.map((l) => (
                  <polyline key={l.lado} points={meses.map((m, i) => `${i + 0.5},${y(m.saldoFinal[l.lado])}`).join(" ")} fill="none" stroke={LINHA_SALDO}
                    strokeWidth={2} strokeDasharray={l.tracejada ? "5 4" : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" data-linha-saldo={l.lado} />
                ))}
              </svg>
              {sel && ativo !== null && (
                <div
                  className={cn("absolute z-10 top-1 w-64 rounded-lg border border-surface-border bg-white shadow-elevated p-3 text-xs pointer-events-none",
                    ativo >= meses.length / 2 ? "-translate-x-full" : "")}
                  style={{ left: `${((ativo + (ativo >= meses.length / 2 ? 0 : 1)) / meses.length) * 100}%` }}
                  data-detalhe-mes={sel.mes}
                >
                  <p className="font-semibold text-ink mb-1.5">{rotuloMesCurto(sel.mes)}</p>
                  {barras.map((b) => (
                    <p key={b.id} className="flex items-center justify-between gap-3 text-ink-muted">
                      <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={b.amostra} aria-hidden />{b.rotulo}</span>
                      <span className="text-ink tabular-nums">{formatarMoeda(sel[b.campo][b.lado])}</span>
                    </p>
                  ))}
                  {linhas.map((l) => (
                    <p key={l.lado} className="flex items-center justify-between gap-3 mt-1 pt-1 border-t border-surface-border text-ink-muted">
                      <span>{l.rotulo}</span>
                      <strong className={cn("tabular-nums", sel.saldoFinal[l.lado] < 0 ? "text-atrasado" : "text-ink")}>{formatarMoeda(sel.saldoFinal[l.lado])}</strong>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="flex mt-1.5" aria-hidden="true">
              {meses.map((m) => <span key={m.mes} className="flex-1 text-center text-[10px] text-ink-muted">{rotuloMesCurto(m.mes).slice(0, 3)}</span>)}
            </div>
          </div>
        </div>
      </div>

      {/* A legenda no meio, embaixo do gráfico, como no Conta Azul */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-ink-muted mt-3" data-legenda>
        {barras.map((b) => (
          <span key={b.id} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={b.amostra} aria-hidden /> {b.rotulo}</span>
        ))}
        {linhas.map((l) => (
          <span key={l.lado} className="flex items-center gap-1.5">
            <span className={cn("w-3 h-0 border-t-2", l.tracejada && "border-dashed")} style={{ borderColor: LINHA_SALDO }} aria-hidden /> {l.rotulo}
          </span>
        ))}
      </div>
    </div>
  );
}
