"use client";

import { useEffect, useRef, useState } from "react";
import { formatarMoeda } from "@/lib/utils";
import { neutro } from "@/lib/ui/tokens";
import { moedaCurta } from "@/lib/financeiro/grafico-meses";
import { eixoDasBarras, eixoDasLinhas, type SerieComCor } from "@/lib/relatorios/grafico-mensal";
import { SemResultado } from "@/components/ui/sem-dado";

/**
 * O gráfico mês a mês dos relatórios (lib/relatorios/grafico-mensal.ts): linhas (o saldo de cada série, com o zero) ou
 * barras empilhadas (a composição de cada mês). SVG sem animação, marcas finas, a cor da série só na marca e na
 * amostra da legenda (o texto fica nas cores de texto). Passar o mouse num mês mostra o valor de cada série; a tabela
 * ao lado é a leitura completa (e a do leitor de tela).
 */
export interface GraficoMensalProps {
  meses: { mes: string; rotulo: string }[];
  series: SerieComCor[];
  tipo: "linhas" | "empilhadas" | "barras";
  /** O valor em número, não em dinheiro (a quantidade de vendas) */
  numero?: boolean;
  /** O nome do gráfico para o leitor de tela */
  titulo: string;
}

const L = 76, R = 12, T = 12, B = 28, H = 260, POR_PONTO = 18, MAX_ROTULO = 16;

export function GraficoMensal({ meses, series, tipo, titulo, numero }: GraficoMensalProps) {
  const porExtenso = (v: number) => (numero ? v.toLocaleString("pt-BR") : formatarMoeda(v));
  const [foco, setFoco] = useState<number | null>(null);
  // O desenho na largura real da área (o texto fica em 11px em qualquer tela); com menos de 18px por ponto, rola de lado
  const caixa = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => setW(Math.max(L + R + POR_PONTO * meses.length, Math.round(el.clientWidth)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [meses.length]);
  const eixo = tipo === "empilhadas" ? eixoDasBarras(series) : eixoDasLinhas(series);
  const n = Math.max(1, meses.length);
  const larg = (W - L - R) / n;
  const x = (i: number) => L + larg * i + larg / 2;
  const y = (v: number) => T + (H - T - B) * (1 - (v - eixo.piso) / (eixo.topo - eixo.piso || 1));
  // O rótulo que não cabe na largura do ponto vai a cada dois, três…; o nome comprido é cortado (inteiro ao passar o mouse)
  const curto = (t: string) => (t.length > MAX_ROTULO ? `${t.slice(0, MAX_ROTULO - 1).trimEnd()}…` : t);
  const passoRotulo = Math.max(1, Math.ceil((Math.max(0, ...meses.map((m) => curto(m.rotulo).length)) * 6 + 6) / larg));

  if (series.length === 0) return <SemResultado periodo frase="Nenhum valor no período." data-grafico-vazio />;

  return (
    <div data-grafico-mensal={tipo}>
      <div className="overflow-x-auto" ref={caixa}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={titulo} onMouseLeave={() => setFoco(null)}>
          {eixo.marcas.map((m) => (
            <g key={m}>
              <line x1={L} x2={W - R} y1={y(m)} y2={y(m)} stroke={m === 0 ? neutro.suave : neutro.linha} strokeWidth={1} />
              <text x={L - 8} y={y(m)} dy="0.32em" textAnchor="end" fontSize={11} fill={neutro.secundario}>{numero ? m.toLocaleString("pt-BR") : moedaCurta(m)}</text>
            </g>
          ))}
          {meses.map((m, i) => (i % passoRotulo === 0 ? (
            <text key={m.mes} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={neutro.secundario}>{curto(m.rotulo)}</text>
          ) : null))}

          {tipo === "empilhadas" && meses.map((m, i) => {
            let base = 0;
            const bw = Math.min(36, larg * 0.6);
            return (
              <g key={m.mes}>
                {series.map((s) => {
                  const v = Math.max(0, s.valores[i] ?? 0);
                  if (!v) return null;
                  const y0 = y(base), y1 = y(base + v);
                  base += v;
                  // 2px de folga entre os segmentos (a cor do fundo separa)
                  const h = Math.max(0, y0 - y1 - 2);
                  return h > 0 ? <rect key={s.id} x={x(i) - bw / 2} y={y1} width={bw} height={h} rx={2} fill={s.cor} data-segmento={s.id} /> : null;
                })}
              </g>
            );
          })}

          {/* Lado a lado, a partir do zero: o valor negativo desce */}
          {tipo === "barras" && meses.map((m, i) => {
            const bw = Math.min(24, (larg * 0.7) / series.length);
            return (
              <g key={m.mes}>
                {series.map((s, k) => {
                  const v = s.valores[i] ?? 0, h = Math.abs(y(v) - y(0));
                  return v && h > 0 ? <rect key={s.id} x={x(i) - (bw * series.length) / 2 + bw * k + 1} y={Math.min(y(v), y(0))} width={Math.max(1, bw - 2)} height={h} rx={Math.min(3, bw / 4)} fill={s.cor} data-barra={s.id} /> : null;
                })}
              </g>
            );
          })}

          {tipo === "linhas" && series.map((s) => (
            <g key={s.id} data-linha-serie={s.id}>
              <polyline fill="none" stroke={s.cor} strokeWidth={2} strokeLinejoin="round" points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
              {s.valores.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={foco === i ? 5 : 3.5} fill={s.cor} stroke="#fff" strokeWidth={2} />)}
            </g>
          ))}

          {foco !== null && <line x1={x(foco)} x2={x(foco)} y1={T} y2={H - B} stroke={neutro.suave} strokeDasharray="3 3" />}
          {/* A área de cada mês (maior que a marca): o foco e o resumo do mês */}
          {meses.map((m, i) => (
            <rect key={m.mes} x={L + larg * i} y={T} width={larg} height={H - T - B} fill="transparent" onMouseEnter={() => setFoco(i)} data-mes-grafico={m.mes}>
              <title>{`${m.rotulo}\n${series.map((s) => `${s.nome}: ${porExtenso(s.valores[i] ?? 0)}`).join("\n")}`}</title>
            </rect>
          ))}
        </svg>
      </div>
      {foco !== null && (
        <div className="mx-3 mt-1 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs" data-foco-mes={meses[foco]?.mes}>
          <p className="font-semibold text-ink mb-1">{meses[foco]?.rotulo}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-0.5">
            {series.map((s) => (
              <span key={s.id} className="flex items-center gap-1.5 text-ink-muted">
                <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: s.cor }} aria-hidden />
                {s.nome}: <span className="tabular-nums text-ink">{porExtenso(s.valores[foco] ?? 0)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {series.length > 1 && <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-3 px-3 text-xs text-ink-muted" data-legenda-grafico>
        {series.map((s) => (
          <span key={s.id} className="flex items-center gap-1.5">
            {tipo === "linhas"
              ? <span className="inline-block w-4 h-0.5 rounded" style={{ background: s.cor }} aria-hidden />
              : <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: s.cor }} aria-hidden />}
            {s.nome}
          </span>
        ))}
      </div>}
    </div>
  );
}
