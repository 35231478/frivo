"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronRight, Download, Search, X } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  csvInadimplentes, filtrarInadimplentes, hrefVencidasDoCliente, URL_INADIMPLENTES,
  type AnaliseInadimplentes, type FaixaAtraso,
} from "@/lib/financeiro/inadimplentes";

export interface InadimplentesViewProps {
  analise: AnaliseInadimplentes;
  /** Hoje (AAAA-MM-DD, Brasília): a data da posição e o nome da planilha */
  hoje: string;
  faixaInicial: FaixaAtraso | null;
  buscaInicial: string;
}

const dia = (iso: string) => iso.split("-").reverse().join("/");
const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Análise de inadimplentes (docs/financeiro/relatorios.md): o resumo (total vencido, clientes, contas e o atraso médio),
 * as faixas de atraso (cada uma filtra a tabela; clicar de novo tira o filtro), a busca e a tabela por cliente, que
 * abre as contas dele. O nome do cliente leva às vencidas dele no Contas a receber; a conta abre o detalhe dela.
 * Exportar baixa a planilha do que está na tela.
 */
export function InadimplentesView({ analise, hoje, faixaInicial, buscaInicial }: InadimplentesViewProps) {
  const [faixa, setFaixa] = useState<FaixaAtraso | null>(faixaInicial);
  const [busca, setBusca] = useState(buscaInicial);
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const clientes = useMemo(() => filtrarInadimplentes(analise, { busca, faixa }), [analise, busca, faixa]);
  const filtrando = !!faixa || !!busca.trim();
  const total = clientes.reduce((s, c) => s + Math.round(c.total * 100), 0) / 100;
  const contas = clientes.reduce((s, c) => s + c.parcelas.length, 0);
  const todosAbertos = clientes.length > 0 && clientes.every((c) => abertos.has(c.clienteId));

  // O filtro fica no endereço (voltar de uma conta reabre a análise filtrada)
  const guardar = (f: FaixaAtraso | null, b: string) => {
    const q = new URLSearchParams();
    if (f) q.set("faixa", f);
    if (b.trim()) q.set("busca", b.trim());
    const s = q.toString();
    window.history.replaceState(null, "", `${URL_INADIMPLENTES}${s ? `?${s}` : ""}`);
  };
  const trocarFaixa = (f: FaixaAtraso) => { const nova = faixa === f ? null : f; setFaixa(nova); guardar(nova, busca); };
  const trocarBusca = (b: string) => { setBusca(b); guardar(faixa, b); };
  const limpar = () => { setFaixa(null); setBusca(""); guardar(null, ""); };
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportar = () => {
    const blob = new Blob(["﻿" + csvInadimplentes(clientes)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `inadimplentes-${hoje}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors disabled:opacity-50 disabled:pointer-events-none";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={URL_RELATORIOS} className="p-2 bg-surface-alt rounded-lg text-ink-muted hover:text-ink" aria-label="Voltar aos relatórios" data-voltar-relatorios><ArrowLeft className="w-5 h-5" /></Link>
          <div className="min-w-0">
            <h1 className="page-title">Análise de inadimplentes</h1>
            <p className="text-sm text-ink-muted" data-posicao>Contas a receber vencidas em aberto em {dia(hoje)}, por cliente</p>
          </div>
        </div>
        <button type="button" onClick={exportar} disabled={clientes.length === 0} className={botao} data-exportar-inadimplentes><Download className="w-4 h-4" /> Exportar</button>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4" data-resumo-inadimplentes>
        <Numero rotulo="Total vencido" dado="total" texto={formatarMoeda(analise.total)} destaque />
        <Numero rotulo="Clientes" dado="clientes" texto={String(analise.clientes.length)} />
        <Numero rotulo="Contas vencidas" dado="contas" texto={String(analise.parcelas)} />
        <Numero rotulo="Atraso médio (pelo valor)" dado="atraso" texto={dias(analise.atrasoMedio)} />
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4" role="group" aria-label="Faixas de atraso" data-faixas-atraso>
        {analise.faixas.map((f) => (
          <button key={f.id} type="button" onClick={() => trocarFaixa(f.id)} aria-pressed={faixa === f.id} data-faixa={f.id}
            title={faixa === f.id ? "Tirar o filtro da faixa" : `Mostrar só as contas com ${f.rotulo.toLowerCase()} de atraso`}
            className={cn("card px-4 py-3 text-left transition-colors hover:bg-surface-alt/60", faixa === f.id && "bg-primary-50 ring-2 ring-offset-1 ring-primary-200")}>
            <p className="text-xs text-ink-muted">{f.rotulo}</p>
            <p className="text-lg font-semibold tabular-nums text-ink">{formatarMoeda(f.valor)}</p>
            <p className="text-xs text-ink-muted">{plural(f.parcelas, "conta", "contas")}</p>
          </button>
        ))}
      </div>

      <section className="card overflow-hidden" data-tabela-inadimplentes>
        <header className="flex items-center gap-3 flex-wrap px-4 py-3 border-b border-surface-border">
          <label className="relative flex-1 min-w-[14rem] max-w-md">
            <span className="sr-only">Pesquisar cliente ou conta</span>
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input type="search" value={busca} onChange={(e) => trocarBusca(e.target.value)} placeholder="Pesquisar cliente, número ou descrição"
              className="input-base w-full pl-9" data-busca-inadimplentes />
          </label>
          {filtrando && <button type="button" onClick={limpar} className={botao} data-limpar-filtro><X className="w-4 h-4" /> Limpar filtro</button>}
          <button type="button" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(clientes.map((c) => c.clienteId)))}
            disabled={clientes.length === 0} className={cn(botao, "sm:ml-auto")} data-expandir-todos>
            {todosAbertos ? "Recolher tudo" : "Expandir tudo"}
          </button>
        </header>
        {clientes.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted" data-sem-inadimplentes>
            {analise.parcelas === 0 ? "Nenhuma conta a receber vencida em aberto." : "Nenhuma conta vencida com esse filtro."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Cliente</th>
                  <th className="px-3 py-2 text-right font-medium">Contas</th>
                  <th className="px-3 py-2 text-right font-medium">Maior atraso</th>
                  <th className="px-3 py-2 text-right font-medium">% do total</th>
                  <th className="px-4 py-2 text-right font-medium">Valor vencido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {clientes.map((c) => {
                  const aberto = abertos.has(c.clienteId);
                  return (
                    <Fragment key={c.clienteId}>
                      <tr data-cliente-inadimplente={c.clienteId}>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button type="button" onClick={() => alternar(c.clienteId)} aria-expanded={aberto}
                              aria-label={aberto ? `Fechar as contas de ${c.nome}` : `Abrir as contas de ${c.nome}`}
                              className="p-1 -ml-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt" data-abrir-cliente>
                              {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                            <Link href={hrefVencidasDoCliente(c.clienteId)} className="font-medium text-ink hover:text-primary-700 hover:underline truncate"
                              title="Ver as vencidas do cliente no Contas a receber" data-vencidas-cliente>{c.nome}</Link>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{c.parcelas.length}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-atrasado">{dias(c.maiorAtraso)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink-muted">{c.percentual.toLocaleString("pt-BR")}%</td>
                        <td className="px-4 py-2 text-right tabular-nums font-semibold">{formatarMoeda(c.total)}</td>
                      </tr>
                      {aberto && c.parcelas.map((p) => (
                        <tr key={p.id} className="bg-surface-alt/40" data-parcela-vencida={p.id}>
                          <td className="pl-12 pr-4 py-1.5">
                            <Link href={`/financeiro/contas-receber?conta=${p.id}`} className="text-ink hover:text-primary-700 hover:underline" title="Abrir a conta" data-abrir-conta>
                              <span className="text-ink-muted mr-2">{p.numero}</span>{p.descricao}
                            </Link>
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-ink-muted" title="Vencimento">{dia(p.vencimento)}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-atrasado">{dias(p.dias)}</td>
                          <td className="px-3 py-1.5" />
                          <td className="px-4 py-1.5 text-right tabular-nums">{formatarMoeda(p.saldo)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-surface-border bg-surface-alt font-semibold" data-total-inadimplentes>
                <tr>
                  <td className="px-4 py-2">{filtrando ? "Total do filtro" : "Total"} · {plural(clientes.length, "cliente", "clientes")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{contas}</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2" />
                  <td className="px-4 py-2 text-right tabular-nums">{formatarMoeda(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Numero({ rotulo, dado, texto, destaque }: { rotulo: string; dado: string; texto: string; destaque?: boolean }) {
  return (
    <div className="card px-4 py-3" data-numero={dado}>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className={cn("text-lg font-semibold tabular-nums", destaque ? "text-atrasado" : "text-ink")}>{texto}</p>
    </div>
  );
}
