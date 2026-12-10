"use client";

import { useMemo, useState, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { AcoesLote } from "@/components/financeiro/acoes-lote";
import { RenegociarCobrancas } from "@/components/financeiro/renegociar-modal";
import { motivoSelecaoInvalida } from "@/lib/financeiro/renegociacao";
import { cn, formatarMoeda, formatarData, formatarCpfCnpj, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { AVISO_PENDENTE, DIAS_SEM_AVISO, statusVisualReceber } from "@/lib/financeiro-status";
import { ContaReceberAcoes } from "@/components/financeiro/conta-receber-acoes";
import { BotaoNovaReceita } from "@/components/financeiro/lancamento/botao-nova-receita";
import { ContaReceberDetalhes } from "@/components/financeiro/conta-receber-detalhes";
import { origemComLink } from "@/lib/financeiro/conta-receber-gestao";
import { SincronizarBoletos } from "@/components/financeiro/sincronizar-boletos";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import {
  Receipt, AlertTriangle, CalendarClock, CheckCircle2, Search, SlidersHorizontal,
  Download, Barcode, Loader2, Sigma, Handshake, X,
} from "lucide-react";
import { BarraPeriodo, CardResumo, GradeCards, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros, FiltroBusca, filtroCancelados, FiltroTextoUrl, inputFiltro } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { CHAVES_RECEBER, totaisReceber } from "@/lib/listagem/totais-selecao";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { recebidaEmParte, resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import type { LinhaRateioView } from "@/lib/financeiro/rateio";

export interface ContaView {
  id: string; numero: string; descricao: string; valor: number;
  /** Categoria ligada (por id) e o texto antigo (só exibido quando não há vínculo) */
  categoriaId: string | null; categoria: string | null;
  dataVencimento: string | null; dataRecebimento: string | null; status: string; banco: string | null;
  clienteId: string; clienteNome: string; clienteCnpj: string | null; clienteLogo: string | null;
  formaPagamento: string | null;
  whatsapp: string | null; email: string | null; notificacaoEnviadaEm: string | null;
  boletoStatus: string | null; boletoEmitidoEm: string | null; boletoVencimento: string | null;
  boletoLinhaDigitavel: string | null; boletoCodigoBarras: string | null; boletoPixCopiaECola?: string | null;
  /** Gestão (CR robusto) */
  observacao?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  medicaoNumero?: string | null; orcamentoCodigo?: string | null; contratoNumero?: string | null; medicaoAvulsa?: boolean | null;
  /** O-4: a conta do plano de recebimento da obra */
  projetoId?: string | null; projetoNumero?: string | null;
  /** O-4 (PR C): a medição da obra ou a liberação da retenção */
  projetoMedicaoId?: string | null; projetoMedicaoNumero?: number | null; projetoRetencao?: boolean | null;
  /** A fatura desta conta espera o pedido do cliente (etiqueta "Aguardando pedido" que abre a gaveta) */
  aguardandoPedido?: boolean;
  notas?: { status: string }[];
  /** Baixa parcial: quanto já entrou (o saldo é valor − valorRecebido) */
  valorRecebido?: number;
  /** Parcela: o lançamento de onde saiu e "n/N" */
  lancamentoId?: string | null; lancamentoNumero?: string | null; parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Repetir lançamento (PR 4): a regra, o número no conjunto ("5/12") e quantas seguintes ainda estão em aberto */
  recorrenciaId?: string | null; recorrenciaNumero?: number | null; recorrenciaTotal?: number | null; recorrenciaProximas?: number;
  /** Perda: o saldo dado como perdido na marcação */
  valorPerda?: number | null;
  /** Faz parte de uma renegociação (a conta nova ou parcela dela) / a renegociação para onde foi o saldo */
  renegociacao?: boolean;
  renegociadaEmNumero?: string | null;
  /** Rateio (PR 3): as categorias da conta (duas ou mais); a etiqueta mostra "2 categorias" */
  rateio?: LinhaRateioView[] | null;
}
interface Opcao { id: string; nome: string }

/** Cards do período (lib/listas/filtros: CARDS_PERIODO_RECEBER): quantidade + R$ */
export type ResumoReceber = Record<CardKey, { v: number; q: number }>;

export interface FiltrosReceber {
  q: string; card: string; clienteId: string; categoria: string; forma: string; banco: string;
  /** Centro de custo (o da conta ou o de qualquer linha do rateio) */
  centro?: string;
  valorMin: string; valorMax: string; vencDe: string; vencAte: string;
  /** chips de status visual, separados por vírgula */
  status: string;
  /** ?conta=<id>: abre a conta direto na gaveta de detalhes (links do orçamento/medição/OS) */
  conta?: string;
  /** "Mostrar cancelados" ligado (conta como filtro além do período) */
  cancelados?: string;
  /** FIN-12: "pendente" = só as vencidas há mais de DIAS_SEM_AVISO dias sem aviso ao cliente (alerta do painel) */
  aviso?: string;
}

type CardKey = "VENCIDO" | "VENCE_HOJE" | "A_VENCER" | "RECEBIDO" | "PERDA" | "TOTAL";

/**
 * Contas a Receber no padrão da casa: período (‹ mês ›, personalizado ou todo o período — pelo
 * VENCIMENTO) + cards do período clicáveis como filtro, e a lista em "cara de planilha" no desktop
 * (cartões no celular). Busca, filtros, período e paginação rodam no SERVIDOR (a URL é a fonte da
 * verdade); a exportação CSV exporta o FILTRO (com o período), não a página.
 */
export function ContasReceberView(props: PropsReceber) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados" + a escolha para renegociar)
  return <SelecaoLinhasProvider idsPagina={props.contas.map((c) => c.id)}><ContasReceberCorpo {...props} /></SelecaoLinhasProvider>;
}

interface PropsReceber {
  contas: ContaView[]; clientes: Opcao[]; categorias: CategoriaFinanceiraOpcao[];
  /** Os centros de custo do filtro (ativos e inativos) */
  centros?: { id: string; nome: string; ativo: boolean }[];
  interAtivo: boolean; resumo: ResumoReceber; total: number; totalFiltrado: number;
  /** Quem cobra e a chave PIX: vão na mensagem de cobrança */
  remetente?: { empresa: string; pix: string | null };
  /** A conta bancária padrão da empresa: vem marcada ao informar o recebimento de uma conta sem conta */
  contaPadraoId?: string | null;
  /** O que falta receber no filtro (abertas, pelo saldo) */
  abertoFiltrado?: number;
  pagina: number; porPagina: number; filtros: FiltrosReceber; periodo: PeriodoTela;
}

function ContasReceberCorpo({
  contas, clientes, categorias, centros = [], interAtivo, remetente, contaPadraoId, resumo, total, totalFiltrado, abertoFiltrado, pagina, porPagina, filtros, periodo,
}: PropsReceber) {
  const { pode } = usePermissoes();
  const podeCobrar = pode("financeiro", "contasReceber");
  const { busca, setBusca, navegar, pendente } = useListagemUrl({
    chave: "contas-receber", qAtual: filtros.q, paramBusca: "q",
  });
  const [detalheId, setDetalheId] = useState<string | null>(filtros.conta || null);
  const fecharDetalhe = () => { setDetalheId(null); if (filtros.conta) navegar({ conta: null }); };
  const acoes = (c: ContaView) => (
    <ContaReceberAcoes conta={{ ...c, interAtivo, remetente, contaPadraoId }} categorias={categorias} onDetalhes={() => setDetalheId(c.id)} />
  );
  // Seleção de linhas (caixa em toda cobrança): pinta a linha, soma no painel do rodapé e abre a barra
  // flutuante — "Ações em lote" (quem pode cobrar) e, para quem tem Financeiro › Perdas, "Renegociar"
  // (a barra diz por que não dá, se não der)
  const router = useRouter();
  const podeRenegociar = pode("financeiro", "perdas");
  const podeLote = podeCobrar;
  const { selecionados, limpar } = useSelecaoLinhas();
  const [renegociando, setRenegociando] = useState(false);
  const selecionadas = useMemo(() => contas.filter((c) => selecionados.has(c.id)), [contas, selecionados]);
  const listaEscolhidas = podeRenegociar ? selecionadas : [];
  const motivoEscolha = listaEscolhidas.length ? motivoSelecaoInvalida(listaEscolhidas) : null;
  const saldoEscolhidas = selecionadas.reduce((s, c) => s + saldoDaConta(c), 0);
  const comBarra = selecionadas.length > 0 && (podeLote || podeRenegociar);
  const caixa = (c: ContaView) => <CheckboxSelecao id={c.id} rotulo={c.numero} data-escolher-conta={c.id} />;
  // Painel do rodapé: totais do período (os cards) ou só das marcadas (lib/listagem/totais-selecao)
  const totaisSelecao = useMemo(() => totaisReceber(selecionadas), [selecionadas]);
  const statusChips = useMemo(() => new Set(filtros.status.split(",").filter(Boolean)), [filtros.status]);
  const card = filtros.card as CardKey | "";

  const comStatus = useMemo(() => contas.map((c) => ({ c, sv: statusVisualReceber(c.status, c.dataVencimento) })), [contas]);
  function toggleStatus(chave: string) {
    const s = new Set(statusChips);
    s.has(chave) ? s.delete(chave) : s.add(chave);
    navegar({ status: [...s].join(",") || null });
  }
  /** Exporta o FILTRO inteiro (o servidor monta o CSV com o mesmo where da tela). */
  function exportar() {
    window.location.href = `/api/contas-receber/exportar${window.location.search}`;
  }

  // FIN-21: o "Total do filtro" do rodapé só quando há filtro além do período (senão repete o card "Total")
  const comFiltro = temFiltroAlemDoPeriodo(filtros);
  // Nada no período: com um card ligado, diz qual e oferece tirá-lo (FIN-22); sem card, oferece todo o período
  const noPeriodo = periodo.tipo === "todos" ? "" : ` em ${periodo.tipo === "mes" ? periodo.rotulo.toLowerCase() : "o período"}`;
  const Vazio = () => (
    <div className="flex flex-col items-center gap-2 py-10 text-center" data-lista-vazia>
      <p className="text-sm font-medium text-ink">{card && VAZIO_CARD[card] ? `${VAZIO_CARD[card]}${noPeriodo}` : periodo.tipo === "todos" ? "Nenhuma cobrança encontrada" : `Nenhuma cobrança${noPeriodo}`}</p>
      {card ? (
        <button type="button" onClick={() => navegar({ card: null })} className="text-sm text-primary-600 hover:underline" data-tirar-card>Tirar filtro</button>
      ) : periodo.tipo !== "todos" && (
        <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>Ver todo o período</button>
      )}
    </div>
  );

  const inputCls = "bg-white border border-surface-border rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all";

  const CARDS: { key: CardKey; rotulo: string; icone: ComponentType<{ className?: string }>; cor: string; dica?: string }[] = [
    { key: "VENCIDO", rotulo: "Vencidos", icone: AlertTriangle, cor: "text-atrasado", dica: "Pelo que falta receber: a parte já recebida não entra." },
    { key: "VENCE_HOJE", rotulo: "Vencem hoje", icone: CalendarClock, cor: "text-atencao-texto" },
    { key: "A_VENCER", rotulo: "A vencer", icone: Receipt, cor: "text-primary-600", dica: "Inclui as previsões (contratos e orçamentos aprovados). Pelo que falta receber." },
    { key: "RECEBIDO", rotulo: "Recebidos", icone: CheckCircle2, cor: "text-success-600" },
    // "Perdas" sai do topo (fica no botão do cabeçalho e no painel de totais): 5 cards, como no Conta Azul
    { key: "TOTAL", rotulo: "Total do período", icone: Sigma, cor: "text-ink", dica: "Todas as contas do período, menos as canceladas. A renegociação não soma de novo: entra a conta original." },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Receipt className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Contas a receber</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* "Perdas" saiu do topo e da barra lateral: ver perdas = filtro de status "Perda"; marcar/desmarcar
              perda virou ação dentro de "Editar" a conta (conta-receber-acoes). */}
          {interAtivo && <SincronizarBoletos />}
          <button onClick={exportar} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors"><Download className="w-4 h-4" /> Exportar</button>
          {/* UX-8 (G14): o botão segue a MESMA permissão do POST de criação — nunca leva a um 403 */}
          {podeCobrar && <BotaoNovaReceita />}
        </div>
      </div>

      {/* Barra enxuta e compacta (sem card branco gordo): período (pelo vencimento) + busca + "Mais filtros" */}
      <BarraFiltros
        compacto
        periodo={<BarraPeriodo rotulo="Vencimento" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data de vencimento." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar contas a receber" carregando={pendente} />}
        paramBusca="q" navegar={navegar}
        filtros={[
          { id: "clienteId", label: "Cliente", params: ["clienteId"], render: () => (
            <FiltroBusca param="clienteId" rotulo="Cliente" valor={filtros.clienteId} onChange={(v) => navegar({ clienteId: v || null })}
              opcoes={clientes.map((c) => ({ value: c.id, label: c.nome }))} />
          ) },
          { id: "categoria", label: "Categoria", params: ["categoria"], render: () => (
            /* Filtro: inclui as inativas (contas antigas continuam filtráveis) */
            <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
              opcoes={categorias.filter((c) => !c.grupo && (!c.tipo || c.tipo === "RECEITA" || c.id === filtros.categoria)).map((c) => ({ value: c.id, label: c.ativo ? c.nome : `${c.nome} (inativa)` }))} />
          ) },
          { id: "centro", label: "Centro de custo", params: ["centro"], render: () => (
            <FiltroBusca param="centro" rotulo="Centro de custo" vazio="Todos" valor={filtros.centro ?? ""} onChange={(v) => navegar({ centro: v || null })}
              opcoes={centros.map((c) => ({ value: c.id, label: c.ativo ? c.nome : `${c.nome} (inativo)` }))} />
          ) },
          { id: "forma", label: "Forma de pagamento", params: ["forma"], render: () => (
            <select value={filtros.forma} onChange={(e) => navegar({ forma: e.target.value || null })} className={inputFiltro(filtros.forma)} aria-label="Forma de pagamento" data-filtro="forma">
              <option value="">Todas</option>
              {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) },
          { id: "banco", label: "Banco", params: ["banco"], render: () => <FiltroTextoUrl param="banco" navegar={navegar} placeholder="Banco" rotulo="Banco" /> },
          { id: "valor", label: "Valor (de / até)", params: ["valorMin", "valorMax"], render: () => (
            <div className="flex gap-2">
              <FiltroTextoUrl param="valorMin" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor de" />
              <FiltroTextoUrl param="valorMax" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor até" />
            </div>
          ) },
          { id: "status", label: "Status", params: ["status"], largo: true, render: () => (
            <div className="flex flex-wrap gap-1.5">
              {(["PREVISTO", "A_VENCER", "VENCE_HOJE", "VENCIDO", "PARCIAL", "PAGO", "PERDA", "RENEGOCIADO", "CANCELADO"] as const).map((s) => (
                <button key={s} type="button" data-chip-status={s} onClick={() => toggleStatus(s)} aria-pressed={statusChips.has(s)}
                  className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors", statusChips.has(s) ? "bg-primary-500 border-primary-500 text-white" : "bg-white border-surface-border text-ink-muted hover:border-primary-300")}>
                  {LABEL_CHAVE[s]}
                </button>
              ))}
            </div>
          ) },
          { id: "aviso", label: "Aviso ao cliente", params: ["aviso"], render: () => (
            <select value={filtros.aviso ?? ""} onChange={(e) => navegar({ aviso: e.target.value || null })} className={inputFiltro(filtros.aviso ?? "")} aria-label="Aviso ao cliente" data-filtro="aviso">
              <option value="">Todas</option>
              <option value={AVISO_PENDENTE}>Vencidas há mais de {DIAS_SEM_AVISO} dias, sem aviso</option>
            </select>
          ) },
          filtroCancelados(navegar),
        ]}
      />
      <GradeCards colunas={5}>
        {CARDS.map((c) => (
          <CardResumo key={c.key} id={c.key} rotulo={c.rotulo} icone={c.icone} cor={c.cor} dica={c.dica}
            v={resumo[c.key].v} q={resumo[c.key].q} unidade={["conta", "contas"]}
            ativo={card === c.key} onClick={() => navegar({ card: card === c.key ? null : c.key })} />
        ))}
      </GradeCards>

      <div className="card overflow-hidden">
        {/* Celular: um cartão por conta (toque abre os detalhes; ações no ⋮) */}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes-receber>
          {comStatus.length === 0 ? (
            <li><Vazio /></li>
          ) : comStatus.map(({ c, sv }) => {
            const origem = origemComLink(c);
            return (
              <li key={c.id} className={cn("flex items-start gap-3 px-4 py-3", sv.linhaVermelha && "bg-atrasado-claro", selecionados.has(c.id) && "bg-primary-50")} data-cartao-conta={c.id} data-selecionada={selecionados.has(c.id) ? "" : undefined}>
                <div className="pt-1 w-4 shrink-0">{caixa(c)}</div>
                <button type="button" onClick={() => setDetalheId(c.id)} className="flex-1 min-w-0 text-left" aria-label={`Ver detalhes de ${c.numero}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-ink truncate">{c.clienteNome}</p>
                    <p className="font-bold text-success-700 shrink-0">{formatarMoeda(c.valor)}</p>
                  </div>
                  <p className="text-xs text-ink-muted truncate">{c.numero} · {resumoDoLancamento(c)}</p>
                  {c.status === "RENEGOCIADO" && (
                    <p className="text-xs text-ink-muted mt-0.5" data-renegociada-cartao>
                      Renegociada{c.renegociadaEmNumero ? ` em ${c.renegociadaEmNumero}` : ""}{(c.valorRecebido ?? 0) > 0 && ` · recebido ${formatarMoeda(c.valorRecebido ?? 0)}`}
                    </p>
                  )}
                  {c.status === "PERDA" && (
                    <p className="text-xs text-ink-muted mt-0.5" data-perda-cartao>
                      Perdido <strong className="text-ink">{formatarMoeda(c.valorPerda ?? 0)}</strong>{(c.valorRecebido ?? 0) > 0 && ` · recebido ${formatarMoeda(c.valorRecebido ?? 0)}`}
                    </p>
                  )}
                  {recebidaEmParte(c) && (
                    <p className="text-xs text-ink-muted mt-0.5" data-parcial-cartao>
                      Recebido {formatarMoeda(c.valorRecebido ?? 0)} · <strong className="text-ink">falta {formatarMoeda(saldoDaConta(c))}</strong>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
                    <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)}>{sv.label}</span>
                    {recebidaEmParte(c) && <SeloParcial />}
                    <span className="text-xs text-ink-subtle">{c.dataVencimento ? `Vence ${formatarData(c.dataVencimento)}` : "Sem vencimento"}</span>
                    {origem && <span className="text-xs text-acento">{origem.rotulo}</span>}
                    {c.aguardandoPedido && <span className="pill-atencao text-[11px] px-2" data-aguardando-pedido-conta>Aguardando pedido</span>}
                    {c.boletoStatus === "EMITIDO" && <Barcode className="w-3.5 h-3.5 text-ok-texto" aria-label="Boleto emitido" />}
                  </div>
                </button>
                <div className="shrink-0 -mr-1">{acoes(c)}</div>
              </li>
            );
          })}
        </ul>

        {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
        <div data-tabela-receber>
          {comStatus.length === 0 ? <div className="hidden md:block"><Vazio /></div> : (
            <TabelaPro
              tela="contas-receber"
              colunas={[
                { id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" } satisfies ColunaPro,
                { id: "vencimento", titulo: "Vencimento", largura: 96 },
                { id: "numero", titulo: "Nº", largura: 112, classe: "truncate" },
                { id: "cliente", titulo: "Cliente", largura: 220, obrigatoria: true },
                { id: "descricao", titulo: "Descrição" },
                { id: "categoria", titulo: "Categoria", largura: 160, oculta: true },
                { id: "situacao", titulo: "Situação", largura: 128 },
                { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
                { id: "emAberto", titulo: "Em aberto (R$)", alinhar: "direita", largura: 120 },
                { id: "acoes", titulo: "Ações", fixa: true, largura: 40, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={comStatus.map(({ c, sv }) => {
                const origem = origemComLink(c);
                return {
                  id: c.id,
                  atributos: { "data-linha-conta": c.id },
                  classe: sv.linhaVermelha ? "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70" : undefined,
                  titulos: { numero: c.numero },
                  celulas: {
                    sel: caixa(c),
                    vencimento: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{c.dataVencimento ? formatarData(c.dataVencimento) : "—"}</span>,
                    numero: <span className={cn(PLANILHA.codigo, "font-normal text-ink-subtle")} data-numero-conta>{c.numero}</span>,
                    cliente: <p className={cn(PLANILHA.nome, "truncate")} title={c.clienteCnpj ? `${c.clienteNome} · ${formatarCpfCnpj(c.clienteCnpj)}` : c.clienteNome}>{c.clienteNome}</p>,
                    descricao: (
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <button type="button" onClick={() => setDetalheId(c.id)} title={resumoDoLancamento(c)} className="min-w-0 text-left text-ink hover:text-primary-600 truncate" data-abrir-detalhes={c.id}>{resumoDoLancamento(c)}</button>
                        {origem && <Link href={origem.href} title={origem.rotulo} className="shrink-0 max-w-[45%] truncate text-[11px] text-acento hover:underline" data-origem-conta>{origem.rotulo}</Link>}
                        {c.aguardandoPedido && c.medicaoId && <EtiquetaPedido situacao={{ aguardando: true, pedido: null }} alvo={{ medicaoId: c.medicaoId }} />}
                      </div>
                    ),
                    categoria: <CategoriaBadge conta={c} categorias={categorias} linhaUnica />,
                    situacao: (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)} data-situacao>
                          {sv.linhaVermelha && <AlertTriangle className="w-3 h-3" />}{sv.label}
                        </span>
                        {recebidaEmParte(c) && <SeloParcial />}
                        {c.boletoStatus === "EMITIDO" && <Barcode className="w-3.5 h-3.5 text-ok-texto" aria-label="Boleto emitido" />}
                      </span>
                    ),
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{valorSemMoeda(c.valor)}</span>,
                    // O que falta: igual ao valor sem baixa; menor na baixa parcial; 0 na recebida/cancelada
                    emAberto: (
                      <span className={cn(PLANILHA.numero, recebidaEmParte(c) ? "font-semibold text-atencao-texto" : "text-ink-muted")} data-em-aberto>
                        {c.status === "CANCELADO" ? "—"
                          : c.status === "PERDA" ? <span title={`Perdido: ${formatarMoeda(c.valorPerda ?? 0)}`} data-perdido>—</span>
                          : c.status === "RENEGOCIADO" ? <span title={c.renegociadaEmNumero ? `Renegociada em ${c.renegociadaEmNumero}` : "Renegociada"} data-renegociada>—</span>
                          : valorSemMoeda(saldoDaConta(c))}
                      </span>
                    ),
                    acoes: acoes(c),
                  },
                };
              })}
            />
          )}
        </div>

        {comStatus.length > 0 && <PainelTotais unidade={["cobrança", "cobranças"]} abertoInicial={false} lembrarComo="totais-receber"
          periodo={{
            rotulo: periodo.rotulo, subtitulo: periodo.tipo === "todos" ? "Todo o período" : periodo.rotulo,
            total: linhaTotal("TOTAL", resumo.TOTAL),
            linhas: CHAVES_RECEBER.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, resumo[k])),
          }}
          selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("TOTAL", totaisSelecao.TOTAL), linhas: CHAVES_RECEBER.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, totaisSelecao[k])) }}
        />}
        <div className="px-3 py-2 border-t border-surface-border bg-surface-alt/40 space-y-1.5">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="cobranças" />
          {comFiltro && comStatus.length > 0 && (
            <p className="text-[13px] text-ink-muted" data-total-filtrado>
              Total do filtro: <strong className="text-ink">{formatarMoeda(totalFiltrado)}</strong>
              {abertoFiltrado != null && <> · em aberto: <strong className="text-ink" data-aberto-filtrado>{formatarMoeda(abertoFiltrado)}</strong></>}
            </p>
          )}
        </div>
      </div>
      {/* Com a barra flutuante na tela, um respiro no fim para o painel de totais rolar acima dela */}
      {comBarra && <div className="h-24 md:h-20" aria-hidden data-espaco-barra />}
      <ContaReceberDetalhes id={detalheId} onFechar={fecharDetalhe} onAbrirConta={setDetalheId} onAlterada={() => router.refresh()} />

      {/* Barra da seleção: quantas, quanto falta, "Ações em lote" e "Renegociar" (mesmo cliente) */}
      {comBarra && (
        <div className="fixed inset-x-0 bottom-16 md:bottom-4 z-30 flex justify-center px-4 pointer-events-none" data-barra-selecao>
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-white shadow-card-hover px-4 py-3 max-w-full">
            <span className="text-sm text-ink" data-barra-contagem>
              <strong>{selecionadas.length}</strong> {selecionadas.length === 1 ? "conta" : "contas"} · falta <strong className="tabular-nums">{formatarMoeda(saldoEscolhidas)}</strong>
            </span>
            {motivoEscolha && <span role="alert" className="text-xs text-atencao-texto" data-motivo-escolha>{motivoEscolha}</span>}
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink px-2 py-1.5" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>
              {podeLote && <AcoesLote lista={{ tipo: "receber", contas: selecionadas }} onConcluido={() => { limpar(); router.refresh(); }} />}
              {podeRenegociar && (
                <button type="button" onClick={() => setRenegociando(true)} disabled={!!motivoEscolha}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600 px-4 py-2 rounded-lg disabled:opacity-50" data-abrir-renegociar>
                  <Handshake className="w-4 h-4" /> Renegociar
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <Modal aberto={renegociando} onFechar={() => setRenegociando(false)} titulo={`Renegociar — ${listaEscolhidas[0]?.clienteNome ?? ""}`} tamanho="lg">
        {renegociando && listaEscolhidas.length > 0 && (
          <RenegociarCobrancas clienteId={listaEscolhidas[0].clienteId} clienteNome={listaEscolhidas[0].clienteNome} iniciais={listaEscolhidas.map((c) => c.id)}
            onPronto={() => { setRenegociando(false); limpar(); router.refresh(); }} onCancelar={() => setRenegociando(false)} />
        )}
      </Modal>
    </div>
  );
}

/** Uma linha do painel de totais com o rótulo e a cor do card correspondente */
const ROTULO_TOTAL: Record<string, { rotulo: string; cor?: string }> = {
  VENCIDO: { rotulo: "Em aberto (Vencido)", cor: "text-atrasado" }, VENCE_HOJE: { rotulo: "Em aberto (Vence hoje)", cor: "text-atencao-texto" },
  A_VENCER: { rotulo: "Em aberto (A vencer)" }, RECEBIDO: { rotulo: "Recebidos", cor: "text-success-600" }, PERDA: { rotulo: "Perdas", cor: "text-atrasado-texto" },
  TOTAL: { rotulo: "Total" },
};
const linhaTotal = (chave: string, s: { v: number; q: number }): LinhaTotal => ({ chave, ...ROTULO_TOTAL[chave], v: s.v, q: s.q });

/** FIN-22: a lista vazia com um card ligado diz qual */
const VAZIO_CARD: Record<string, string> = {
  VENCIDO: "Nenhuma conta vencida", VENCE_HOJE: "Nenhuma conta vence hoje", A_VENCER: "Nenhuma conta a vencer",
  RECEBIDO: "Nenhuma conta recebida", PERDA: "Nenhuma perda", TOTAL: "Nenhuma conta",
};

/** FIN-21: algum filtro além do período (busca, card, painel "Mais filtros") */
export function temFiltroAlemDoPeriodo(f: object, chaves: string[] = ["q", "card", "clienteId", "categoria", "centro", "forma", "banco", "valorMin", "valorMax", "status", "cancelados", "aviso"]): boolean {
  return chaves.some((k) => !!(f as Record<string, unknown>)[k]);
}

const LABEL_CHAVE: Record<string, string> = { PREVISTO: "Previsto", A_VENCER: "A vencer", VENCE_HOJE: "Vence hoje", VENCIDO: "Vencido", PARCIAL: "Recebido em parte", PAGO: "Recebido", PERDA: "Perda", RENEGOCIADO: "Renegociada", CANCELADO: "Cancelado" };

/** Baixa parcial: entrou uma parte e ainda falta (a situação continua a do vencimento) */
function SeloParcial() {
  return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-atencao-claro text-atencao-texto" data-selo-parcial>Parcial</span>;
}

