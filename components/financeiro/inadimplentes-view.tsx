"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Bell, ChevronDown, ChevronRight, Download, HandCoins, History, Mail, MessageCircle, Repeat, Search, TrendingDown, X,
} from "lucide-react";
import { cn, formatarMoeda, whatsappLink } from "@/lib/utils";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import {
  ABAS_INADIMPLENTES, API_INADIMPLENTES, contarAbas, csvInadimplentes, csvResolvidas, filtrarInadimplentes, filtrarResolvidas, hrefInformarRecebimento,
  hrefVencidasDoCliente, mensagemLembreteCliente, MSG_INADIMPLENTES, ROTULO_RESOLVEU, URL_INADIMPLENTES,
  type AbaInadimplentes, type AnaliseInadimplentes, type ClienteInadimplente, type ContaResolvida, type EventoCobranca, type FaixaAtraso,
  type ParcelaVencida,
} from "@/lib/financeiro/inadimplentes";
import { motivoNaoMarcarPerda } from "@/lib/financeiro/perda-estorno";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { RenegociarCobrancas } from "@/components/financeiro/renegociar-modal";
import { MarcarPerda, SEM_PERMISSAO_PERDAS } from "@/components/financeiro/conta-receber-acoes";
import { TituloComEstrela } from "@/components/financeiro/estrela-relatorio";

