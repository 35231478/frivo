"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { neutro, serieGrafico } from "@/lib/ui/tokens";
import { escalaEixo } from "@/lib/financeiro/grafico-meses";
import { textoPonto } from "@/lib/relatorios-operacional/tabelas";
import type { SerieGrafico } from "@/lib/relatorios-operacional/servidor";

/**
 * O gráfico por dia (ou por mês) dos Relatórios do Operacional, no desenho dos gráficos do Painel
 * (components/dashboard/graficos): barras em CSS, a linha em SVG, as cores de série de lib/ui/tokens, sem animação. Cada
 * ponto com dado é um link para a lista que ele soma.
 */
const ALTURA = "h-44";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloEixo = (c: string) => (c.length === 7 ? `${MESES[Number(c.slice(5)) - 1]}/${c.slice(2, 4)}` : `${c.slice(8, 10)}/${c.slice(5, 7)}`);

/** As marcas de um eixo de contagem: só números inteiros */
export function eixoContagem(maximo: number): { topo: number; marcas: number[] } {
  if (maximo <= 4) { const topo = Math.max(1, maximo); return { topo, marcas: Array.from({ length: topo + 1 }, (_, i) => i) }; }
  const { topo, marcas } = escalaEixo(maximo);
  const inteiras = marcas.filter(Number.isInteger);
  return { topo, marcas: inteiras.length > 1 ? inteiras : [0, topo] };
}

export function GraficoPontos({ serie, tipo, nome, hrefDe, formatar }: {
  serie: SerieGrafico;
  /** Barras para quantidade; linha para a média (de 0 a 5) */
  tipo: "barras" | "linha";
  /** O nome da série no detalhe ("Concluídas") */
  nome: string;
  /** A lista que o ponto soma */
  hrefDe: (chave: string) => string;
  formatar: (v: number) => string;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const { pontos } = serie;
  const temDado = pontos.some((p) => (p.valor ?? 0) > 0);
  if (!temDado) return <p className="py-14 text-center text-sm text-ink-muted" data-grafico-vazio>Nenhum dado no período.</p>;
  const { topo, marcas } = tipo === "linha" ? { topo: 5, marcas: [0, 1, 2, 3, 4, 5] } : eixoContagem(Math.max(...pontos.map((p) => p.valor ?? 0)));
  const y = (v: number) => (1 - v / topo) * 100;
  const n = pontos.length;
  const comValor = pontos.flatMap((p, i) => (p.valor === null ? [] : [{ i, v: p.valor }]));
  const passo = Math.max(1, Math.ceil(n / 10));
  const sel = ativo === null ? null : pontos[ativo];
  return (
    <div className="flex gap-1" data-grafico-pontos={tipo}>
      <div className={cn("relative w-7 shrink-0 self-start", ALTURA)} aria-hidden="true">
        {marcas.map((m) => <span key={m} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-ink-muted tabular-nums" style={{ top: `${y(m)}%` }}>{m.toLocaleString("pt-BR")}</span>)}
      </div>
      <div className="flex-1 min-w-0">
        <div className={cn("relative", ALTURA)} onMouseLeave={() => setAtivo(null)}>
          {marcas.map((m) => <div key={m} className={cn("absolute inset-x-0 border-t", m === 0 ? "border-surface-campo" : "border-surface-linha")} style={{ top: `${y(m)}%` }} />)}
          <div className="absolute inset-0 flex">
            {pontos.map((p, i) => {
              const conteudo = (
                <>
                  {ativo === i && <span className="absolute inset-0 bg-acento/5 rounded pointer-events-none" />}
                  {tipo === "barras" && <span className="absolute inset-x-[20%] bottom-0 rounded-t-[2px]" style={{ height: `${100 - y(p.valor ?? 0)}%`, background: serieGrafico.serie1 }} data-barra />}
                </>
              );
              const comum = { className: "relative flex-1 h-full focus:outline-none focus-visible:bg-acento/10", onMouseEnter: () => setAtivo(i), "data-ponto": p.chave };
              return p.valor
                ? <Link key={p.chave} href={hrefDe(p.chave)} prefetch={false} onFocus={() => setAtivo(i)} aria-label={`${textoPonto(p.chave)}: ${formatar(p.valor)}. Abrir a lista`} {...comum}>{conteudo}</Link>
                : <span key={p.chave} {...comum}>{conteudo}</span>;
            })}
          </div>
          {tipo === "linha" && (
            <>
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden="true">
                <polyline points={comValor.map(({ i, v }) => `${i + 0.5},${y(v)}`).join(" ")} fill="none" stroke={serieGrafico.serie1} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              </svg>
              {comValor.map(({ i, v }) => (
                <span key={i} aria-hidden className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full pointer-events-none border border-white" style={{ left: `${((i + 0.5) / n) * 100}%`, top: `${y(v)}%`, background: serieGrafico.serie1 }} />
              ))}
            </>
          )}
          {sel && ativo !== null && (
            <div className="absolute z-10 top-0 w-36 rounded-lg border border-surface-border bg-white shadow-elevated p-2 text-xs pointer-events-none"
              style={{ left: `clamp(0px, calc(${((ativo + 0.5) / n) * 100}% - 4.5rem), calc(100% - 9rem))` }} data-detalhe-grafico>
              <p className="font-medium text-ink">{textoPonto(sel.chave)}</p>
              <p className="flex justify-between gap-3 text-ink-muted"><span>{nome}</span><span className="text-ink tabular-nums">{sel.valor === null ? "—" : formatar(sel.valor)}</span></p>
            </div>
          )}
        </div>
        <div className="relative h-4 mt-1.5" aria-hidden="true">
          {pontos.map((p, i) => (i % passo === 0
            ? <span key={p.chave} className="absolute -translate-x-1/2 text-[10px] tabular-nums whitespace-nowrap" style={{ left: `${((i + 0.5) / n) * 100}%`, color: neutro.secundario }}>{rotuloEixo(p.chave)}</span>
            : null))}
        </div>
      </div>
    </div>
  );
}
