"use client";

import { Dica } from "@/components/ui/dica";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3, Bell, ChevronDown, ChevronRight, FileText, HandCoins, History, Mail, MessageCircle, Repeat, ScrollText, Search, Settings2, TrendingDown, UserX, X,
} from "lucide-react";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { cn, formatarMoeda, whatsappLink } from "@/lib/utils";
import { ROTULO_RELACAO_MENU, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { hrefRelacaoDaTela } from "@/lib/financeiro/relacao-contas";
import { AREA_CAIXA_MARCAR, CAIXA_MARCAR } from "@/lib/listas/alvo-toque";
import { ValorQueCabe } from "@/components/ui/valor-que-cabe";
import {
  ABAS_INADIMPLENTES, API_INADIMPLENTES, BASE_INADIMPLENTES, contarAbas, ehFaixaAtraso, hrefExportarInadimplentes, filtrarInadimplentes, filtrarResolvidas, hrefInformarRecebimento,
  hrefVencidasDoCliente, mensagemLembreteCliente, MSG_INADIMPLENTES, ROTULO_RESOLVEU, URL_INADIMPLENTES,
  type AbaInadimplentes, type AnaliseInadimplentes, type ClienteInadimplente, type ContaResolvida, type EventoCobranca, type FaixaAtraso,
  type ParcelaVencida,
} from "@/lib/financeiro/inadimplentes";
import { motivoNaoMarcarPerda } from "@/lib/financeiro/perda-estorno";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { GavetaCobrancas } from "@/components/config/cobrancas-config";
import { toast } from "@/components/ui/avisos";
import { RenegociarCobrancas } from "@/components/financeiro/renegociar-modal";
import { MarcarPerda, SEM_PERMISSAO_PERDAS } from "@/components/financeiro/conta-receber-acoes";
import { PerdaEmLote } from "@/components/financeiro/perda-em-lote";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { pilulasEmUso, useMaisFiltrosCelular } from "@/components/relatorios/mais-filtros-celular";
import { CabecalhoRelatorio, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FaixaPilulas, FiltrarPeriodoPor } from "@/components/relatorios/pilulas-filtro";
import { AJUDA_BASE } from "@/lib/financeiro/analise-base";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import { filtrosParaUrl, type FiltroMontado } from "@/lib/relatorios/montador";
import { AtualizarRelatorio } from "@/components/relatorios/periodo-ano";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

export interface InadimplentesViewProps {
  analise: AnaliseInadimplentes;
  /** C4: a aba Resolvidas (as vencidas resolvidas nos últimos dias) */
  resolvidas?: ContaResolvida[];
  /** Quem cobra e a chave PIX: vão no lembrete */
  remetente?: RemetenteLembrete | null;
  abaInicial?: AbaInadimplentes;
  /** Hoje (AAAA-MM-DD, Brasília): a data da posição e o nome da planilha */
  hoje: string;
  periodo?: PeriodoTela;
  base?: Base;
  filtros?: FiltroMontado[];
  faixaInicial: FaixaAtraso | null;
  buscaInicial: string;
}

const dia = (iso: string) => iso.split("-").reverse().join("/");
const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
const NOME_TELA = "Inadimplentes";
/** A etiqueta com o número de cada aba, na cor da situação (como no Conta Azul) */
const COR_DA_ABA: Record<AbaInadimplentes, string> = {
  atrasadas: "bg-atrasado-claro text-atrasado-texto", andamento: "bg-atencao-claro text-atencao-texto", resolvidas: "bg-ok-claro text-ok-texto",
};
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Inadimplentes (docs/financeiro/relatorios.md): o resumo (total vencido, clientes, contas e o atraso médio),
 * o filtro por faixa de atraso, a busca e os grupos por cliente. O nome do cliente leva às vencidas dele no Contas a receber; a conta abre o detalhe dela.
 * Exportar leva o que está na tela em PDF, planilha ou CSV.
 *
 * C4 (tela de trabalho): as abas Atrasadas (vencidas sem cobrança depois do vencimento), Em andamento (cobradas ou com
 * promessa de pagamento) e Resolvidas (lib/financeiro/inadimplentes.ts).
 *
 * 23/12/2026, como no Conta Azul: os clientes já abertos, com o número de contas e o total; as caixas para renegociar só
 * as marcadas; o histórico na linha; e no Ações da conta, Enviar lembrete, Renegociar, Informar recebimento e Marcar
 * como perda. No topo, Extrato, Relatórios e Configurar cobranças (a gaveta da multa e dos juros). A tela é item do menu
 * Financeiro; no alto, a chamada e o total em aberto; a pesquisa fica na linha das abas e a faixa de atraso é um filtro.
 */
export function InadimplentesView({ analise, resolvidas = [], remetente = null, abaInicial = "atrasadas", hoje, periodo, base = BASE_INADIMPLENTES, filtros = [], faixaInicial, buscaInicial }: InadimplentesViewProps) {
  const router = useRouter();
  const navegar = useNavegarRelatorio(URL_INADIMPLENTES);
  const doEndereco: Record<string, string | null> = periodo ? { ...paramsDoPeriodo(periodo), ...(periodo.tipo === "todos" && { periodo: null }), base: base === BASE_INADIMPLENTES ? null : base, ...filtrosParaUrl(filtros) } : {};
  const maisFiltros = useMaisFiltrosCelular(pilulasEmUso(filtros) + (base === BASE_INADIMPLENTES ? 0 : 1));
  const { pode } = usePermissoes();
  const podePerdas = pode("financeiro", "perdas");
  const [aba, setAba] = useState<AbaInadimplentes>(abaInicial);
  const [faixa, setFaixa] = useState<FaixaAtraso | null>(faixaInicial);
  const [busca, setBusca] = useState(buscaInicial);
  const [fechados, setFechados] = useState<Set<string>>(() => new Set());
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set());
  const [cobrancas, setCobrancas] = useState(false);
  const [acao, setAcao] = useState<Acao | null>(null);
  const emResolvidas = aba === "resolvidas";
  const clientes = useMemo(() => (emResolvidas ? [] : filtrarInadimplentes(analise, { busca, faixa, aba })), [analise, busca, faixa, aba, emResolvidas]);
  const resolvidasNaTela = useMemo(() => (emResolvidas ? filtrarResolvidas(resolvidas, busca) : []), [resolvidas, busca, emResolvidas]);
  const contagem = contarAbas(analise);
  const numeroDaAba: Record<AbaInadimplentes, number> = { atrasadas: contagem.atrasadas, andamento: contagem.andamento, resolvidas: resolvidas.length };
  const filtrando = (!!faixa && !emResolvidas) || !!busca.trim();
  // Caçada da cobrança K-8: a linha de total soma só a aba aberta; "Total" sozinho parecia o "Total vencido" do cartão
  const rotuloTotal = filtrando ? "Total do filtro" : aba === "andamento" ? "Total em andamento" : "Total das atrasadas";
  // A lista aparece em lotes de clientes; os totais, as abas e o arquivo exportado são sempre de todos
  const lote = useLotes(clientes.length, `${aba}|${faixa ?? ""}|${busca.trim()}`);
  const naTela = clientes.slice(0, lote.mostrados);
  const total = clientes.reduce((s, c) => s + Math.round(c.total * 100), 0) / 100;
  const contas = clientes.reduce((s, c) => s + c.parcelas.length, 0);
  const todosAbertos = clientes.every((c) => !fechados.has(c.clienteId));
  // Só o que está na tela conta como marcado (o filtro pode ter escondido a conta)
  const marcadasDo = (c: ClienteInadimplente) => c.parcelas.filter((p) => marcadas.has(p.id)).map((p) => p.id);
  const marcar = (ids: string[], sim: boolean) => setMarcadas((s) => { const n = new Set(s); for (const id of ids) { if (sim) n.add(id); else n.delete(id); } return n; });
  const hrefRelacao = hrefRelacaoDaTela({ lado: "receber" });

  // O filtro fica no endereço (voltar de uma conta reabre a análise filtrada)
  const guardar = (f: FaixaAtraso | null, b: string, ab: AbaInadimplentes = aba) => {
    // O período, a data e as pílulas continuam no endereço
    const q = new URLSearchParams(window.location.search);
    for (const k of ["aba", "faixa", "busca"]) q.delete(k);
    if (ab !== "atrasadas") q.set("aba", ab);
    if (f) q.set("faixa", f);
    if (b.trim()) q.set("busca", b.trim());
    const s = q.toString();
    window.history.replaceState(null, "", `${URL_INADIMPLENTES}${s ? `?${s}` : ""}`);
  };
  const trocarFaixa = (f: FaixaAtraso | null) => { setFaixa(f); guardar(f, busca); };
  const trocarAba = (ab: AbaInadimplentes) => { setAba(ab); guardar(faixa, busca, ab); };
  const depoisDaAcao = () => { setAcao(null); setMarcadas(new Set()); router.refresh(); };

  // O ⋮ do cliente e o da conta: os mesmos itens na tabela (computador) e nos cartões (celular)
  const itemLembrete = (c: ClienteInadimplente, fechar: () => void, dados: Record<`data-${string}`, string>, contas?: string[]) => (
    <ItemMenu id="lembrete" icone={Bell} onClick={() => { fechar(); setAcao({ tipo: "lembrete", cliente: c, contas }); }}
      desabilitado={!c.whatsapp && !c.email} motivo={!c.whatsapp && !c.email ? MSG_INADIMPLENTES.semContato : null} dados={dados}>Enviar lembrete</ItemMenu>
  );
  const itemRenegociar = (c: ClienteInadimplente, fechar: () => void, dados: Record<`data-${string}`, string>, contas?: string[]) => (
    <ItemMenu id="renegociar" icone={Repeat} onClick={() => { fechar(); setAcao({ tipo: "renegociar", cliente: c, contas }); }}
      desabilitado={!podePerdas || !c.clienteId} motivo={!podePerdas ? SEM_PERMISSAO_PERDAS : c.clienteId ? null : MSG_SEM_CLIENTE} dados={dados}>Renegociar</ItemMenu>
  );
  const itensCliente = (c: ClienteInadimplente) => (fechar: () => void) => (
    <>
      {itemLembrete(c, fechar, { "data-enviar-lembrete": c.clienteId })}
      {itemRenegociar(c, fechar, { "data-renegociar-cliente": c.clienteId })}
      <ItemMenu id="historico" icone={History} onClick={() => { fechar(); setAcao({ tipo: "historico", cliente: c }); }}
        dados={{ "data-historico-cliente": c.clienteId }}>Histórico de cobranças</ItemMenu>
    </>
  );
  const itensParcela = (c: ClienteInadimplente, p: ParcelaVencida) => (fechar: () => void) => {
    const naoPerda = podePerdas ? motivoNaoPerdaDaParcela(p) : SEM_PERMISSAO_PERDAS;
    return (
      <>
        {itemLembrete(c, fechar, { "data-lembrete-parcela": p.id }, [p.id])}
        {itemRenegociar(c, fechar, { "data-renegociar-parcela": p.id }, [p.id])}
        <ItemMenu id="informar" icone={HandCoins} href={hrefInformarRecebimento(p.id)} dados={{ "data-informar-recebimento": p.id }}>Informar recebimento</ItemMenu>
        <ItemMenu id="perda" icone={TrendingDown} perigo onClick={() => { fechar(); setAcao({ tipo: "perda", cliente: c, parcela: p }); }}
          desabilitado={!!naoPerda} motivo={naoPerda} dados={{ "data-marcar-perda": p.id }}>Marcar como perda</ItemMenu>
      </>
    );
  };
  const botaoHistorico = (c: ClienteInadimplente, p: ParcelaVencida) => (
    <button type="button" onClick={() => setAcao({ tipo: "historico", cliente: c, parcela: p })} aria-label={`Histórico de cobranças de ${p.numero}`} title="Histórico de cobranças"
      className="p-1.5 -m-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt" data-historico-parcela={p.id}><History className="w-4 h-4" aria-hidden /></button>
  );
  const trocarBusca = (b: string) => { setBusca(b); guardar(faixa, b); };
  const limpar = () => { setFaixa(null); setBusca(""); guardar(null, ""); };
  const alternar = (id: string) => setFechados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors disabled:opacity-50 disabled:pointer-events-none";

  return (
    <div className="space-y-3">
      <CabecalhoRelatorio id="inadimplentes" compacto cartaoUnico={false} semVolta titulo={NOME_TELA}
        sub={<span data-posicao>Contas a receber vencidas em aberto em {dia(hoje)}, por cliente</span>}
        acoes={<><AtualizarRelatorio /><div className="flex items-center gap-2 flex-wrap" data-botoes-inadimplentes>
          {pode("financeiro", "fluxoCaixa") && <Link href="/financeiro/extrato" className={botao} data-abrir-extrato><ScrollText className="w-4 h-4" /> Extrato</Link>}
          <MenuAcoes rotulo="Relatórios" semIcones largura="min-w-64" dadosGatilho={{ "data-relatorios": "" }} classeGatilho={botao}
            gatilho={<><FileText className="w-4 h-4" /> Relatórios <ChevronDown className="w-3.5 h-3.5" /></>}>
            {(f) => (
              <>
                <ItemMenu id="relacao" icone={FileText} href={hrefRelacao} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
              </>
            )}
          </MenuAcoes>
          <ExportarRelatorio href={(formato) => hrefExportarInadimplentes({ aba, faixa, busca, filtros: doEndereco }, formato)} desabilitado={emResolvidas ? resolvidasNaTela.length === 0 : clientes.length === 0} />
          <button type="button" onClick={() => setCobrancas(true)} className={botao} data-configurar-cobrancas><Settings2 className="w-4 h-4" /> Configurar cobranças</button>
          </div></>} />
      <GavetaCobrancas aberta={cobrancas} onFechar={() => setCobrancas(false)} />

      {periodo && (
        <div className="card px-3 py-2.5 flex flex-wrap items-end gap-2 [&_[data-base-periodo]]:w-32 md:[&_[data-pilulas-relatorio]]:min-h-10" data-barra-inadimplentes>
          <BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos rotulo={ROTULO_BASE[base]} dica={AJUDA_BASE[base]} />
          <div {...maisFiltros.campos}>
            <FiltrarPeriodoPor base={base} padrao={BASE_INADIMPLENTES} navegar={navegar} />
            <FaixaPilulas filtros={filtros} navegar={navegar} />
          </div>
        </div>
      )}

      {/* As abas e, à direita na mesma linha, a pesquisa (no celular, a pesquisa vem embaixo) */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:border-b sm:border-surface-border" data-linha-abas>
        <div role="tablist" aria-label="Situação da cobrança" className="flex gap-1 max-sm:gap-0 overflow-x-auto overflow-y-hidden border-b border-surface-border sm:border-b-0" data-abas-inadimplentes>
          {ABAS_INADIMPLENTES.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => trocarAba(a.id)} data-aba={a.id}
              className={cn("px-1.5 sm:px-3 py-2 sm:-mb-px max-sm:grow border-b-2 text-[13px] sm:text-sm font-medium whitespace-nowrap transition-colors",
                aba === a.id ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>
              {a.rotulo} <span className={cn("inline-block min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums", COR_DA_ABA[a.id])} data-numero-aba>{numeroDaAba[a.id]}</span>
            </button>
          ))}
        </div>
        {/* No celular, "Mais filtros" fica ao lado da pesquisa; os filtros abrem no cartão do período, logo acima */}
        <div className="flex items-center gap-2 sm:mb-1.5">
        <label className="relative flex-1 min-w-0 sm:w-80">
          <span className="sr-only">Pesquisar cliente ou conta</span>
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <input type="search" value={busca} onChange={(e) => trocarBusca(e.target.value)} placeholder="Cliente ou conta"
            className="input-base w-full pl-9 max-sm:pr-2 text-ellipsis" data-busca-inadimplentes />
        </label>
        {periodo && maisFiltros.botao}
        </div>
      </div>

      <section className="card overflow-hidden" data-tabela-inadimplentes>
        {/* Como no Conta Azul, embaixo das abas: a chamada à esquerda e o total à direita; no meio, o filtro de atraso e o recolher */}
        <header className="flex items-center gap-x-3 gap-y-2 flex-wrap px-4 py-2.5 border-b border-surface-border">
          <div className="min-w-0 mr-auto max-sm:flex-1" data-resumo-inadimplentes>
            <h2 className="section-title max-sm:!text-sm">{MSG_INADIMPLENTES.chamada}</h2>
            <p className="text-sm max-sm:text-xs text-ink-muted" data-resumo-atraso>
              {plural(analise.clientes.length, "cliente", "clientes")} · {plural(analise.parcelas, "conta vencida", "contas vencidas")}
              {analise.parcelas > 0 && <> · atraso médio de {dias(analise.atrasoMedio)}</>}
            </p>
          </div>
          <p className="text-xs text-ink-muted whitespace-nowrap text-right sm:order-last sm:ml-2" data-numero="total">Total em aberto <span className="block text-xl max-sm:text-base font-semibold tabular-nums text-atrasado"><ValorQueCabe texto={formatarMoeda(analise.total)} /></span></p>
          {(!emResolvidas || filtrando) && (
            <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
              {!emResolvidas && (
                <Select value={faixa ?? ""} onChange={(e) => trocarFaixa(ehFaixaAtraso(e.target.value) ? e.target.value : null)} aria-label="Dias de atraso" className="sm:w-60 max-sm:flex-1 max-sm:min-w-0" data-filtro-atraso>
                  <option value="">Qualquer atraso</option>
                  {analise.faixas.map((f) => <option key={f.id} value={f.id}>{f.rotulo} · {formatarMoeda(f.valor)} ({plural(f.parcelas, "conta", "contas")})</option>)}
                </Select>
              )}
              {filtrando && <button type="button" onClick={limpar} className={cn(botao, "whitespace-nowrap")} data-limpar-filtro><X className="w-4 h-4" /> Limpar filtro</button>}
              {!emResolvidas && (
                <button type="button" onClick={() => setFechados(todosAbertos ? new Set(clientes.map((c) => c.clienteId)) : new Set())}
                  disabled={clientes.length === 0} className={cn(botao, "whitespace-nowrap")} data-expandir-todos>
                  {todosAbertos ? "Recolher tudo" : "Expandir tudo"}
                </button>
              )}
            </div>
          )}
        </header>
        {emResolvidas ? (
          <TabelaResolvidas lista={resolvidasNaTela} filtrando={filtrando} onLimpar={limpar} />
        ) : clientes.length === 0 ? (
          filtrando && analise.parcelas > 0
            ? <SemResultado frase="Nenhuma conta vencida com estes filtros." onLimpar={limpar} data-sem-inadimplentes />
            : <PrimeiraVez frase={analise.parcelas === 0 ? "Nenhuma conta a receber vencida." : aba === "andamento" ? MSG_INADIMPLENTES.vazioAndamento : "Nenhuma conta atrasada sem cobrança: as vencidas estão em andamento."} data-sem-inadimplentes />
        ) : (
          <>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-alt text-xs text-ink-muted">
                <tr>
                  <th className="w-10 px-4 py-2"><span className="sr-only">Marcar</span></th>
                  <th className="px-3 py-2 text-left font-medium">Descrição</th>
                  <th className="px-3 py-2 text-left font-medium">Vencimento</th>
                  <th className="px-3 py-2 text-right font-medium">Valor</th>
                  <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Histórico <Dica rotulo="Histórico" texto="As cobranças, os recebimentos, as renegociações e as perdas da conta." /></th>
                  <th className="px-4 py-2 text-right font-medium">Ações</th>
                </tr>
              </thead>
              {naTela.map((c) => {
                const aberto = !fechados.has(c.clienteId);
                const doCliente = marcadasDo(c);
                return (
                  <tbody key={c.clienteId} className="divide-y divide-surface-border border-t border-surface-border" data-grupo-cliente={c.clienteId}>
                    <tr data-cliente-inadimplente={c.clienteId} className="bg-surface-alt/40">
                      <td className="px-4 py-1.5">
                        {aberto && podePerdas && (
                          <label className={AREA_CAIXA_MARCAR}>
                            <input type="checkbox" checked={doCliente.length === c.parcelas.length} onChange={(e) => marcar(c.parcelas.map((p) => p.id), e.target.checked)}
                              className={CAIXA_MARCAR} aria-label={`Marcar todas as contas de ${c.nome}`} data-marcar-cliente={c.clienteId} />
                          </label>
                        )}
                      </td>
                      <td colSpan={5} className="pl-3 pr-4 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {/* A seleção na linha do cliente; sem espaço, desce para a de baixo */}
                          <div className="flex flex-1 flex-wrap items-center gap-x-5 gap-y-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Link href={hrefVencidasDoCliente(c.clienteId)} className="font-semibold text-ink hover:text-primary-700 hover:underline overflow-hidden text-ellipsis whitespace-nowrap"
                                title="Ver as vencidas do cliente no Contas a receber" data-vencidas-cliente>{c.nome}</Link>
                              <span className="shrink-0 rounded-full bg-surface-alt border border-surface-border px-2 text-xs tabular-nums text-ink-muted" title={plural(c.parcelas.length, "conta", "contas")} data-numero-contas>{c.parcelas.length}</span>
                              <span className="hidden lg:inline text-xs text-ink-muted whitespace-nowrap">maior atraso {dias(c.maiorAtraso)} · {c.percentual.toLocaleString("pt-BR")}% do total</span>
                            </div>
                            {aberto && podePerdas && (
                              <BarraSelecao marcadas={doCliente.length} cliente={c.clienteId} onRenegociar={() => setAcao({ tipo: "renegociar", cliente: c, contas: doCliente })}
                                onPerda={() => setAcao({ tipo: "perdas", cliente: c, parcelas: c.parcelas.filter((p) => marcadas.has(p.id)) })} />
                            )}
                          </div>
                          <span className="text-sm text-ink-muted whitespace-nowrap">Total: <span className="font-semibold tabular-nums text-atrasado">{formatarMoeda(c.total)}</span></span>
                          <MenuAcoes rotulo={`Ações de ${c.nome}`} dadosGatilho={{ "data-acoes-cliente": c.clienteId }}>
                            {itensCliente(c)}
                          </MenuAcoes>
                          <button type="button" onClick={() => alternar(c.clienteId)} aria-expanded={aberto}
                            aria-label={aberto ? `Fechar as contas de ${c.nome}` : `Abrir as contas de ${c.nome}`}
                            className="p-1 -mr-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt" data-abrir-cliente>
                            {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {aberto && c.parcelas.map((p) => (
                      <tr key={p.id} data-parcela-vencida={p.id} className={cn(marcadas.has(p.id) && "bg-primary-50")}>
                        <td className="px-4 py-2">
                          {podePerdas && (
                            <label className={AREA_CAIXA_MARCAR}>
                              <input type="checkbox" checked={marcadas.has(p.id)} onChange={(e) => marcar([p.id], e.target.checked)} className={CAIXA_MARCAR} aria-label={`Marcar ${p.numero}`} data-marcar-parcela={p.id} />
                            </label>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Link href={`/financeiro/contas-receber?conta=${p.id}`} className="text-ink hover:text-primary-700 hover:underline" title="Abrir a conta" data-abrir-conta>
                            <span className="text-ink-muted mr-2">{p.numero}</span>{p.descricao}
                          </Link>
                          {p.semNota && <span className="block text-xs text-atencao-texto" data-sem-nota>{SEM_NOTA}</span>}
                          {p.emailDevolvido && <span className="block text-xs text-atencao-texto" data-email-devolvido>{EMAIL_DEVOLVIDO}</span>}
                          {p.andamento && <span className="block text-xs text-primary-700" data-andamento={p.andamento.tipo}>{p.andamento.texto}</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{dia(p.vencimento)} <span className="block xl:inline xl:ml-1.5 text-xs text-atrasado">{dias(p.dias)} de atraso</span>{p.semJuros && <span className="block text-xs text-ink-muted" data-sem-juros>{p.semJuros}</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatarMoeda(p.saldo)}</td>
                        <td className="px-3 py-2 text-center">{botaoHistorico(c, p)}</td>
                        <td className="px-4 py-2 text-right">
                          <AcoesComBotao>
                            <MenuAcoes rotulo={`Ações de ${p.numero}`} dadosGatilho={{ "data-acoes-parcela": p.id }}>
                              {itensParcela(c, p)}
                            </MenuAcoes>
                          </AcoesComBotao>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
              <tfoot className="border-t border-surface-border bg-surface-alt font-semibold" data-total-inadimplentes>
                <tr>
                  <td colSpan={3} className="px-4 py-2">{rotuloTotal} · {plural(clientes.length, "cliente", "clientes")} · {plural(contas, "conta", "contas")}</td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatarMoeda(total)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
          {/* No celular, cartões: o cliente com o ⋮ dele e, aberto, as contas com o ⋮ de cada uma */}
          <ul className="sm:hidden divide-y divide-surface-border" data-cartoes-inadimplentes>
            {naTela.map((c) => {
              const aberto = !fechados.has(c.clienteId);
              const doCliente = marcadasDo(c);
              return (
                <li key={c.clienteId} className="px-3 py-2.5" data-cartao-cliente={c.clienteId}>
                  <div className="flex items-start gap-2">
                    <button type="button" onClick={() => alternar(c.clienteId)} aria-expanded={aberto} className="flex-1 min-w-0 text-left" data-abrir-cartao>
                      <span className="flex items-center gap-1 font-medium text-ink">
                        {aberto ? <ChevronDown className="w-4 h-4 shrink-0 text-ink-muted" /> : <ChevronRight className="w-4 h-4 shrink-0 text-ink-muted" />}
                        <span className="min-w-0 break-words">{c.nome}</span>
                      </span>
                      <span className="block pl-5 text-xs text-ink-muted">
                        {plural(c.parcelas.length, "conta", "contas")} · maior atraso <span className="text-atrasado whitespace-nowrap">{dias(c.maiorAtraso)}</span> · <span className="whitespace-nowrap" data-percentual-cartao>{c.percentual.toLocaleString("pt-BR")}% do total</span>
                      </span>
                    </button>
                    <span className="pt-0.5 font-semibold tabular-nums whitespace-nowrap text-atrasado">{formatarMoeda(c.total)}</span>
                    <MenuAcoes rotulo={`Ações de ${c.nome}`} dadosGatilho={{ "data-acoes-cliente-cartao": c.clienteId }}>{itensCliente(c)}</MenuAcoes>
                  </div>
                  {/* Como nas outras listas: no celular, a seleção só aparece com conta marcada */}
                  {aberto && podePerdas && doCliente.length > 0 && (
                    <div className="mt-2"><BarraSelecao marcadas={doCliente.length} cliente={`${c.clienteId}-cartao`} onRenegociar={() => setAcao({ tipo: "renegociar", cliente: c, contas: doCliente })}
                            onPerda={() => setAcao({ tipo: "perdas", cliente: c, parcelas: c.parcelas.filter((p) => marcadas.has(p.id)) })} /></div>
                  )}
                  {aberto && (
                    <ul className="mt-1.5 space-y-1.5">
                      {c.parcelas.map((p) => (
                        <li key={p.id} className="rounded-lg bg-surface-alt/60 pl-2.5 pr-1 py-2 text-sm" data-cartao-parcela={p.id}>
                          {/* A descrição divide a linha só com as ações; o vencimento e o valor usam a largura toda */}
                          <div className="flex items-start gap-2">
                            {podePerdas && (
                              <label className={AREA_CAIXA_MARCAR}>
                                <input type="checkbox" checked={marcadas.has(p.id)} onChange={(e) => marcar([p.id], e.target.checked)} className={CAIXA_MARCAR} aria-label={`Marcar ${p.numero}`} data-marcar-cartao={p.id} />
                              </label>
                            )}
                            <Link href={`/financeiro/contas-receber?conta=${p.id}`} className="flex-1 min-w-0 text-ink hover:text-primary-700 hover:underline">
                              <span className="text-ink-muted mr-1 whitespace-nowrap">{p.numero}</span>{p.descricao}
                            </Link>
                            {botaoHistorico(c, p)}
                            <div className="-my-1.5"><MenuAcoes rotulo={`Ações de ${p.numero}`} dadosGatilho={{ "data-acoes-parcela-cartao": p.id }}>{itensParcela(c, p)}</MenuAcoes></div>
                          </div>
                          <div className={cn("pr-2", podePerdas && "pl-7")}>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <span className="text-xs text-ink-muted">venceu {dia(p.vencimento)} · <span className="text-atrasado whitespace-nowrap">{dias(p.dias)}</span>{p.semJuros && <> · {p.semJuros}</>}</span>
                              <span className="font-medium tabular-nums whitespace-nowrap">{formatarMoeda(p.saldo)}</span>
                            </div>
                            {p.semNota && <span className="block text-xs text-atencao-texto">{SEM_NOTA}</span>}
                            {p.emailDevolvido && <span className="block text-xs text-atencao-texto">{EMAIL_DEVOLVIDO}</span>}
                            {p.andamento && <span className="block text-xs text-primary-700">{p.andamento.texto}</span>}
                          </div>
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
          <VerMaisLote {...lote} className="px-4 py-3 border-t border-surface-border" />
          </>
        )}
      </section>

      {acao?.tipo === "lembrete" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Enviar lembrete — ${acao.cliente.nome}`}>
          <EnviarLembrete cliente={acao.cliente} iniciais={acao.contas} remetente={remetente} onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "renegociar" && (
        <RenegociarCobrancas clienteId={acao.cliente.clienteId} clienteNome={acao.cliente.nome} iniciais={acao.contas ?? acao.cliente.parcelas.map((p) => p.id)}
          onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
      )}
      {acao?.tipo === "perda" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Marcar como perda: ${acao.parcela.numero}`} tamanho="sm">
          <MarcarPerda conta={{ id: acao.parcela.id, numero: acao.parcela.numero, status: "ATRASADO", valor: acao.parcela.valor ?? acao.parcela.saldo, valorRecebido: acao.parcela.valorRecebido ?? 0 }}
            onPronto={depoisDaAcao} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "perdas" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Marcar como perda: ${acao.cliente.nome}`} tamanho="sm">
          <PerdaEmLote contas={acao.parcelas.map((p) => ({ id: p.id, numero: p.numero, saldo: p.saldoConta ?? p.saldo, motivo: motivoNaoPerdaDaParcela(p) }))}
            onPronto={depoisDaAcao} onMudou={() => { setMarcadas(new Set()); router.refresh(); }} onCancelar={() => setAcao(null)} />
        </Modal>
      )}
      {acao?.tipo === "historico" && (
        <Modal aberto onFechar={() => setAcao(null)} titulo={`Histórico de cobranças — ${acao.parcela?.numero ?? acao.cliente.nome}`}>
          <HistoricoCobrancas clienteId={acao.cliente.clienteId} contaId={acao.parcela?.id} />
        </Modal>
      )}
    </div>
  );
}

/** Quem cobra: o nome, a chave PIX e se o e-mail da empresa está ativo (o Frivo envia; sem ele, abre o programa de e-mail) */
type RemetenteLembrete = { empresa: string; pix: string | null; emailAtivo?: boolean };

/** A fatura que venceu antes de a nota sair */
const SEM_NOTA = "Fatura sem NFS-e";
const EMAIL_DEVOLVIDO = "E-mail devolvido";

type Acao =
  | { tipo: "lembrete" | "renegociar"; cliente: ClienteInadimplente; /** Só estas contas (sem isso, todas as do cliente) */ contas?: string[] }
  | { tipo: "historico"; cliente: ClienteInadimplente; parcela?: ParcelaVencida }
  | { tipo: "perda"; cliente: ClienteInadimplente; parcela: ParcelaVencida }
  | { tipo: "perdas"; cliente: ClienteInadimplente; parcelas: ParcelaVencida[] };

/** As regras do servidor para a perda, com o que a linha sabe (a vencida em aberto, o saldo e o boleto) */
const motivoNaoPerdaDaParcela = (p: ParcelaVencida) =>
  motivoNaoMarcarPerda({ status: p.semNota ? "PREVISTO" : "ATRASADO", medicaoId: p.semNota ? p.id : null, valor: p.saldo, valorRecebido: 0, boletoStatus: p.boletoStatus ?? null, excluidaEm: null });

/** Quantas contas do cliente estão marcadas, com o Renegociar e o Marcar como perda só delas */
function BarraSelecao({ marcadas, cliente, onRenegociar, onPerda }: { marcadas: number; cliente: string; onRenegociar: () => void; onPerda: () => void }) {
  const motivo = marcadas === 0 ? "Marque ao menos uma conta" : undefined;
  return (
    <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap text-sm text-ink-muted" data-barra-selecao={cliente}>
      <span className="max-sm:basis-full whitespace-nowrap">{marcadas} {marcadas === 1 ? "registro selecionado" : "registros selecionados"}</span>
      <Button type="button" size="sm" variant="secondary" disabled={marcadas === 0} title={motivo} onClick={onRenegociar} data-renegociar-marcadas={cliente}>Renegociar</Button>
      <Button type="button" size="sm" variant="secondary" disabled={marcadas === 0} title={motivo} onClick={onPerda} data-perda-marcadas={cliente}>Marcar como perda</Button>
    </div>
  );
}

/**
 * Enviar lembrete: as vencidas do cliente (todas marcadas, menos a fatura sem a nota, ou só a da linha; dá para mudar), a prévia da mensagem e o canal. O WhatsApp
 * abre com a mensagem; o e-mail sai pelo Frivo (sem o e-mail da empresa ativo, abre o programa de e-mail). A cobrança
 * fica no histórico de cada conta.
 */
function EnviarLembrete({ cliente, iniciais, remetente, onPronto, onCancelar }: {
  cliente: ClienteInadimplente; iniciais?: string[]; remetente: RemetenteLembrete | null; onPronto: () => void; onCancelar: () => void;
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(iniciais ?? cliente.parcelas.filter((p) => !p.semNota).map((p) => p.id)));
  const [erro, setErro] = useState("");
  // Caçada da cobrança K-1: o duplo clique abria duas janelas e gravava duas cobranças em cada conta (a janela só fecha
  // quando o registro volta); a trava é síncrona e só o erro destrava
  const enviando = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  // A cobrança é da conta inteira, mesmo com a lista mostrando só a parte de uma categoria
  const parcelas = cliente.parcelas.map((p) => ({ ...p, saldo: p.saldoConta ?? p.saldo }));
  const escolhidas = parcelas.filter((p) => marcadas.has(p.id));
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
      if (!r.ok) { destravar(); setErro(d.erro ?? "Não foi possível registrar o lembrete. Tente de novo."); return; }
      toast(d.para ? MSG_INADIMPLENTES.lembreteEnviado(d.para) : MSG_INADIMPLENTES.lembreteRegistrado(d.registradas ?? escolhidas.length), "sucesso");
      onPronto();
    }).catch(() => { destravar(); setErro("Sem conexão: o lembrete não ficou no histórico. Tente de novo."); });
  }

  return (
    <div className="space-y-4" data-modal-lembrete>
      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-erro-lembrete>{erro}</p>}
      <fieldset className="space-y-1.5 min-w-0">
        <legend className="text-sm font-medium text-ink mb-1">Contas no lembrete</legend>
        {parcelas.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm min-w-0">
            <input type="checkbox" checked={marcadas.has(p.id)} onChange={() => alternar(p.id)} className="accent-primary-600" data-lembrete-conta={p.id} />
            <span className="text-ink-muted shrink-0">{p.numero}</span>
            <span className="truncate flex-1 min-w-0">{p.descricao}{p.semNota && <span className="text-atencao-texto"> · {SEM_NOTA}</span>}</span>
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

/** O histórico de cobranças do cliente (ou só o da conta): lembretes, boletos, recebimentos, renegociações e perdas, o mais novo primeiro */
function HistoricoCobrancas({ clienteId, contaId }: { clienteId: string; contaId?: string }) {
  const [lista, setLista] = useState<EventoCobranca[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    fetch(`${API_INADIMPLENTES}/historico?clienteId=${encodeURIComponent(clienteId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: EventoCobranca[]) => { if (vivo) setLista(contaId ? d.filter((e) => e.contaId === contaId) : d); })
      .catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [clienteId, contaId, tentativa]);
  if (falhou) return <ErroAoCarregar compacto oque="o histórico" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} data-historico-falhou />;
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
function TabelaResolvidas({ lista, filtrando, onLimpar }: { lista: ContaResolvida[]; filtrando: boolean; onLimpar: () => void }) {
  const lote = useLotes(lista.length, String(filtrando), { tamanho: 50 });
  const naTela = lista.slice(0, lote.mostrados);
  if (!lista.length) {
    return filtrando
      ? <SemResultado frase="Nenhuma conta resolvida com estes filtros." onLimpar={onLimpar} data-sem-resolvidas />
      : <PrimeiraVez frase={MSG_INADIMPLENTES.vazioResolvidas} data-sem-resolvidas />;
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
          {naTela.map((c) => (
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
      {naTela.map((c) => (
        <li key={c.id} className="px-4 py-3 text-sm" data-cartao-resolvida={c.id}>
          <div className="flex justify-between gap-2">
            <span className="min-w-0 font-medium text-ink break-words">{c.clienteNome}</span>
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
    <VerMaisLote {...lote} className="px-4 py-3 border-t border-surface-border" />
    </>
  );
}

