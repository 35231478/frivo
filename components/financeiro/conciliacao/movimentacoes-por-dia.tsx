"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { plural } from "@/lib/texto/plural";
import { Dica } from "@/components/ui/dica";
import { MSG_SALDO_BANCO } from "@/lib/financeiro/conciliacao-saldo";
import { StatusPill } from "@/components/ui/status-pill";
import {
  contagemDosDias, diaDaSemana, passaNoFiltroDias, ROTULO_FILTRO_DIAS, type CartaoDia, type FiltroDias, type LadoBanco, type LinhaDoDia,
} from "@/lib/financeiro/movimentacoes-dia";
import { SemResultado } from "@/components/ui/sem-dado";

interface LinhaMinima { id: string; dia: string; tipo: "ENTRADA" | "SAIDA"; valor: number; descricao: string; origem: string }

const br = (dia: string) => formatarData(new Date(`${dia}T12:00:00Z`));
const comSinal = (l: Pick<LinhaMinima, "tipo" | "valor">) => (l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor);
const cor = (negativo: boolean) => (negativo ? "text-atrasado" : "text-ink");
const COR_FILTRO: Record<FiltroDias, string> = { TODOS: "text-primary-700", SEM: "text-ok-texto", COM: "text-atencao-texto" };
const DICA_DIFERENCA = "Saldo do banco menos o do Frivo no fim do dia. Passa para os dias seguintes até alguém corrigir.";

/** Manual, Automática ou Não conciliado, como no Conta Azul */
function Selo({ l }: { l: LinhaDoDia<LinhaMinima> }) {
  if (l.pendente) return <span data-selo="NAO"><StatusPill tom="atencao" tamanho="sm">Não conciliado</StatusPill></span>;
  if (!l.conciliacao) return null;
  return <span data-selo={l.conciliacao}><StatusPill tom={l.conciliacao === "AUTOMATICA" ? "acento" : "ok"} tamanho="sm">{l.conciliacao === "AUTOMATICA" ? "Automática" : "Manual"}</StatusPill></span>;
}

function NoBanco({ banco, dia }: { banco: LadoBanco; dia: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3" data-lado-banco={banco.id}>
      <span className="min-w-0 text-sm text-ink break-words">
        {banco.descricao}
        {banco.dia !== dia && <span className="block text-xs text-ink-muted">No banco em {br(banco.dia)}</span>}
      </span>
      <span className={cn("shrink-0 text-sm font-semibold tabular-nums", cor(banco.valor < 0))}>{valorSemMoeda(banco.valor)}</span>
    </div>
  );
}

const Saldo = ({ rotulo, valor }: { rotulo: string; valor: number | null }) => (
  <span className="text-right">
    <span className="block text-[11px] text-ink-muted">{rotulo}</span>
    <span className={cn("block text-sm font-semibold tabular-nums", valor !== null && valor < 0 ? "text-atrasado" : "text-ink")}>{valor === null ? "—" : formatarMoeda(valor)}</span>
  </span>
);

/**
 * A aba Movimentações por dia, como no Conta Azul (regras em lib/financeiro/movimentacoes-dia): a faixa Tudo, Dias sem
 * pendências e Dias com pendências; um cartão por dia, que abre e fecha, com o saldo do Frivo e o do banco lado a lado
 * (em amarelo, com o valor, quando não batem); e, em cada linha, o lançado e o do banco, o selo e Ações ▾.
 */
