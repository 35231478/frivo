"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { neutro, serieGrafico } from "@/lib/ui/tokens";
import { moedaCurta } from "@/lib/financeiro/grafico-meses";
import { escalaDoFluxo, hrefDiaNoExtrato, type DiaFluxo } from "@/lib/financeiro/fluxo-diario";

const ENTRADA = serieGrafico.serie1;
const SAIDA = serieGrafico.serie2;
const LINHA_SALDO = neutro.texto;

/** A transferência usa a cor do lado dela só no contorno (barra vazada), para não depender só da cor */
const listrada = (cor: string): CSSProperties => ({ boxShadow: `inset 0 0 0 1.5px ${cor}` });

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-12-01" vira "01 dez", como no Conta Azul */
const diaCurto = (dia: string) => `${dia.slice(8, 10)} ${MESES[Number(dia.slice(5, 7)) - 1]}`;

/** O que o leitor de tela lê em cada dia: os cinco números */
function rotuloDoDia(d: DiaFluxo) {
  const partes = [
    `recebimentos ${formatarMoeda(d.recebimentos)}`, `pagamentos ${formatarMoeda(d.pagamentos)}`,
    `transferências de entrada ${formatarMoeda(d.transferenciasEntrada)}`, `transferências de saída ${formatarMoeda(d.transferenciasSaida)}`,
    `saldo final ${formatarMoeda(d.saldoFinal)}`,
  ];
  return `${formatarData(d.dia)}: ${partes.join(", ")}`;
}

/** As cinco séries da legenda, na ordem da tabela */
const SERIES = [
  { id: "recebimentos", rotulo: "Recebimentos", amostra: { background: ENTRADA } },
  { id: "pagamentos", rotulo: "Pagamentos", amostra: { background: SAIDA } },
  { id: "transferenciasEntrada", rotulo: "Transferências de entrada", amostra: listrada(ENTRADA) },
  { id: "transferenciasSaida", rotulo: "Transferências de saída", amostra: listrada(SAIDA) },
] as const;

/**
 * O gráfico do fluxo diário (Parte 4.1): uma barra por dia, entradas para cima e saídas para baixo, e a linha do
 * saldo, no mesmo eixo. Passar o mouse (ou tocar) num dia mostra os cinco números; a tabela embaixo é a versão em
 * texto. No celular, rola de lado.
 * Varredura 16/12 (item 2.6): cada dia era um botão que não levava a lugar nenhum; agora abre o extrato daquele dia
 * com o mesmo filtro de conta, como a linha do dia na tabela.
 */