export interface InadimplentesViewProps {
  analise: AnaliseInadimplentes;
  /** C4: a aba Resolvidas (as vencidas resolvidas nos últimos dias) */
  resolvidas?: ContaResolvida[];
  /** Quem cobra e a chave PIX: vão no lembrete */
  remetente?: RemetenteLembrete | null;
  abaInicial?: AbaInadimplentes;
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
 *
 * C4 (tela de trabalho): as abas Atrasadas (vencidas sem cobrança depois do vencimento), Em andamento (cobradas ou com
 * promessa de pagamento) e Resolvidas (lib/financeiro/inadimplentes.ts). No ⋮ do cliente: Enviar lembrete, Renegociar
 * e Histórico de cobranças; no ⋮ da conta: Informar recebimento (o painel da conta) e Marcar como perda.
 */
export function InadimplentesView({ analise, resolvidas = [], remetente = null, abaInicial = "atrasadas", hoje, faixaInicial, buscaInicial }: InadimplentesViewProps) {
  const router = useRouter();
  const podePerdas = usePermissoes().pode("financeiro", "perdas");
  const [aba, setAba] = useState<AbaInadimplentes>(abaInicial);
  const [faixa, setFaixa] = useState<FaixaAtraso | null>(faixaInicial);
  const [busca, setBusca] = useState(buscaInicial);
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [acao, setAcao] = useState<Acao | null>(null);
  const emResolvidas = aba === "resolvidas";
  const clientes = useMemo(() => (emResolvidas ? [] : filtrarInadimplentes(analise, { busca, faixa, aba })), [analise, busca, faixa, aba, emResolvidas]);
  const resolvidasNaTela = useMemo(() => (emResolvidas ? filtrarResolvidas(resolvidas, busca) : []), [resolvidas, busca, emResolvidas]);
  const contagem = contarAbas(analise);
  const numeroDaAba: Record<AbaInadimplentes, number> = { atrasadas: contagem.atrasadas, andamento: contagem.andamento, resolvidas: resolvidas.length };
  const filtrando = (!!faixa && !emResolvidas) || !!busca.trim();
  // Caçada da cobrança K-8: a linha de total soma só a aba aberta; "Total" sozinho parecia o "Total vencido" do cartão
  const rotuloTotal = filtrando ? "Total do filtro" : aba === "andamento" ? "Total em andamento" : "Total das atrasadas";
  const total = clientes.reduce((s, c) => s + Math.round(c.total * 100), 0) / 100;
  const contas = clientes.reduce((s, c) => s + c.parcelas.length, 0);
  const todosAbertos = clientes.length > 0 && clientes.every((c) => abertos.has(c.clienteId));

  // O filtro fica no endereço (voltar de uma conta reabre a análise filtrada)
  const guardar = (f: FaixaAtraso | null, b: string, ab: AbaInadimplentes = aba) => {
    const q = new URLSearchParams();
    if (ab !== "atrasadas") q.set("aba", ab);
    if (f) q.set("faixa", f);
    if (b.trim()) q.set("busca", b.trim());
    const s = q.toString();
    window.history.replaceState(null, "", `${URL_INADIMPLENTES}${s ? `?${s}` : ""}`);
  };
  // Na aba Resolvidas a faixa não vale: clicar numa faixa volta para as Atrasadas
  const trocarFaixa = (f: FaixaAtraso) => {
    const nova = faixa === f && !emResolvidas ? null : f;
    const ab = emResolvidas ? "atrasadas" : aba;
    setFaixa(nova); setAba(ab); guardar(nova, busca, ab);
  };
  const trocarAba = (ab: AbaInadimplentes) => { setAba(ab); guardar(faixa, busca, ab); };
  const depoisDaAcao = () => { setAcao(null); router.refresh(); };

  // O ⋮ do cliente e o da conta: os mesmos itens na tabela (computador) e nos cartões (celular)
  const itensCliente = (c: ClienteInadimplente) => (fechar: () => void) => (
    <>
      <ItemMenu id="lembrete" icone={Bell} onClick={() => { fechar(); setAcao({ tipo: "lembrete", cliente: c }); }}
        desabilitado={!c.whatsapp && !c.email} motivo={!c.whatsapp && !c.email ? MSG_INADIMPLENTES.semContato : null}
        dados={{ "data-enviar-lembrete": c.clienteId }}>Enviar lembrete</ItemMenu>
      <ItemMenu id="renegociar" icone={Repeat} onClick={() => { fechar(); setAcao({ tipo: "renegociar", cliente: c }); }}
        desabilitado={!podePerdas} motivo={podePerdas ? null : SEM_PERMISSAO_PERDAS}
        dados={{ "data-renegociar-cliente": c.clienteId }}>Renegociar</ItemMenu>
      <ItemMenu id="historico" icone={History} onClick={() => { fechar(); setAcao({ tipo: "historico", cliente: c }); }}
        dados={{ "data-historico-cliente": c.clienteId }}>Histórico de cobranças</ItemMenu>
    </>
  );
  const itensParcela = (c: ClienteInadimplente, p: ParcelaVencida) => (fechar: () => void) => {
    const naoPerda = podePerdas ? motivoNaoPerdaDaParcela(p) : SEM_PERMISSAO_PERDAS;
    return (
      <>
        <ItemMenu id="informar" icone={HandCoins} href={hrefInformarRecebimento(p.id)} dados={{ "data-informar-recebimento": p.id }}>Informar recebimento</ItemMenu>
        <ItemMenu id="perda" icone={TrendingDown} perigo onClick={() => { fechar(); setAcao({ tipo: "perda", cliente: c, parcela: p }); }}
          desabilitado={!!naoPerda} motivo={naoPerda} dados={{ "data-marcar-perda": p.id }}>Marcar como perda</ItemMenu>
      </>
    );
  };
  const trocarBusca = (b: string) => { setBusca(b); guardar(faixa, b); };
  const limpar = () => { setFaixa(null); setBusca(""); guardar(null, ""); };
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportar = () => {
    const blob = new Blob(["﻿" + (emResolvidas ? csvResolvidas(resolvidasNaTela) : csvInadimplentes(clientes))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${emResolvidas ? "inadimplentes-resolvidas" : "inadimplentes"}-${hoje}.csv`;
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
            <TituloComEstrela id="inadimplentes" nome={"Análise de inadimplentes"}>
              <h1 className="page-title">Análise de inadimplentes</h1>
            </TituloComEstrela>
            <p className="text-sm text-ink-muted" data-posicao>Contas a receber vencidas em aberto em {dia(hoje)}, por cliente</p>
          </div>
        </div>
        <button type="button" onClick={exportar} disabled={emResolvidas ? resolvidasNaTela.length === 0 : clientes.length === 0} className={botao} data-exportar-inadimplentes><Download className="w-4 h-4" /> Exportar</button>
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

      <div role="tablist" aria-label="Situação da cobrança" className="flex gap-1 overflow-x-auto border-b border-surface-border" data-abas-inadimplentes>
        {ABAS_INADIMPLENTES.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => trocarAba(a.id)} data-aba={a.id}
            className={cn("px-2 sm:px-3 py-2 -mb-px border-b-2 text-sm font-medium whitespace-nowrap transition-colors",
              aba === a.id ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>
            {a.rotulo} <span className="tabular-nums text-xs text-ink-muted" data-numero-aba>({numeroDaAba[a.id]})</span>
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
          {!emResolvidas && (
            <button type="button" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(clientes.map((c) => c.clienteId)))}
              disabled={clientes.length === 0} className={cn(botao, "sm:ml-auto")} data-expandir-todos>
              {todosAbertos ? "Recolher tudo" : "Expandir tudo"}
            </button>
          )}
        </header>
        {emResolvidas ? (
          <TabelaResolvidas lista={resolvidasNaTela} filtrando={filtrando} />
        ) : clientes.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted" data-sem-inadimplentes>
            {analise.parcelas === 0 ? "Nenhuma conta a receber vencida em aberto."
              : filtrando ? "Nenhuma conta vencida com esse filtro."
                : aba === "andamento" ? MSG_INADIMPLENTES.vazioAndamento : "Nenhuma conta atrasada sem cobrança: as vencidas estão em andamento."}
          </p>
        ) : (
          <>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Cliente</th>
                  <th className="px-3 py-2 text-right font-medium">Contas</th>
                  <th className="px-3 py-2 text-right font-medium">Maior atraso</th>
                  <th className="px-3 py-2 text-right font-medium">% do total</th>
                  <th className="px-4 py-2 text-right font-medium">Valor vencido</th>
                  <th className="px-2 py-2"><span className="sr-only">Ações</span></th>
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
                        <td className="px-2 py-2 text-right">
                          <MenuAcoes rotulo={`Ações de ${c.nome}`} dadosGatilho={{ "data-acoes-cliente": c.clienteId }}>
                            {itensCliente(c)}
                          </MenuAcoes>
                        </td>
                      </tr>
                      {aberto && c.parcelas.map((p) => (
                        <tr key={p.id} className="bg-surface-alt/40" data-parcela-vencida={p.id}>
                          <td className="pl-12 pr-4 py-1.5">
                            <Link href={`/financeiro/contas-receber?conta=${p.id}`} className="text-ink hover:text-primary-700 hover:underline" title="Abrir a conta" data-abrir-conta>
                              <span className="text-ink-muted mr-2">{p.numero}</span>{p.descricao}
                            </Link>
                            {p.andamento && <span className="block text-xs text-primary-700" data-andamento={p.andamento.tipo}>{p.andamento.texto}</span>}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-ink-muted" title="Vencimento">{dia(p.vencimento)}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-atrasado">{dias(p.dias)}</td>
                          <td className="px-3 py-1.5" />
                          <td className="px-4 py-1.5 text-right tabular-nums">{formatarMoeda(p.saldo)}</td>
                          <td className="px-2 py-1.5 text-right">
                            <MenuAcoes rotulo={`Ações de ${p.numero}`} dadosGatilho={{ "data-acoes-parcela": p.id }}>
                              {itensParcela(c, p)}
                            </MenuAcoes>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-surface-border bg-surface-alt font-semibold" data-total-inadimplentes>
                <tr>
                  <td className="px-4 py-2">{rotuloTotal} · {plural(clientes.length, "cliente", "clientes")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{contas}</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2" />
                  <td className="px-4 py-2 text-right tabular-nums">{formatarMoeda(total)}</td>
                  <td className="px-2 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
          {/* No celular, cartões: o cliente com o ⋮ dele e, aberto, as contas com o ⋮ de cada uma */}
          <ul className="sm:hidden divide-y divide-surface-border" data-cartoes-inadimplentes>
            {clientes.map((c) => {
              const aberto = abertos.has(c.clienteId);
              return (
                <li key={c.clienteId} className="px-4 py-3" data-cartao-cliente={c.clienteId}>
                  <div className="flex items-start gap-2">
                    <button type="button" onClick={() => alternar(c.clienteId)} aria-expanded={aberto} className="flex-1 min-w-0 text-left" data-abrir-cartao>
                      <span className="flex items-center gap-1 font-medium text-ink">
                        {aberto ? <ChevronDown className="w-4 h-4 shrink-0 text-ink-muted" /> : <ChevronRight className="w-4 h-4 shrink-0 text-ink-muted" />}
                        <span className="truncate">{c.nome}</span>
                      </span>
                      <span className="block pl-5 text-xs text-ink-muted">
                        {plural(c.parcelas.length, "conta", "contas")} · maior atraso <span className="text-atrasado whitespace-nowrap">{dias(c.maiorAtraso)}</span>
                      </span>
                    </button>
                    <span className="pt-0.5 font-semibold tabular-nums whitespace-nowrap">{formatarMoeda(c.total)}</span>
                    <MenuAcoes rotulo={`Ações de ${c.nome}`} dadosGatilho={{ "data-acoes-cliente-cartao": c.clienteId }}>{itensCliente(c)}</MenuAcoes>
                  </div>
                  {aberto && (
                    <ul className="mt-2 space-y-2 pl-5">
                      {c.parcelas.map((p) => (
                        <li key={p.id} className="flex items-start gap-2 rounded-lg bg-surface-alt/60 px-3 py-2 text-sm" data-cartao-parcela={p.id}>
                          <div className="flex-1 min-w-0">
                            <Link href={`/financeiro/contas-receber?conta=${p.id}`} className="block text-ink hover:text-primary-700 hover:underline">
                              <span className="text-ink-muted mr-1 whitespace-nowrap">{p.numero}</span>{p.descricao}
                            </Link>
                            <span className="block text-xs text-ink-muted">venceu {dia(p.vencimento)} · <span className="text-atrasado whitespace-nowrap">{dias(p.dias)}</span></span>
                            {p.andamento && <span className="block text-xs text-primary-700">{p.andamento.texto}</span>}
                          </div>
                          <span className="tabular-nums whitespace-nowrap">{formatarMoeda(p.saldo)}</span>
                          <MenuAcoes rotulo={`Ações de ${p.numero}`} dadosGatilho={{ "data-acoes-parcela-cartao": p.id }}>{itensParcela(c, p)}</MenuAcoes>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
            <li className="px-4 py-3 flex justify-between bg-surface-alt font-semibold text-sm">
              <span>{rotuloTotal} · {plural(clientes.length, "cliente", "clientes")}</span>
              <span className="tabular-nums">{formatarMoeda(total)}</span>
            </li>
          </ul>
          </>
        )}
      </section>

      {acao?.tipo === "lembrete" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Enviar lembrete — ${acao.cliente.nome}`}>
          <EnviarLembrete cliente={acao.cliente} remetente={remetente} onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "renegociar" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Renegociar — ${acao.cliente.nome}`} tamanho="lg">
          <RenegociarCobrancas clienteId={acao.cliente.clienteId} clienteNome={acao.cliente.nome} iniciais={acao.cliente.parcelas.map((p) => p.id)}
            onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "perda" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Marcar como perda — ${acao.parcela.numero}`} tamanho="sm">
          <MarcarPerda conta={{ id: acao.parcela.id, numero: acao.parcela.numero, status: "ATRASADO", valor: acao.parcela.valor ?? acao.parcela.saldo, valorRecebido: acao.parcela.valorRecebido ?? 0 }}
            onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "historico" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Histórico de cobranças — ${acao.cliente.nome}`}>
          <HistoricoCobrancas clienteId={acao.cliente.clienteId} />
        </Modal>
      )}
    </div>
  );
}

/** Quem cobra: o nome, a chave PIX e se o e-mail da empresa está ativo (o Frivo envia; sem ele, abre o programa de e-mail) */
type RemetenteLembrete = { empresa: string; pix: string | null; emailAtivo?: boolean };

type Acao =
  | { tipo: "lembrete" | "renegociar" | "historico"; cliente: ClienteInadimplente }
  | { tipo: "perda"; cliente: ClienteInadimplente; parcela: ParcelaVencida };

/** As regras do servidor para a perda, com o que a linha sabe (a vencida em aberto, o saldo e o boleto) */
const motivoNaoPerdaDaParcela = (p: ParcelaVencida) =>
  motivoNaoMarcarPerda({ status: "ATRASADO", valor: p.saldo, valorRecebido: 0, boletoStatus: p.boletoStatus ?? null, excluidaEm: null });

/**
 * Enviar lembrete: as vencidas do cliente (todas marcadas; dá para tirar), a prévia da mensagem e o canal. O WhatsApp
 * abre com a mensagem; o e-mail sai pelo Frivo (sem o e-mail da empresa ativo, abre o programa de e-mail). A cobrança
 * fica no histórico de cada conta.
 */
function EnviarLembrete({ cliente, remetente, onPronto, onCancelar }: {
  cliente: ClienteInadimplente; remetente: RemetenteLembrete | null; onPronto: () => void; onCancelar: () => void;
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(cliente.parcelas.map((p) => p.id)));
  const [erro, setErro] = useState("");
  // Caçada da cobrança K-1: o duplo clique abria duas janelas e gravava duas cobranças em cada conta (a janela só fecha
  // quando o registro volta); a trava é síncrona e só o erro destrava
  const enviando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const escolhidas = cliente.parcelas.filter((p) => marcadas.has(p.id));
  const pelaEmpresa = !!remetente?.emailAtivo;
  const msg = mensagemLembreteCliente({ parcelas: escolhidas, formatar: formatarMoeda, pix: remetente?.pix, empresa: remetente?.empresa });
  const alternar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function enviar(canal: "whatsapp" | "email") {
    if (!escolhidas.length) { setErro(MSG_INADIMPLENTES.nadaEscolhido); return; }
    if (enviando.current) return;
    enviando.current = true; setOcupado(true);
    const destravar = () => { enviando.current = false; setOcupado(false); };
    setErro("");
    // Abre primeiro (o navegador só deixa abrir a janela no clique) e registra em seguida
    if (canal === "whatsapp") window.open(whatsappLink(cliente.whatsapp!, msg), "_blank");
    else if (!pelaEmpresa) window.location.href = `mailto:${cliente.email}?subject=${encodeURIComponent(escolhidas.length === 1 ? `Pendência financeira — ${escolhidas[0].numero}` : "Pendências financeiras")}&body=${encodeURIComponent(msg)}`;
    fetch(`${API_INADIMPLENTES}/lembrete`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clienteId: cliente.clienteId, contas: escolhidas.map((p) => p.id), canal, ...(canal === "email" && pelaEmpresa && { enviar: true }) }),
    }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { destravar(); setErro(d.erro ?? "Não foi possível registrar o lembrete."); return; }
      toast(d.para ? MSG_INADIMPLENTES.lembreteEnviado(d.para) : MSG_INADIMPLENTES.lembreteRegistrado(d.registradas ?? escolhidas.length), "sucesso");
      onPronto();
    }).catch(() => { destravar(); setErro("Sem conexão: o lembrete não ficou no histórico. Tente de novo."); });
  }

  return (
    <div className="space-y-4" data-modal-lembrete>
      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-erro-lembrete>{erro}</p>}
      <fieldset className="space-y-1.5 min-w-0">
        <legend className="text-sm font-medium text-ink mb-1">Contas no lembrete</legend>
        {cliente.parcelas.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm min-w-0">
            <input type="checkbox" checked={marcadas.has(p.id)} onChange={() => alternar(p.id)} className="accent-primary-600" data-lembrete-conta={p.id} />
            <span className="text-ink-muted shrink-0">{p.numero}</span>
            <span className="truncate flex-1 min-w-0">{p.descricao}</span>
            <span className="tabular-nums shrink-0">{formatarMoeda(p.saldo)}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <p className="text-xs text-ink-muted mb-1">Prévia da mensagem</p>
        <div className="bg-surface-alt rounded-lg p-3 text-sm text-ink whitespace-pre-wrap max-h-64 overflow-y-auto" data-previa-lembrete>{msg}</div>
      </div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar}>Cancelar</Button>
        <Button variant="secondary" onClick={() => enviar("email")} disabled={!cliente.email || ocupado} title={cliente.email ? cliente.email : MSG_INADIMPLENTES.semEmail} data-lembrete-email>
          <Mail className="w-4 h-4" /> {pelaEmpresa ? "Enviar por e-mail" : "Abrir e-mail"}
        </Button>
        <Button onClick={() => enviar("whatsapp")} disabled={!cliente.whatsapp || ocupado} title={cliente.whatsapp ? undefined : MSG_INADIMPLENTES.semWhatsapp} data-lembrete-whatsapp>
          <MessageCircle className="w-4 h-4" /> Abrir WhatsApp
        </Button>
      </div>
    </div>
  );
}

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** O histórico de cobranças do cliente: lembretes, boletos, recebimentos, renegociações e perdas, o mais novo primeiro */
function HistoricoCobrancas({ clienteId }: { clienteId: string }) {
  const [lista, setLista] = useState<EventoCobranca[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`${API_INADIMPLENTES}/historico?clienteId=${encodeURIComponent(clienteId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: EventoCobranca[]) => { if (vivo) setLista(d); })
      .catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [clienteId]);
  if (falhou) return <p className="text-sm text-atrasado-texto" role="alert" data-historico-falhou>{MSG_INADIMPLENTES.falhaHistorico}</p>;
  if (!lista) return <p className="text-sm text-ink-muted" data-historico-carregando>Carregando…</p>;
  if (!lista.length) return <p className="text-sm text-ink-muted" data-historico-vazio>{MSG_INADIMPLENTES.semHistorico}</p>;
  return (
    <ol className="divide-y divide-surface-border max-h-[60vh] overflow-y-auto" data-historico-cobrancas>
      {lista.map((e) => (
        <li key={e.id} className="py-2 text-sm" data-evento-cobranca={e.tipo}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium text-ink">{e.rotulo}</span>
            <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap">{dataHora(e.em)}</span>
          </div>
          <p className="text-xs text-ink-muted">
            <Link href={`/financeiro/contas-receber?conta=${e.contaId}`} className="hover:underline hover:text-primary-700">{e.numero}</Link>
            {" · "}{e.quem}{e.detalhe ? ` · ${e.detalhe}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** A aba Resolvidas: uma linha por conta, a resolvida mais recente primeiro */
function TabelaResolvidas({ lista, filtrando }: { lista: ContaResolvida[]; filtrando: boolean }) {
  if (!lista.length) {
    return <p className="px-4 py-10 text-center text-sm text-ink-muted" data-sem-resolvidas>{filtrando ? "Nenhuma conta resolvida com esse filtro." : MSG_INADIMPLENTES.vazioResolvidas}</p>;
  }
  const total = lista.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100;
  return (
    <>
    <div className="hidden sm:block overflow-x-auto">
      <table className="w-full text-sm" data-tabela-resolvidas>
        <thead className="bg-surface-alt text-xs text-ink-muted">
          <tr>
            <th className="px-4 py-2 text-left font-medium">Cliente e conta</th>
            <th className="px-3 py-2 text-right font-medium">Vencimento</th>
            <th className="px-3 py-2 text-left font-medium">Resolvida</th>
            <th className="px-3 py-2 text-right font-medium">Atraso</th>
            <th className="px-4 py-2 text-right font-medium">Valor</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-border">
          {lista.map((c) => (
            <tr key={c.id} data-resolvida={c.id}>
              <td className="px-4 py-2">
                <span className="block font-medium text-ink">{c.clienteNome}</span>
                <Link href={`/financeiro/contas-receber?conta=${c.id}`} className="text-xs text-ink-muted hover:text-primary-700 hover:underline">{c.numero} · {c.descricao}</Link>
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-ink-muted">{dia(c.vencimento)}</td>
              <td className="px-3 py-2 whitespace-nowrap" data-como={c.como}>{ROTULO_RESOLVEU[c.como]} em {dia(c.resolvidaEm)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{dias(c.dias)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatarMoeda(c.valor)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-surface-border bg-surface-alt font-semibold" data-total-resolvidas>
          <tr>
            <td className="px-4 py-2" colSpan={4}>Total · {plural(lista.length, "conta", "contas")}</td>
            <td className="px-4 py-2 text-right tabular-nums">{formatarMoeda(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    <ul className="sm:hidden divide-y divide-surface-border" data-cartoes-resolvidas>
      {lista.map((c) => (
        <li key={c.id} className="px-4 py-3 text-sm" data-cartao-resolvida={c.id}>
          <div className="flex justify-between gap-2">
            <span className="font-medium text-ink truncate">{c.clienteNome}</span>
            <span className="tabular-nums whitespace-nowrap">{formatarMoeda(c.valor)}</span>
          </div>
          <Link href={`/financeiro/contas-receber?conta=${c.id}`} className="block text-xs text-ink-muted hover:text-primary-700 hover:underline">{c.numero} · {c.descricao}</Link>
          <span className="block text-xs text-ink-muted">
            Venceu {dia(c.vencimento)} · <span className="text-ink">{ROTULO_RESOLVEU[c.como]} em {dia(c.resolvidaEm)}</span> · {dias(c.dias)} de atraso
          </span>
        </li>
      ))}
      <li className="px-4 py-3 flex justify-between bg-surface-alt font-semibold text-sm">
        <span>Total · {plural(lista.length, "conta", "contas")}</span>
        <span className="tabular-nums">{formatarMoeda(total)}</span>
      </li>
    </ul>
    </>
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