export function MovimentacoesPorDia<T extends LinhaMinima>({ dias, comBanco, hrefPendentes, resumo, acoes, aoAbrir, vazio }: {
  dias: CartaoDia<T>[];
  /** A conta já importou extrato: sem isso, só o lado do Frivo */
  comBanco: boolean;
  /** A aba Conciliações pendentes; null = quem vê não concilia */
  hrefPendentes: string | null;
  resumo: (l: T) => ReactNode;
  acoes: (l: T | { id: string }) => ReactNode;
  /** O clique na descrição do lançamento; undefined = não abre */
  aoAbrir: (l: T) => (() => void) | undefined;
  vazio: ReactNode;
}) {
  const [filtro, setFiltro] = useState<FiltroDias>("TODOS");
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const n = contagemDosDias(dias);
  const visiveis = dias.filter((d) => passaNoFiltroDias(d, filtro));
  const alternar = (dia: string) => setFechados((s) => { const x = new Set(s); if (x.has(dia)) x.delete(dia); else x.add(dia); return x; });
  const todosFechados = visiveis.length > 0 && visiveis.every((d) => fechados.has(d.dia));
  if (!dias.length) return <div className="card">{vazio}</div>;
  return (
    <div className="space-y-3" data-movimentacoes-por-dia>
      {comBanco && (
        <div className="grid grid-cols-3 rounded-card border border-surface-border bg-white overflow-hidden" role="group" aria-label="Dias" data-faixa-dias>
          {(Object.keys(ROTULO_FILTRO_DIAS) as FiltroDias[]).map((f) => (
            <button key={f} type="button" onClick={() => setFiltro(f)} aria-pressed={filtro === f} data-filtro-dias={f}
              className={cn("px-2 py-2.5 text-center border-t-2 border-r last:border-r-0 border-r-surface-border", filtro === f ? "border-t-primary-600 bg-primary-50/60" : "border-t-transparent hover:bg-surface-alt")}>
              <span className="block text-xs text-ink-muted">{ROTULO_FILTRO_DIAS[f]}</span>
              <span className={cn("block text-lg font-bold tabular-nums", COR_FILTRO[f])}>{n[f]}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={() => setFechados(todosFechados ? new Set() : new Set(visiveis.map((d) => d.dia)))} data-fechar-dias
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:underline">
          {todosFechados ? <><ChevronsUpDown className="w-4 h-4" aria-hidden />Abrir todos os dias</> : <><ChevronsDownUp className="w-4 h-4" aria-hidden />Fechar todos os dias</>}
        </button>
      </div>
      {!visiveis.length && <div className="card" data-sem-dias><SemResultado periodo frase={filtro === "COM" ? "Nenhum dia com pendência." : "Nenhum dia sem pendência."} /></div>}
      {visiveis.map((d) => {
        const aberto = !fechados.has(d.dia);
        const difere = d.diferenca !== null && Math.round(d.diferenca * 100) !== 0;
        return (
          <section key={d.dia} className={cn("card overflow-hidden", difere && "border-atencao/50")} data-dia={d.dia} data-diferenca={difere ? "" : undefined}>
            <div className={cn("relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3", difere ? "bg-atencao-claro" : "bg-surface-alt/60")}>
              <button type="button" onClick={() => alternar(d.dia)} aria-expanded={aberto} aria-label={`${br(d.dia)}, ${diaDaSemana(d.dia)}`} data-abrir-dia
                className="flex items-center gap-2 text-left before:absolute before:inset-0 before:content-['']">
                <ChevronDown className={cn("w-4 h-4 text-ink-muted transition-transform", !aberto && "-rotate-90")} aria-hidden />
                <span>
                  <span className="block text-sm font-semibold text-ink"><span className="tabular-nums">{br(d.dia)}</span> <span className="font-normal text-ink-muted">{diaDaSemana(d.dia)}</span></span>
                  <span className="block text-xs text-ink-muted" data-contagem-dia>{plural(d.linhas.length, "movimentação", "movimentações")}{d.pendentes > 0 && ` · ${plural(d.pendentes, "pendente", "pendentes")}`}</span>
                </span>
              </button>
              <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 ml-auto">
                {difere && (
                  <span className="relative inline-flex items-center gap-1 text-sm font-semibold text-atencao-texto tabular-nums" data-valor-diferenca>
                    Diferença {formatarMoeda(d.diferenca!)}<Dica texto={DICA_DIFERENCA} rotulo="Diferença" />
                  </span>
                )}
                <Saldo rotulo={MSG_SALDO_BANCO.colunaFrivo} valor={d.saldoFrivo} />
                {comBanco && <Saldo rotulo="Saldo no banco" valor={d.saldoBanco} />}
              </div>
            </div>
            {aberto && (
              <div className="divide-y divide-surface-border border-t border-surface-border">
                {comBanco && (
                  <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)_7rem] gap-4 px-4 py-2 text-xs text-ink-muted" aria-hidden>
                    <span>Lançamento</span><span className="text-center">Conciliação</span><span>No banco</span><span />
                  </div>
                )}
                {d.linhas.map((l) => (
                  <div key={l.chave} data-linha-dia={l.chave}
                    className={cn("grid gap-x-4 gap-y-2 px-4 py-3 items-center", comBanco ? "lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)_7rem]" : "grid-cols-[minmax(0,1fr)_auto]")}>
                    <div className="min-w-0 space-y-2" data-lado-frivo>
                      {l.linhas.map((x) => {
                        const abrir = aoAbrir(x);
                        return (
                          <div key={x.id} className="flex items-start justify-between gap-3">
                            {abrir ? <button type="button" onClick={abrir} className="min-w-0 text-left hover:underline" data-abrir-lancamento={x.id}>{resumo(x)}</button> : <div className="min-w-0">{resumo(x)}</div>}
                            <span className={cn("shrink-0 text-sm font-semibold tabular-nums", cor(x.tipo === "SAIDA"))}>{comSinal(x)}</span>
                          </div>
                        );
                      })}
                      {l.deFora.map((x) => (
                        <div key={x.id} className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 break-words text-ink">{x.descricao}<span className="block text-xs text-ink-muted">Lançado em {br(x.dia)}</span></span>
                          <span className={cn("shrink-0 font-semibold tabular-nums", cor(x.valor < 0))}>{valorSemMoeda(x.valor)}</span>
                        </div>
                      ))}
                      {!l.linhas.length && !l.deFora.length && <p className="text-sm text-ink-muted" data-falta-lancar>Falta conciliar no Frivo</p>}
                    </div>
                    {comBanco && <div className="lg:text-center"><Selo l={l} /></div>}
                    {comBanco && (
                      <div className="min-w-0">
                        <span className="lg:hidden block text-[11px] text-ink-muted">No banco</span>
                        {l.banco ? <NoBanco banco={l.banco} dia={d.dia} /> : <p className="text-sm text-ink-muted">{l.pendente ? "Não veio no extrato" : "—"}</p>}
                      </div>
                    )}
                    <div className="flex justify-end">
                      {l.linhas.length ? <div className="space-y-1">{l.linhas.map((x) => <div key={x.id}>{acoes(x)}</div>)}</div>
                        : l.deFora.length ? acoes({ id: l.deFora[0].id })
                        : hrefPendentes && <Link href={hrefPendentes} className="inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt" data-ir-conciliar>Conciliar</Link>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