export function GraficoFluxoDiario({ dias, contasParam }: { dias: DiaFluxo[]; contasParam?: string | null }) {
  const { piso, topo, marcas } = escalaDoFluxo(dias);
  const faixa = topo - piso || 1;
  const y = (v: number) => ((topo - v) / faixa) * 100;
  const alt = (v: number) => (Math.max(0, v) / faixa) * 100;
  const zero = y(0);
  const [ativo, setAtivo] = useState<number | null>(null);
  const sel = ativo === null ? null : dias[ativo];
  const pontos = dias.map((d, i) => `${i + 0.5},${y(d.saldoFinal)}`).join(" ");

  return (
    <div data-grafico-fluxo-diario>
      {/* -mt-2 pt-2: a caixa que rola corta o que passa dela, e a primeira marca do eixo saía pela metade */}
      <div className="overflow-x-auto -mx-1 px-1 -mt-2 pt-2">
        <div className="flex gap-2 min-w-[1180px] lg:min-w-[1000px]">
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
                {dias.map((d, i) => (
                  <Link
                    key={d.dia} href={hrefDiaNoExtrato(d.dia, contasParam)} className="relative flex-1 h-full focus:outline-none focus-visible:bg-acento/10"
                    onMouseEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)}
                    aria-label={`${rotuloDoDia(d)}. Abrir o extrato do dia`}
                    data-dia-grafico={d.dia}
                  >
                    {ativo === i && <span className="absolute inset-y-0 inset-x-0.5 bg-acento/5 rounded pointer-events-none" />}
                    {/* Entradas: de cima do zero para cima; o recebimento embaixo, a transferência em cima */}
                    <span className="absolute inset-x-[18%] flex flex-col-reverse" style={{ bottom: `${100 - zero}%`, height: `${alt(d.recebimentos + d.transferenciasEntrada)}%` }}>
                      <span className="rounded-t-[3px]" style={{ height: `${(d.recebimentos / (d.recebimentos + d.transferenciasEntrada || 1)) * 100}%`, background: ENTRADA }} data-barra="recebimentos" />
                      <span className={d.recebimentos ? "" : "rounded-t-[3px]"} style={{ height: `${(d.transferenciasEntrada / (d.recebimentos + d.transferenciasEntrada || 1)) * 100}%`, ...listrada(ENTRADA) }} data-barra="transferencias-entrada" />
                    </span>
                    {/* Saídas: do zero para baixo */}
                    <span className="absolute inset-x-[18%] flex flex-col" style={{ top: `${zero}%`, height: `${alt(d.pagamentos + d.transferenciasSaida)}%` }}>
                      <span className="rounded-b-[3px]" style={{ height: `${(d.pagamentos / (d.pagamentos + d.transferenciasSaida || 1)) * 100}%`, background: SAIDA }} data-barra="pagamentos" />
                      <span className={d.pagamentos ? "" : "rounded-b-[3px]"} style={{ height: `${(d.transferenciasSaida / (d.pagamentos + d.transferenciasSaida || 1)) * 100}%`, ...listrada(SAIDA) }} data-barra="transferencias-saida" />
                    </span>
                  </Link>
                ))}
              </div>
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${dias.length} 100`} preserveAspectRatio="none" aria-hidden="true">
                <polyline points={pontos} fill="none" stroke={LINHA_SALDO} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" data-linha-saldo />
              </svg>
              {/* Um ponto em cada dia; fora do SVG, que estica com a largura e deformaria o círculo */}
              {dias.map((d, i) => (
                <span key={d.dia} className="absolute w-[7px] h-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white pointer-events-none" aria-hidden data-ponto-saldo
                  style={{ left: `${((i + 0.5) / dias.length) * 100}%`, top: `${y(d.saldoFinal)}%`, background: LINHA_SALDO }} />
              ))}
              {sel && ativo !== null && (
                <div
                  className={cn("absolute z-10 top-1 w-60 rounded-lg border border-surface-border bg-white shadow-elevated p-3 text-xs pointer-events-none",
                    ativo > dias.length / 2 ? "-translate-x-full" : "")}
                  style={{ left: `${((ativo + (ativo > dias.length / 2 ? 0 : 1)) / dias.length) * 100}%` }}
                  data-detalhe-dia={sel.dia}
                >
                  <p className="font-semibold text-ink mb-1.5">{formatarData(sel.dia)}{sel.futuro && <span className="font-normal text-ink-muted"> · previsto</span>}</p>
                  {SERIES.map((s) => (
                    <p key={s.id} className="flex items-center justify-between gap-3 text-ink-muted">
                      <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={s.amostra} aria-hidden />{s.rotulo}</span>
                      <span className="text-ink tabular-nums">{formatarMoeda(sel[s.id])}</span>
                    </p>
                  ))}
                  <p className="flex items-center justify-between gap-3 mt-1 pt-1 border-t border-surface-border text-ink-muted">
                    <span>Saldo final</span><strong className={cn("tabular-nums", sel.saldoFinal < 0 ? "text-atrasado" : "text-ink")}>{formatarMoeda(sel.saldoFinal)}</strong>
                  </p>
                </div>
              )}
            </div>
            <div className="flex mt-1.5" aria-hidden="true">
              {dias.map((d) => (
                <span key={d.dia} className={cn("flex-1 text-center text-[10px] tabular-nums whitespace-nowrap", d.ehHoje ? "font-bold text-ink" : "text-ink-muted")}>{diaCurto(d.dia)}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* A legenda no meio, embaixo do gráfico, como no Conta Azul */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-ink-muted mt-3" data-legenda>
        {SERIES.map((s) => (
          <span key={s.id} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={s.amostra} aria-hidden /> {s.rotulo}</span>
        ))}
        <span className="flex items-center gap-1.5"><span className="relative w-4 h-0.5 rounded" style={{ background: LINHA_SALDO }} aria-hidden><span className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: LINHA_SALDO }} /></span> Saldo</span>
      </div>
    </div>
  );
}
