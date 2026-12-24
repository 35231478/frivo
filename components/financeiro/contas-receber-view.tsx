"use client";

import { CabecalhoListaImpressa } from "@/components/financeiro/cabecalho-lista-impressa";
import { LinhaTotal as LinhaDoTotal, ValorTotal } from "@/components/documento/estilo-documento";
import type { EmpresaDocumento } from "@/components/documento/timbre-empresa";
import { Tabs } from "@/components/ui/tabs";
import { useEscolhasNaHora } from "@/components/listagem/use-endereco-na-hora";
import { baixarPeloLink } from "@/lib/baixar-cliente";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { AcoesLote } from "@/components/financeiro/acoes-lote";
import { CARTAO_VENCIDO, ClipeDoAnexo, CobrancaEnviada, LINHA_VENCIDA, TextoOuLink, Vencimento, type AnexoDaLinha } from "@/components/financeiro/linha-conta";
import { BarraPresa, PaginacaoTopo } from "@/components/listagem/barra-presa";
import { RenegociarCobrancas } from "@/components/financeiro/renegociar-modal";
import { EmitirNfeLote } from "@/components/fiscal/emitir-nfe-lote";
import { dicaDaParte, type ParteReceber } from "@/lib/financeiro/rateio-parte";
import { motivoSelecaoInvalida } from "@/lib/financeiro/renegociacao";
import { cn, formatarMoeda, formatarData, formatarCpfCnpj, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { AVISO_PENDENTE, CARDS_EM_ABERTO, DIAS_SEM_AVISO, situacaoNaTela, statusVisualReceber, textoVencida } from "@/lib/financeiro-status";
import type { PedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { BOLETO_PAGO, BOLETO_PROBLEMA, problemaDoBoleto, TEXTO_PROBLEMA } from "@/lib/financeiro/boleto-problema";
import { ContaReceberAcoes } from "@/components/financeiro/conta-receber-acoes";
import { venceuOuVenceHoje } from "@/lib/financeiro/vencimento-hoje";
import { BotaoNovaReceita } from "@/components/financeiro/lancamento/botao-nova-receita";
import { DetalheContaReceber } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";
import { Dica } from "@/components/ui/dica";
import { linhasDaDicaDoResumo, PARAM_DETALHE, PARAM_PAINEL } from "@/lib/financeiro/detalhe-lancamento";
import { hrefContaReceber, numeroNotaDaLista, numerosDasNotas, origemComLink } from "@/lib/financeiro/conta-receber-gestao";
import { useModulos } from "@/components/providers/modulos-provider";
import { SeloPedido } from "@/components/financeiro/pedido-boleto";
import { SincronizarBoletos, sincronizarBoletos } from "@/components/financeiro/sincronizar-boletos";
import { CategoriaBadge, contaTemCategoria } from "@/components/financeiro/categoria-badge";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { InputData } from "@/components/ui/input-data";
import { AlertTriangle, Barcode, BarChart3, Check, ChevronDown, Download, FileSpreadsheet, FileText, FileUp, Layers, Paperclip, Printer, Receipt, RefreshCw, Repeat, ScanLine, X } from "lucide-react";
import { ROTULO_IMPORTAR_IA, URL_IMPORTAR_IA } from "@/lib/financeiro/importacao-ia";
import { URL_IMPORTAR_RECEITAS } from "@/lib/importacao/receitas";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { textoEtiqueta, textoIntervalo, BarraFiltros, comOValorAtual, FiltroBusca, filtroCancelados, FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { CHAVES_RECEBER, totaisReceber } from "@/lib/listagem/totais-selecao";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { numeroNoConjunto, recebidaEmParte, resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import {
  ORIGENS_RECEBER, ROTULO_ORIGEM_FILTRO, ROTULO_SITUACAO_FILTRO, SITUACOES_FILTRO_RECEBER, TELA_TABELA_RECEBER, TELA_TABELA_RECEBER_ANTIGA,
  migrarPreferenciaReceber, valorAReceber, type OrigemFiltro,
} from "@/lib/financeiro/lista-receber";
import { ROTULO_PREVISTO_DO_FLUXO } from "@/lib/financeiro/fluxo-mensal";
import { DICA_COLUNA_RESUMO } from "@/lib/financeiro/lista-pagar";
import { textoDoFiltroReceber } from "@/lib/financeiro/relacao-receber";
import { ROTULO_RELACAO_MENU, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { hrefRelacaoDaTela } from "@/lib/financeiro/relacao-contas";
import { URL_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";
import { nomesDeCategorias, nomesDeCentros, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCategorias, type LinhaRateioView } from "@/lib/financeiro/rateio";
import { plural } from "@/lib/texto/plural";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export interface ContaView {
  id: string; numero: string; descricao: string; valor: number;
  /** Categoria ligada (por id) e o texto antigo (só exibido quando não há vínculo) */
  categoriaId: string | null; categoria: string | null;
  dataVencimento: string | null; dataRecebimento: string | null; status: string; banco: string | null;
  clienteId: string; clienteNome: string; clienteCnpj: string | null; clienteLogo: string | null;
  formaPagamento: string | null;
  whatsapp: string | null; email: string | null; notificacaoEnviadaEm: string | null;
  descontoAntecipado?: number | null; boletoStatus: string | null; boletoEmitidoEm: string | null; boletoVencimento: string | null;
  /** O boleto que venceu em dia sem banco e ainda não tem juros */
  semJuros?: string | null;
  boletoLinhaDigitavel: string | null; boletoCodigoBarras: string | null; boletoPixCopiaECola?: string | null;
  /** O pedido de boleto que o banco ainda não resolveu (o selo ao lado da situação) */
  pedidoBoleto?: PedidoNaTela | null;
  /** O banco que emitiu o boleto (vazio = Inter) */
  boletoBanco?: string | null;
  /** Gestão (CR robusto) */
  observacao?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null;
  /** Competência, código de referência e NSU; a previsão de recebimento (PR 6) */
  dataCompetencia?: string | null; codigoReferencia?: string | null; nsu?: string | null; previsaoRecebimento?: string | null;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  medicaoNumero?: string | null; orcamentoCodigo?: string | null; contratoNumero?: string | null; medicaoAvulsa?: boolean | null;
  /** O-4: a conta do plano de recebimento da obra */
  projetoId?: string | null; projetoNumero?: string | null;
  /** O-4 (PR C): a medição da obra ou a liberação da retenção */
  projetoMedicaoId?: string | null; projetoMedicaoNumero?: number | null; projetoRetencao?: boolean | null;
  /** A fatura desta conta espera o pedido do cliente (etiqueta "Aguardando pedido" que abre a gaveta) */
  aguardandoPedido?: boolean;
  notas?: { status: string; numero?: string | null }[];
  /** A origem pelas regras do filtro "Origem do lançamento" (a coluna) */
  origemFiltro?: OrigemFiltro;
  /** Os anexos da conta (o clipe da linha) */
  anexos?: AnexoDaLinha[];
  /** Com filtro de categoria ou centro: a parte da conta com rateio que é do filtro (a lista mostra e soma só ela) */
  parte?: ParteReceber | null;
  /** Baixa parcial: quanto já entrou (o saldo é valor − valorRecebido) */
  valorRecebido?: number;
  /** Parcela: o lançamento de onde saiu e "n/N" */
  lancamentoId?: string | null; lancamentoNumero?: string | null; parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Repetir lançamento (PR 4): a regra, o número no conjunto ("5/12") e quantas seguintes ainda estão em aberto */
  recorrenciaId?: string | null; recorrenciaNumero?: number | null; recorrenciaTotal?: number | null; recorrenciaProximas?: number;
  /** Número da parcela (18/12): a cobrança da competência do contrato, "7/12" (sem fim, "7"); calculada no servidor */
  contratoParcela?: number | null; contratoParcelaTotal?: number | null;
  /** Perda: o saldo dado como perdido na marcação */
  valorPerda?: number | null;
  /** Faz parte de uma renegociação (a conta nova ou parcela dela) / a renegociação para onde foi o saldo */
  renegociacao?: boolean;
  renegociadaEmNumero?: string | null;
  /** Rateio (PR 3): as categorias da conta (duas ou mais); a etiqueta mostra "2 categorias" */
  rateio?: LinhaRateioView[] | null;
  /** PR 7: os recebimentos que ainda valem (a origem diz se o "Definir como em aberto" do lote pode desfazê-los) */
  recebimentos?: { origem: string }[];
}
interface Opcao { id: string; nome: string }

/** Cards do período (lib/listas/filtros: CARDS_PERIODO_RECEBER): quantidade + R$ */
export type ResumoReceber = Record<CardKey, { v: number; q: number }>;

export interface FiltrosReceber {
  q: string; card: string; clienteId: string; categoria: string; forma: string;
  /** Centro de custo (o da conta ou o de qualquer linha do rateio) */
  centro?: string;
  valorMin: string; valorMax: string; vencDe: string; vencAte: string;
  /** chips de status visual, separados por vírgula */
  status: string;
  /** ?conta=<id>: abre a conta direto na gaveta de detalhes (links do orçamento/medição/OS) */
  conta?: string;
  /** "Mostrar cancelados" ligado (conta como filtro além do período) */
  cancelados?: string;
  /** "1": só o que forma o Previsto do Fluxo de caixa mensal */
  previsto?: string;
  /** FIN-12: "pendente" = só as vencidas há mais de DIAS_SEM_AVISO dias sem aviso ao cliente (alerta do painel) */
  aviso?: string;
  /** "problema" = só os boletos com problema (lib/financeiro/boleto-problema; o cartão do banco abre assim) */
  boleto?: string;
  /** PR 6: a Conta da barra ("id1,id2,branco"; vazio = todas), a origem, a data do lançamento e a previsão (de/até) */
  contas?: string; origem?: string; lancDe?: string; lancAte?: string; prevDe?: string; prevAte?: string;
  /** Faturar o mês (PR2): "1" = a aba Faturas (as contas que vêm de uma fatura) */
  fatura?: string;
  /** Os do Conta Azul que faltavam: recebimento (de/até), recorrência (SIM/NAO) e data de cadastro (de/até) */
  recDe?: string; recAte?: string; recorrencia?: string; cadDe?: string; cadAte?: string;
  /** PR 6: a coluna da ordem e o sentido (vazio = vencimento, do mais antigo) */
  ordem?: string; dir?: string;
}

type CardKey = "VENCIDO" | "VENCE_HOJE" | "A_VENCER" | "RECEBIDO" | "PERDA" | "TOTAL";

/**
 * Contas a receber no desenho do Conta Azul (docs/contas-receber/proposta.md, Parte 2; PR 6): período pelo
 * VENCIMENTO, busca, Conta e "Mais filtros" na barra; a faixa do resumo do período (filtra a lista); a seleção em cima
 * da tabela; as colunas dele, todas ordenáveis, com o "Resumo do lançamento". Cartões no celular. Busca, filtros,
 * ordem, período e paginação rodam no SERVIDOR (a URL é a fonte da verdade); a exportação CSV exporta o FILTRO.
 */
export function ContasReceberView(props: PropsReceber) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados" + a escolha para renegociar e o lote)
  return <SelecaoLinhasProvider idsPagina={props.contas.map((c) => c.id)}><ContasReceberCorpo {...props} /></SelecaoLinhasProvider>;
}

interface PropsReceber {
  /** Lista vazia no período: quantas contas o mesmo filtro tem em todo o período */
  noutroPeriodo?: number;
  contas: ContaView[]; clientes: Opcao[]; categorias: CategoriaFinanceiraOpcao[];
  /** Os centros de custo do filtro (ativos e inativos) */
  centros?: { id: string; nome: string; ativo: boolean }[];
  /** As contas bancárias da Conta da barra (ativas e inativas) e as escolhidas na URL (null = todas) */
  contasBancarias?: { id: string; nome: string; ativo: boolean }[];
  contasEscolhidas?: string[] | null;
  /** Quem assina o cabeçalho da lista impressa */
  empresaImpressao?: EmpresaDocumento | null;
  interAtivo: boolean; resumo: ResumoReceber; total: number; totalFiltrado: number;
  /** Quem cobra e a chave PIX: vão na mensagem de cobrança */
  remetente?: { empresa: string; pix: string | null; emailAtivo?: boolean };
  /** A conta bancária padrão da empresa: vem marcada ao informar o recebimento de uma conta sem conta */
  contaPadraoId?: string | null;
  /** O que falta receber no filtro (abertas, pelo saldo) */
  abertoFiltrado?: number;
  pagina: number; porPagina: number; filtros: FiltrosReceber; periodo: PeriodoTela;
}

/** Os valores que a lista mostra e soma: os da conta ou, no filtro, os da parte dela (as ações usam sempre os da conta) */
const naLista = (c: ContaView): ContaView => (c.parte ? { ...c, ...c.parte } : c);

/** A faixa do resumo (Parte 5): o valor na cor do significado; a quantidade de cada quadro fica no ⓘ */
const CARDS: { key: CardKey; rotulo: string; cor: string; dica?: string }[] = [
  { key: "VENCIDO", rotulo: "Vencidos (R$)", cor: "text-atrasado-texto" },
  { key: "VENCE_HOJE", rotulo: "Vencem hoje (R$)", cor: "text-atencao-texto" },
  { key: "A_VENCER", rotulo: "A vencer (R$)", cor: "text-acento" },
  { key: "RECEBIDO", rotulo: "Recebidos (R$)", cor: "text-ok-texto" },
  // "Perdas" fica fora da faixa (o total segue no painel de totais): 5, como no Conta Azul
  { key: "TOTAL", rotulo: "Total do período (R$)", cor: "text-acento", dica: "Todas as contas do período, menos as canceladas. Vencidos, vencem hoje e a vencer contam pelo que falta receber; recebidos, pelo que já entrou, no todo ou em parte. A conta renegociada sai, e no lugar dela entram as parcelas novas; o que já tinha sido recebido nela continua em Recebidos." },
];

/** O painel aberto (?conta= e o nível de cima, &painel=) não é filtro */
const NAVEGACAO_RECEBER = [PARAM_DETALHE, PARAM_PAINEL] as const;

/** Os botões secundários do topo (Relatórios ▾, Exportar, Imprimir) */
const BOTAO_TOPO = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

/** "N registros selecionados" (o lugar e o texto do Conta Azul, com o plural certo) */
export const rotuloSelecao = (n: number) => plural(n, "registro selecionado", "registros selecionados");

function ContasReceberCorpo({
  contas, clientes, categorias, centros = [], contasBancarias = [], contasEscolhidas = null, interAtivo, remetente, contaPadraoId, resumo, empresaImpressao, total, totalFiltrado, abertoFiltrado, noutroPeriodo = 0,
  pagina, porPagina, filtros, periodo,
}: PropsReceber) {
  const { pode, somenteLeitura } = usePermissoes();
  const podeCobrar = pode("financeiro", "contasReceber");
  // Sincronizar boletos grava (a situação de cada um): fora do perfil somente leitura (Contador)
  const sincroniza = interAtivo && !somenteLeitura;
  const podeFaturarMes = pode("financeiro", "medicoes");
  // ?conta= é o painel aberto, não filtro: não entra no filtro lembrado nem conta para a tela "abrir limpa"
  const { busca, setBusca, navegar, pendente } = useListagemUrl({
    chave: "contas-receber", qAtual: filtros.q, paramBusca: "q", navegacao: NAVEGACAO_RECEBER,
  });
  const router = useRouter();
  // O detalhe do lançamento (painel por cima da lista): abrir põe ?conta= na URL (pushState, sem ir ao servidor) e
  // fechar volta uma entrada do histórico; a lista por baixo (filtros, página, rolagem, seleção) não muda
  const { id: detalheId, abrir: abrirDetalhe, fechar: fecharDetalhe, painel, abrirPainel, abrirComPainel, fecharPainel } = useDetalheNaUrl({ inicial: filtros.conta || null, param: PARAM_DETALHE });
  const acoes = (c: ContaView, noCartao = false) => (
    <ContaReceberAcoes conta={{ ...c, interAtivo, remetente, contaPadraoId }} categorias={categorias} onDetalhes={() => abrirDetalhe(c.id)} onAbrirConta={abrirDetalhe}
      onPainel={(p) => abrirComPainel(c.id, p)} noCartao={noCartao} />
  );
  // Seleção de linhas (caixa em toda conta): pinta a linha, soma no painel do rodapé e vale para a faixa de cima da
  // tabela — "Renegociar" (quem tem Financeiro › Perdas) e "Ações em lote" (quem pode cobrar)
  const podeRenegociar = pode("financeiro", "perdas");
  const podeLote = podeCobrar;
  // Importar ▾ › Com ajuda da IA: a fila de documentos lidos (o mesmo Ler documento da Nova receita), com o módulo Frivo IA
  const comIa = useModulos().tem("frivoIa");
  const { selecionados, limpar , ativa: comSelecao } = useSelecaoLinhas();
  const [renegociando, setRenegociando] = useState(false);
  const selecionadas = useMemo(() => contas.filter((c) => selecionados.has(c.id)), [contas, selecionados]);
  const listaEscolhidas = podeRenegociar ? selecionadas : [];
  // Renegociar: nas Ações em lote, apagado com o motivo; no botão ao lado, o porquê aparece ao clicar e some quando a seleção muda
  const [avisoReneg, setAvisoReneg] = useState<string | null>(null);
  useEffect(() => { setAvisoReneg(null); }, [selecionados]);
  const motivoReneg = motivoSelecaoInvalida(listaEscolhidas, { cancelaBoleto: true });
  function renegociar() {
    const motivo = motivoReneg;
    if (motivo) { setAvisoReneg(listaEscolhidas.length ? motivo : "Selecione as contas que vão para a renegociação."); return; }
    setRenegociando(true);
  }
  // NF-e em lote (PR3b): quem tem Financeiro › Emitir NF-e; só a receita original (não a parcela) e não cancelada
  const podeNfeLote = pode("financeiro", "emitirNfe") && !somenteLeitura;
  const [nfeLote, setNfeLote] = useState<{ tipo: "RECEITA"; id: string }[] | null>(null);
  const aptasNfe = selecionadas.filter((c) => c.status !== "CANCELADO" && !c.lancamentoId);
  const motivoNfe = aptasNfe.length ? null : selecionadas.length ? "Parcelas e contas canceladas não levam NF-e. Use a receita original." : "Selecione as receitas da nota.";
  function emitirNfeLote() {
    if (motivoNfe) { setAvisoReneg(motivoNfe); return; }
    setNfeLote(aptasNfe.map((c) => ({ tipo: "RECEITA" as const, id: c.id })));
  }
  const caixa = (c: ContaView) => <CheckboxSelecao id={c.id} rotulo={c.numero} data-escolher-conta={c.id} />;
  // Painel do rodapé: totais do período (a faixa) ou só das marcadas (lib/listagem/totais-selecao)
  const totaisSelecao = useMemo(() => totaisReceber(selecionadas.map(naLista)), [selecionadas]);
  const { marcados: statusMarcados, alternar: toggleStatus } = useEscolhasNaHora(filtros.status, (status) => navegar({ status }));
  const statusChips = new Set(statusMarcados);
  const card = filtros.card as CardKey | "";
  const centroPorId = useMemo(() => new Map(centros.map((c) => [c.id, c.nome])), [centros]);

  const comStatus = useMemo(() => contas.map((c) => ({ c, sv: situacaoNaTela(statusVisualReceber(c.status, c.dataVencimento)) })), [contas]);
  /** Exporta o FILTRO inteiro (o servidor monta o CSV com o mesmo where da tela). */
  function exportar() {
    baixarPeloLink(`/api/contas-receber/exportar${window.location.search}`);
  }
  // Relatórios ▾ › Relação de contas a receber/pagar: a tela da relação (a do CA), só do receber, no mês da lista
  const hrefRelacao = hrefRelacaoDaTela({ lado: "receber", periodo });
  // Imprimir: a lista como está na tela (o CSS de impressão esconde o resto: menu, barra de filtros, seleção, ações)
  const imprimir = () => window.print();
  // O filtro em texto, para o papel (os nomes do cadastro, não os ids): o mesmo texto do cabeçalho do PDF
  const filtroEmTexto = useMemo(() => textoDoFiltroReceber(filtros as unknown as Record<string, string>, periodo.rotulo, {
    clientes, categorias, centros, contas: contasBancarias,
  }), [filtros, periodo.rotulo, clientes, categorias, centros, contasBancarias]);

  // Ordem das colunas (servidor): clicar de novo inverte; o padrão (vencimento, do mais antigo) não vai na URL
  const ordemAtiva = filtros.ordem || "vencimento";
  const dirAtiva: "asc" | "desc" = filtros.dir === "desc" ? "desc" : "asc";
  function ordenar(k: string) {
    const dir = ordemAtiva === k && dirAtiva === "asc" ? "desc" : "asc";
    navegar({ ordem: k === "vencimento" && dir === "asc" ? null : k, dir: dir === "desc" ? "desc" : null });
  }

  // A Conta da barra: sem o parâmetro, todas (as do cadastro e "(Em branco)")
  const opcoesConta = useMemo(() => contasBancarias.map((c) => ({ id: c.id, nome: c.ativo ? c.nome : `${c.nome} (inativa)` })), [contasBancarias]);
  const escolhidasConta = contasEscolhidas ?? [CONTA_EM_BRANCO, ...opcoesConta.map((c) => c.id)];

  // FIN-21: o "Total do filtro" do rodapé só quando há filtro além do período (senão repete o card "Total")
  const comFiltro = temFiltroAlemDoPeriodo(filtros);
  // Nada no período: com um card ligado, diz qual e oferece tirá-lo (FIN-22); sem card, oferece todo o período
  const noPeriodo = periodo.tipo === "todos" ? "" : ` em ${periodo.tipo === "mes" ? periodo.rotulo.toLowerCase() : "o período"}`;
  const verTodoPeriodo = <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="btn-secondary" data-ver-todo-periodo>Ver todo o período</button>;
  const Vazio = () => (
    card
    ? <SemResultado frase={VAZIO_CARD[card] ? `${VAZIO_CARD[card]}${noPeriodo}.` : undefined} />
    : comFiltro
      ? <SemResultado busca={filtros.q} acao={periodo.tipo !== "todos" && verTodoPeriodo} />
      : periodo.tipo !== "todos"
        ? <SemResultado frase={`Nenhuma conta${noPeriodo}.`} texto={noutroPeriodo ? <span data-noutro-periodo={noutroPeriodo}>{noutroPeriodo === 1 ? "Há 1 conta" : `Há ${noutroPeriodo} contas`} fora do período.</span> : undefined} acao={<>{verTodoPeriodo}{podeCobrar && <AcaoVazio rotulo="Nova receita" href="/financeiro/contas-receber/nova" />}</>} />
        : <PrimeiraVez frase="Nenhuma conta a receber lançada." acao={podeCobrar && <AcaoVazio rotulo="Nova receita" href="/financeiro/contas-receber/nova" />} />
  );

  // Data de / até (data do lançamento, previsão): dois campos de data, na URL
  const deAte = (de: "lancDe" | "prevDe" | "recDe" | "cadDe", ate: "lancAte" | "prevAte" | "recAte" | "cadAte", rotulo: string) => (
    <div className="flex gap-2" data-filtro-datas={de}>
      <InputData value={filtros[de] ?? ""} onChange={(v) => navegar({ [de]: v || null })} aria-label={`${rotulo}: de`} className="min-w-0 flex-1" />
      <InputData value={filtros[ate] ?? ""} onChange={(v) => navegar({ [ate]: v || null })} aria-label={`${rotulo}: até`} className="min-w-0 flex-1" />
    </div>
  );
  // Os textos das etiquetas ("Mais filtros selecionados")
  const diaBR = (chave: string) => chave.slice(0, 10).split("-").reverse().join("/");
  const reais = (v: string) => formatarMoeda(Number(v));
  // Mais filtros: os 12 do Conta Azul, com os nomes e na ordem dele (prints de 11/12); depois os que só o Frivo tem
  // (Aviso ao cliente e as canceladas)
  const maisFiltros: FiltroDef[] = [
    { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => textoEtiqueta("Cliente", clientes.find((x) => x.id === filtros.clienteId)?.nome), render: () => (
      <FiltroBusca param="clienteId" rotulo="Cliente" valor={filtros.clienteId} onChange={(v) => navegar({ clienteId: v || null })}
        opcoes={clientes.map((c) => ({ value: c.id, label: c.nome }))} />
    ) },
    { id: "categoria", label: "Categoria", params: ["categoria"], etiqueta: () => textoEtiqueta("Categoria", nomesDeCategorias(filtros.categoria, categorias)), render: () => (
      /* Filtro: inclui as inativas (contas antigas continuam filtráveis) */
      <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
        opcoes={comOValorAtual(categorias.filter((c) => !c.grupo && (!c.tipo || c.tipo === "RECEITA" || c.id === filtros.categoria)).map((c) => ({ value: c.id, label: c.ativo ? c.nome : `${c.nome} (inativa)` })), filtros.categoria, nomesDeCategorias(filtros.categoria, categorias))} />
    ) },
    { id: "centro", label: "Centro de custo", params: ["centro"], etiqueta: () => textoEtiqueta("Centro de custo", nomesDeCentros(filtros.centro, centros)), render: () => (
      <FiltroBusca param="centro" rotulo="Centro de custo" vazio="Todos" valor={filtros.centro ?? ""} onChange={(v) => navegar({ centro: v || null })}
        opcoes={comOValorAtual(centros.map((c) => ({ value: c.id, label: c.ativo ? c.nome : `${c.nome} (inativo)` })), filtros.centro ?? "", nomesDeCentros(filtros.centro, centros))} />
    ) },
    { id: "lancamento", label: "Data do lançamento", params: ["lancDe", "lancAte"], etiqueta: () => textoIntervalo("Data do lançamento", filtros.lancDe, filtros.lancAte, diaBR), render: () => deAte("lancDe", "lancAte", "Data do lançamento") },
    { id: "forma", label: "Forma de recebimento", params: ["forma"], etiqueta: () => textoEtiqueta("Forma de recebimento", LABELS_FORMA_PAGAMENTO[filtros.forma as keyof typeof LABELS_FORMA_PAGAMENTO]), render: () => (
      <select value={filtros.forma} onChange={(e) => navegar({ forma: e.target.value || null })} className={inputFiltro(filtros.forma)} aria-label="Forma de recebimento" data-filtro="forma">
        <option value="">Todas</option>
        {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "origem", label: "Origem do lançamento", params: ["origem"], etiqueta: () => textoEtiqueta("Origem do lançamento", ROTULO_ORIGEM_FILTRO[filtros.origem as keyof typeof ROTULO_ORIGEM_FILTRO]), render: () => (
      <select value={filtros.origem ?? ""} onChange={(e) => navegar({ origem: e.target.value || null })} className={inputFiltro(filtros.origem)} aria-label="Origem do lançamento" data-filtro="origem">
        <option value="">Todas</option>
        {ORIGENS_RECEBER.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_FILTRO[o]}</option>)}
      </select>
    ) },
    { id: "previsao", label: "Previsão de recebimento", params: ["prevDe", "prevAte"], etiqueta: () => textoIntervalo("Previsão de recebimento", filtros.prevDe, filtros.prevAte, diaBR), render: () => deAte("prevDe", "prevAte", "Previsão de recebimento") },
    { id: "recebimento", label: "Recebimento", params: ["recDe", "recAte"], etiqueta: () => textoIntervalo("Recebimento", filtros.recDe, filtros.recAte, diaBR), render: () => deAte("recDe", "recAte", "Recebimento") },
    { id: "recorrencia", label: "Recorrência", params: ["recorrencia"], etiqueta: () => textoEtiqueta("Recorrência", filtros.recorrencia === "SIM" ? "Sim" : "Não"), render: () => (
      <select value={filtros.recorrencia ?? ""} onChange={(e) => navegar({ recorrencia: e.target.value || null })} className={inputFiltro(filtros.recorrencia ?? "")} aria-label="Recorrência" data-filtro="recorrencia">
        <option value="">Todas</option>
        <option value="SIM">Sim</option>
        <option value="NAO">Não</option>
      </select>
    ) },
    { id: "status", label: "Situação", params: ["status"], etiqueta: () => textoEtiqueta("Situação", SITUACOES_FILTRO_RECEBER.filter((s) => statusChips.has(s)).map((s) => ROTULO_SITUACAO_FILTRO[s]).join(", ")), largo: true, render: () => (
      <div className="flex flex-wrap gap-1.5">
        {SITUACOES_FILTRO_RECEBER.map((s) => (
          <button key={s} type="button" data-chip-status={s} onClick={() => toggleStatus(s)} aria-pressed={statusChips.has(s)}
            className={cn("text-xs px-2.5 py-1 rounded-full border transition-colors", statusChips.has(s) ? "bg-primary-500 border-primary-500 text-white" : "bg-white border-surface-border text-ink-muted hover:border-primary-300")}>
            {ROTULO_SITUACAO_FILTRO[s]}
          </button>
        ))}
      </div>
    ) },
    { id: "valor", label: "Valor da parcela", params: ["valorMin", "valorMax"], etiqueta: () => textoIntervalo("Valor da parcela", filtros.valorMin, filtros.valorMax, reais), render: () => (
      <div className="flex gap-2">
        <FiltroTextoUrl param="valorMin" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor de" />
        <FiltroTextoUrl param="valorMax" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor até" />
      </div>
    ) },
    { id: "cadastro", label: "Data de cadastro", params: ["cadDe", "cadAte"], etiqueta: () => textoIntervalo("Data de cadastro", filtros.cadDe, filtros.cadAte, diaBR), render: () => deAte("cadDe", "cadAte", "Data de cadastro") },
    { id: "aviso", label: "Aviso ao cliente", params: ["aviso"], etiqueta: () => textoEtiqueta("Aviso ao cliente", `vencidas há mais de ${DIAS_SEM_AVISO} dias, sem aviso`), render: () => (
      <select value={filtros.aviso ?? ""} onChange={(e) => navegar({ aviso: e.target.value || null })} className={inputFiltro(filtros.aviso ?? "")} aria-label="Aviso ao cliente" data-filtro="aviso">
        <option value="">Todos</option>
        <option value={AVISO_PENDENTE}>Vencidas há mais de {DIAS_SEM_AVISO} dias, sem aviso</option>
      </select>
    ) },
    { id: "boleto", label: "Boleto", params: ["boleto"], etiqueta: () => textoEtiqueta("Boleto", filtros.boleto === BOLETO_PAGO ? "Pago no banco" : "Com problema"), render: () => (
      <select value={filtros.boleto ?? ""} onChange={(e) => navegar({ boleto: e.target.value || null })} className={inputFiltro(filtros.boleto ?? "")} aria-label="Boleto" data-filtro="boleto">
        <option value="">Todos</option>
        <option value={BOLETO_PROBLEMA}>Com problema</option>
        <option value={BOLETO_PAGO}>Pago no banco</option>
      </select>
    ) },
    filtroCancelados(navegar),
    // Só na lista aberta pelo Fluxo de caixa mensal: tirar a etiqueta volta às contas todas
    ...(filtros.previsto ? [filtroCancelados(navegar, ROTULO_PREVISTO_DO_FLUXO, "previsto")] : []),
  ];

  const faixa: ItemFaixa[] = CARDS.map((c) => ({ id: c.key, rotulo: c.rotulo, cor: c.cor, dica: c.dica, v: resumo[c.key].v, q: resumo[c.key].q }));

  // A faixa da seleção, em cima da tabela (como no Conta Azul): sem barra flutuante e sem aviso permanente
  const n = selecionados.size;
  const barraSelecao = (celular = false): ReactNode => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" {...(celular ? { "data-barra-selecao-celular": "" } : { "data-barra-selecao": "" })}>
      <span className="text-ink whitespace-nowrap" data-barra-contagem>{rotuloSelecao(n)}</span>
      {podeRenegociar && (
        <button type="button" onClick={renegociar} className="font-semibold text-acento hover:underline" data-abrir-renegociar>Renegociar</button>
      )}
      {/* Emitir NF-e fica no fim das Ações em lote; aqui, só para quem emite a nota e não tem o lote */}
      {podeNfeLote && !podeLote && n > 0 && (
        <button type="button" onClick={emitirNfeLote} className="font-semibold text-acento hover:underline" data-abrir-nfe-lote>Emitir NF-e</button>
      )}
      {podeLote && (selecionadas.length > 0
        ? <AcoesLote emCima lista={{ tipo: "receber", contas: selecionadas }} contaPadraoId={contaPadraoId} onConcluido={() => { limpar(); router.refresh(); }}
            onRenegociar={podeRenegociar ? renegociar : undefined} motivoRenegociar={motivoReneg} motivoNfe={motivoNfe} onEditar={(id) => abrirComPainel(id, "editar")} onEmitirNfe={podeNfeLote ? emitirNfeLote : undefined} />
        : (
          <button type="button" disabled title="Selecione as contas" data-acoes-lote=""
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink bg-white border border-surface-border px-3 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
            <Layers className="w-4 h-4" /> Ações em lote <ChevronDown className="w-3.5 h-3.5" />
          </button>
        ))}
      {/* Sem a tabela (celular) não há a caixa da página para desmarcar tudo */}
      {celular && n > 0 && <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>}
      {avisoReneg && <span role="alert" className="text-xs text-atencao-texto" data-motivo-escolha>{avisoReneg}</span>}
    </div>
  );

  // O período, a pesquisa e as páginas: na barra de filtros e, ao rolar, na barra presa no alto (como no Conta Azul)
  const barraPeriodo = (dica?: string) => <BarraPeriodo rotulo="Vencimento" periodo={periodo} navegar={navegar} permitirTodos dica={dica} />;
  const campoBusca = (atalho = true) => <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no período selecionado" carregando={pendente} atalho={atalho} aoConfirmar />;
  const paginas = (alta = false) => <PaginacaoTopo total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} alta={alta} />;

  // O detalhe aberto, quando a conta está nesta página: a gaveta ganha Editar e Informar recebimento (os da linha)
  const contaDetalhe = detalheId ? contas.find((c) => c.id === detalheId) : undefined;

  return (
    <div className="space-y-3" data-lista-receber>
      {/* Impressão (PR 8): folha deitada, as colunas da tela cabem; janela aberta (gaveta, modal) não vai ao papel */}
      <style>{"@media print { @page { size: A4 landscape; margin: 1.5cm; } [role=dialog] { display: none !important; } }"}</style>
      {empresaImpressao && <CabecalhoListaImpressa empresa={empresaImpressao} titulo="Contas a receber" />}
      {/* Sem espaço (zoom de 125% com o menu fixo), os botões descem para a linha de baixo em vez de empurrar a página para o lado */}
      <div className="flex flex-wrap max-md:flex-nowrap items-center justify-between gap-3" data-topo-lista>
        {/* No celular o título quebra em duas linhas em vez de cortar ("Contas a re…") ao lado do Nova receita */}
        <h1 className="page-title min-w-0 lg:truncate">Contas a receber</h1>
        <div className="flex flex-wrap max-md:flex-nowrap max-md:shrink-0 items-center justify-end gap-2 min-w-0 ml-auto print:hidden" data-topo-botoes>
          {/* UX-8 (G14): o botão segue a MESMA permissão do POST de criação — nunca leva a um 403 */}
          {/* Faturar o mês (docs/faturar-o-mes.md): a mesma permissão do "A faturar" (Financeiro › Medições) */}
          {podeFaturarMes && (
            <Link href="/financeiro/faturar" className={cn(BOTAO_TOPO, "hidden md:inline-flex text-ink")} data-faturar-mes>
              <Receipt className="w-4 h-4" /> Faturar o mês
            </Link>
          )}
          {podeCobrar && <BotaoNovaReceita />}
          {/* Os botões do topo na ordem do Conta Azul: Relatórios ▾, Importar ▾, Exportar, Imprimir. O Importar segue a
              permissão do Nova receita (lançar conta a receber): "Com ajuda da IA" (a fila de documentos lidos, com o módulo
              Frivo IA; prova de 22/12) e "Por planilha manualmente" */}
          <div className="hidden md:flex flex-wrap items-center justify-end gap-2" data-botoes-topo>
            <MenuAcoes rotulo="Relatórios" largura="min-w-64" dadosGatilho={{ "data-relatorios": "" }} classeGatilho={BOTAO_TOPO}
              gatilho={<><FileText className="w-4 h-4" /> Relatórios <ChevronDown className="w-3.5 h-3.5" /></>}>
              {(f) => (
                // Na ordem do Conta Azul: os Inadimplentes, a Relação (a tela dela, só do receber, no mês da
                // lista) e a página dos relatórios
                <>
                  <ItemMenu id="inadimplentes" icone={AlertTriangle} href={URL_INADIMPLENTES}>Inadimplentes</ItemMenu>
                  <ItemMenu id="relacao" icone={FileText} href={hrefRelacao} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                  <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                </>
              )}
            </MenuAcoes>
            {podeCobrar && (
              <MenuAcoes rotulo="Importar" largura="min-w-64" dadosGatilho={{ "data-importar": "" }} classeGatilho={BOTAO_TOPO}
                gatilho={<><FileUp className="w-4 h-4" /> Importar <ChevronDown className="w-3.5 h-3.5" /></>}>
                {() => (
                  <>
                    {comIa && <ItemMenu id="importar-ia" icone={ScanLine} href={URL_IMPORTAR_IA.receita}>{ROTULO_IMPORTAR_IA}</ItemMenu>}
                    <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={URL_IMPORTAR_RECEITAS}>Por planilha manualmente</ItemMenu>
                  </>
                )}
              </MenuAcoes>
            )}
            <button type="button" onClick={exportar} className={BOTAO_TOPO} data-exportar><Download className="w-4 h-4" /> Exportar</button>
            <button type="button" onClick={imprimir} className={BOTAO_TOPO} data-imprimir><Printer className="w-4 h-4" /> Imprimir</button>
            {sincroniza && <SincronizarBoletos />}
          </div>
          {/* Celular: os outros botões do topo num menu (a primeira conta cabe na primeira tela) */}
          <div className="md:hidden order-last" data-menu-topo-celular>
            <MenuAcoes rotulo="Mais opções" largura="min-w-64">
              {(f) => (
                <>
                  {podeFaturarMes && <ItemMenu id="faturar-mes" icone={Receipt} href="/financeiro/faturar">Faturar o mês</ItemMenu>}
                  <ItemMenu id="inadimplentes" icone={AlertTriangle} href={URL_INADIMPLENTES}>Inadimplentes</ItemMenu>
                  <ItemMenu id="relacao" icone={FileText} href={hrefRelacao} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                  <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                  {podeCobrar && comIa && <ItemMenu id="importar-ia" icone={ScanLine} href={URL_IMPORTAR_IA.receita}>Importar com ajuda da IA</ItemMenu>}
                  {podeCobrar && <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={URL_IMPORTAR_RECEITAS}>Importar por planilha</ItemMenu>}
                  <ItemMenu id="exportar" icone={Download} onClick={() => { f(); exportar(); }}>Exportar</ItemMenu>
                  <ItemMenu id="imprimir" icone={Printer} onClick={() => { f(); imprimir(); }}>Imprimir</ItemMenu>
                  {sincroniza && (
                    <ItemMenu id="sincronizar-boletos" icone={RefreshCw}
                      onClick={async () => { f(); const r = await sincronizarBoletos(); toast(r.msg, r.ok ? "sucesso" : "erro"); if (r.ok) router.refresh(); }}>
                      Sincronizar boletos
                    </ItemMenu>
                  )}
                </>
              )}
            </MenuAcoes>
          </div>
        </div>
      </div>

      {/* Faturar o mês (PR2): as faturas ficam aqui, na aba Faturas (as contas que vêm de uma fatura) */}
      <div className="print:hidden" data-abas-receber>
        <Tabs tabs={[{ id: "todas", label: "Todas as contas" }, { id: "faturas", label: "Faturas" }]}
          active={filtros.fatura === "1" ? "faturas" : "todas"} onChange={(id) => navegar({ fatura: id === "faturas" ? "1" : null })}>
          {() => null}
        </Tabs>
      </div>

      {/* No papel: o filtro em texto no lugar da barra (que é de mexer, não de ler) */}
      <div className="hidden print:block text-xs text-ink-muted space-y-0.5" data-filtro-impressao>
        <p>{filtroEmTexto.join(" · ")}</p>
        {total > contas.length && <p>Contas {(pagina - 1) * porPagina + 1} a {(pagina - 1) * porPagina + contas.length} de {total} (a página da tela).</p>}
      </div>
      {/* Barra enxuta: período (pelo vencimento) + busca + Conta + "Mais filtros" */}
      <PainelDaLista>
      <div className="p-3 print:hidden" data-barra-filtros-receber>
      <BarraFiltros
        compacto
        periodo={barraPeriodo("Pela data de vencimento.")}
        busca={campoBusca()}
        campos={<SeletorContas contas={opcoesConta} escolhidas={escolhidasConta} navegar={navegar} />}
        paramBusca="q" navegar={navegar}
        filtros={maisFiltros}
      />
      </div>
      <BarraPresa filtros="[data-barra-filtros-receber]" busca={campoBusca(false)} periodo={barraPeriodo()} paginas={paginas(true)} />
      {/* "Em aberto" (o link do Painel financeiro): a soma de Vencidos, Vencem hoje e A vencer, os três marcados */}
      <FaixaResumo itens={faixa} ativo={filtros.card === "EM_ABERTO" ? CARDS_EM_ABERTO : card || "TOTAL"} unidade={["conta", "contas"]} onEscolher={(k) => navegar({ card: k === "TOTAL" || card === k ? null : k })} />

      {/* Sem overflow-hidden: o menu "Ações em lote" abre para baixo, por cima das linhas */}
      <div className="card print:border-0 print:shadow-none print:rounded-none">
        {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas",
            preferência por usuário), com a seleção na faixa de cima */}
        <div data-tabela-receber>
          {comStatus.length === 0 ? <div className="hidden md:block print:block"><Vazio /></div> : (
            <TabelaPro
              tela={TELA_TABELA_RECEBER}
              preferenciaAntiga={{ tela: TELA_TABELA_RECEBER_ANTIGA, migrar: migrarPreferenciaReceber }}
              barra={comSelecao ? barraSelecao() : null}
              barraDireita={paginas()}
              cabecalhoPreso colunasNoCabecalho
              ordenacao={{ ativa: ordemAtiva, dir: dirAtiva, onOrdenar: ordenar }}
              fechoImpresso={(
                <div className="ml-auto w-96 py-2" data-total-impresso>
                  {abertoFiltrado != null && <LinhaDoTotal rotulo="Em aberto" valor={formatarMoeda(abertoFiltrado)} />}
                  <ValorTotal rotulo={comFiltro ? "Total do filtro" : "Total do período"} valor={formatarMoeda(totalFiltrado)} />
                </div>
              )}
              colunas={[
                // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
                ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" } satisfies ColunaPro] : []),
                { id: "vencimento", titulo: "Vencimento", largura: 132, ordenar: "vencimento" },
                { id: "recebimento", titulo: "Recebimento", largura: 140, ordenar: "recebimento", dica: "A data em que o valor entrou. Na conta em aberto, um traço.", dicaVisivel: true, saiSemEspaco: 2 },
                // Número da parcela: "3/12" (parcelado, repetição, contrato); contrato sem fim, só "7". Ordena pelo número; sem espaço, é a primeira a sair (o resumo já traz o número)
                { id: "parcela", titulo: "Parcela", largura: 84, ordenar: "parcela", saiSemEspaco: 0, dica: "A posição da conta na série: parcela da venda, repetição ou cobrança do contrato. Contrato sem fim mostra só o número." },
                { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true, ordenar: "resumo", minimo: 160, dica: DICA_COLUNA_RESUMO, dicaVisivel: true },
                { id: "total", titulo: "Total (R$)", alinhar: "direita", largura: 112, obrigatoria: true, ordenar: "total" },
                { id: "aReceber", titulo: "A receber (R$)", alinhar: "direita", largura: 124, ordenar: "aReceber" },
                { id: "situacao", titulo: "Situação", largura: 136, ordenar: "situacao" },
                { id: "forma", titulo: "Forma de recebimento", largura: 184, ordenar: "forma", saiSemEspaco: 1 },
                // Do Frivo, no "Colunas", desligadas
                { id: "numero", titulo: "Nº", largura: 112, classe: "truncate", oculta: true, ordenar: "numero" },
                { id: "categoria", titulo: "Categoria", largura: 160, oculta: true },
                { id: "centro", titulo: "Centro de custo", largura: 160, oculta: true, classe: "truncate" },
                { id: "competencia", titulo: "Competência", largura: 108, oculta: true, ordenar: "competencia" },
                { id: "previsao", titulo: "Previsão", largura: 104, oculta: true, ordenar: "previsao", dica: "Previsão de recebimento: a data em que o cliente disse que paga." },
                { id: "nota", titulo: "Nota fiscal", largura: 120, oculta: true, nova: true, classe: "truncate" },
                { id: "cliente", titulo: "Cliente", largura: 200, oculta: true, nova: true, classe: "truncate" },
                { id: "descricao", titulo: "Descrição", largura: 220, oculta: true, nova: true, classe: "truncate" },
                { id: "origem", titulo: "Origem do lançamento", largura: 170, oculta: true, nova: true, classe: "truncate" },
                { id: "recorrencia", titulo: "Recorrência", largura: 104, oculta: true, nova: true },
                { id: "codigo", titulo: "Código de referência", largura: 160, oculta: true, nova: true, classe: "truncate" },
                { id: "acoes", titulo: "Ações", fixa: true, largura: contas.some((c) => !!c.anexos?.length && !!c.notificacaoEnviadaEm && temMarcaBoleto(c)) ? 188 : 160, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={comStatus.map(({ c, sv }) => {
                const origem = origemComLink(c);
                const v = naLista(c);
                const aReceber = valorAReceber(v);
                return {
                  id: c.id,
                  atributos: { "data-linha-conta": c.id },
                  // Clicar na conta abre os detalhes (Ctrl/⌘ + clique: a conta numa aba nova, pelo ?conta=)
                  href: hrefContaReceber(c.id), aoAbrir: () => abrirDetalhe(c.id),
                  classe: sv.linhaVermelha ? LINHA_VENCIDA : undefined,
                  titulos: { numero: c.numero },
                  celulas: {
                    sel: caixa(c),
                    vencimento: <span className={cn(PLANILHA.data, PLANILHA.apagado, "block")}><Vencimento data={c.dataVencimento} sv={sv} semJuros={c.semJuros} /></span>,
                    recebimento: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-recebimento>{c.dataRecebimento ? formatarData(c.dataRecebimento) : "—"}</span>,
                    parcela: <span className={cn(PLANILHA.data, "text-ink")} data-parcela-coluna>{numeroNoConjunto(c) ?? "—"}</span>,
                    resumo: <ResumoLancamento c={c} categorias={categorias} origem={origem} onAbrir={() => abrirDetalhe(c.id)} />,
                    total: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor title={dicaDaParte(c.parte, c.valor)}>{valorSemMoeda(v.valor)}</span>,
                    // O que falta: igual ao valor sem baixa; menor na baixa parcial; 0 na recebida; "—" na cancelada,
                    // na perda e na renegociada. Dinheiro na cor do texto: a cor fica no chip da situação
                    aReceber: (
                      <span className={cn(PLANILHA.numero, "text-ink")} data-em-aberto>
                        {aReceber !== null ? valorSemMoeda(aReceber)
                          : c.status === "PERDA" ? <span title={`Perdido: ${formatarMoeda(v.valorPerda ?? 0)}`} data-perdido>—</span>
                          : c.status === "RENEGOCIADO" ? <span title={c.renegociadaEmNumero ? `Renegociada em ${c.renegociadaEmNumero}` : "Renegociada"} data-renegociada>—</span>
                          : "—"}
                      </span>
                    ),
                    situacao: (
                      // O selo "Parcial" desce de linha quando não cabe (não invade a coluna ao lado)
                      <span className="inline-flex max-w-full flex-wrap items-center gap-1">
                        <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)} data-situacao>
                          {sv.label}{sv.chave === "PAGO" && <Check className="w-3 h-3" aria-hidden data-quitada />}
                        </span>
                        {c.status === "PERDA" && <MarcaPerda valor={v.valorPerda ?? 0} />}
                        {recebidaEmParte(c) && <SeloParcial />}
                        <SeloPedido pedido={c.pedidoBoleto} />
                      </span>
                    ),
                    forma: <span className="text-ink" data-forma>{c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : "—"}</span>,
                    numero: <span className={cn(PLANILHA.codigo, "font-normal text-ink-subtle")} data-numero-conta>{c.numero}</span>,
                    categoria: <CategoriaBadge conta={c} categorias={categorias} linhaUnica />,
                    centro: <span className="text-ink" data-centro>{centroDaConta(c, centroPorId)}</span>,
                    competencia: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-competencia>{c.dataCompetencia ? formatarData(c.dataCompetencia) : "—"}</span>,
                    previsao: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-previsao>{c.previsaoRecebimento ? formatarData(c.previsaoRecebimento) : "—"}</span>,
                    nota: <TextoOuLink texto={numerosDasNotas(c.notas)} />,
                    cliente: <TextoOuLink texto={c.clienteNome} />,
                    descricao: <TextoOuLink texto={c.descricao} />,
                    origem: <TextoOuLink texto={c.origemFiltro ? ROTULO_ORIGEM_FILTRO[c.origemFiltro] : null} />,
                    recorrencia: <span className="text-ink">{c.recorrenciaId ? "Sim" : "Não"}</span>,
                    codigo: <TextoOuLink texto={c.codigoReferencia ?? null} />,
                    // Ao lado de Ações, como no Conta Azul: o anexo, a cobrança enviada e o boleto
                    acoes: (
                      <div className="flex items-center justify-end gap-0.5" data-icones-linha>
                        <ClipeDoAnexo anexos={c.anexos ?? []} onDetalhes={() => abrirDetalhe(c.id)} />
                        {!!aReceber && c.notificacaoEnviadaEm && <CobrancaEnviada em={c.notificacaoEnviadaEm} />}
                        {temMarcaBoleto(c) && <span className="inline-flex items-center justify-center w-7 h-7"><MarcaBoleto conta={c} /></span>}
                        <AcoesComBotao>{acoes(c)}</AcoesComBotao>
                      </div>
                    ),
                  },
                };
              })}
            />
          )}
        </div>

        {/* Celular: a seleção em cima (só com alguma marcada) e um cartão por conta (toque abre os detalhes; ações no ⋮) */}
        {n > 0 && <div className="md:hidden print:hidden px-4 py-2 border-b border-surface-border">{barraSelecao(true)}</div>}
        {comStatus.length > 0 && <LugarBarraCartoes tela={TELA_TABELA_RECEBER} className="md:hidden print:hidden" />}
        <ul className="md:hidden print:hidden divide-y divide-surface-border" data-cartoes-receber>
          {comStatus.length === 0 ? (
            <li><Vazio /></li>
          ) : comStatus.map(({ c, sv }) => {
            const origem = origemComLink(c);
            const v = naLista(c);
            return (
              <li key={c.id} className={cn("flex flex-wrap items-start gap-3 px-4 py-3", sv.linhaVermelha && CARTAO_VENCIDO, selecionados.has(c.id) && "bg-primary-50")} data-cartao-conta={c.id} data-selecionada={selecionados.has(c.id) ? "" : undefined}>
                {comSelecao && <div className="pt-1 w-4 shrink-0">{caixa(c)}</div>}
                <button type="button" onClick={() => abrirDetalhe(c.id)} className="flex-1 min-w-0 text-left" aria-label={`Ver detalhes de ${c.numero}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-ink truncate">{c.clienteNome}</p>
                    {/* Dinheiro na cor do texto (Parte 5): a cor fica no chip da situação */}
                    <p className="font-bold text-ink tabular-nums shrink-0" data-valor-cartao title={dicaDaParte(c.parte, c.valor)}>{formatarMoeda(v.valor)}</p>
                  </div>
                  <p className="text-xs text-ink-muted truncate">{c.recorrenciaId && <span className="inline-flex mr-1 align-[-2px]" data-selo-recorrente={c.recorrenciaId}><Repeat className="w-3 h-3" aria-label="Lançamento que se repete" /></span>}{resumoDoLancamento(c)}</p>
                  {c.status === "RENEGOCIADO" && (
                    <p className="text-xs text-ink-muted mt-0.5" data-renegociada-cartao>
                      Renegociada{c.renegociadaEmNumero ? ` em ${c.renegociadaEmNumero}` : ""}{(v.valorRecebido ?? 0) > 0 && ` · recebido ${formatarMoeda(v.valorRecebido ?? 0)}`}
                    </p>
                  )}
                  {c.status === "PERDA" && (
                    <p className="text-xs text-ink-muted mt-0.5" data-perda-cartao>
                      Perdido <strong className="text-ink">{formatarMoeda(v.valorPerda ?? 0)}</strong>{(v.valorRecebido ?? 0) > 0 && ` · recebido ${formatarMoeda(v.valorRecebido ?? 0)}`}
                    </p>
                  )}
                  {recebidaEmParte(c) && (
                    <p className="text-xs text-ink-muted mt-0.5" data-parcial-cartao>
                      Recebido {formatarMoeda(v.valorRecebido ?? 0)} · <strong className="text-ink">falta {formatarMoeda(saldoDaConta(v))}</strong>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
                    <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)}>{sv.label}{sv.chave === "PAGO" && <Check className="w-3 h-3" aria-hidden data-quitada />}</span>
                    {recebidaEmParte(c) && <SeloParcial />}
                    <SeloPedido pedido={c.pedidoBoleto} />
                    <span className="text-xs text-ink-muted">{c.dataVencimento ? `Vence ${formatarData(c.dataVencimento)}` : "Sem vencimento"}</span>
                    {textoVencida(sv) && <span className="text-xs text-atrasado-texto" data-venceu-ha={sv.diasAtraso}>{textoVencida(sv)}</span>}
                    {textoVencida(sv) && c.semJuros && <span className="text-xs text-ink-muted" data-sem-juros>{c.semJuros}</span>}
                    {origem && <span className="text-xs text-acento">{origem.rotulo}</span>}
                    {numeroNotaDaLista(c.notas) && <span className="text-xs text-ink-muted" data-nf-conta={numeroNotaDaLista(c.notas)}>NF {numeroNotaDaLista(c.notas)}</span>}
                    {c.aguardandoPedido && <span className="pill-atencao text-[11px] px-2" data-aguardando-pedido-conta>Aguardando pedido</span>}
                    <MarcaBoleto conta={c} />
                    {!!c.anexos?.length && <Paperclip className="w-3.5 h-3.5 text-ink-muted" aria-label="Com anexo" />}
                  </div>
                </button>
                {/* Vencida ou vencendo hoje: Receber e Cobrar num toque; o resto continua nos três pontos */}
                {venceuOuVenceHoje(c.dataVencimento) ? acoes(c, true) : <div className="shrink-0 -mr-1">{acoes(c)}</div>}
              </li>
            );
          })}
        </ul>

        {comStatus.length > 0 && <div className="print:hidden"><PainelTotais unidade={["conta", "contas"]} abertoInicial={false} lembrarComo="totais-receber"
          periodo={{
            rotulo: periodo.rotulo, subtitulo: periodo.tipo === "todos" ? "Todo o período" : periodo.rotulo,
            total: linhaTotal("TOTAL", resumo.TOTAL),
            linhas: CHAVES_RECEBER.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, resumo[k])),
          }}
          selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("TOTAL", totaisSelecao.TOTAL), linhas: CHAVES_RECEBER.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, totaisSelecao[k])) }}
        /></div>}
        {/* No papel, o total já saiu junto da última linha: esta faixa abria uma folha só para ela */}
        <div className="px-3 py-2 border-t border-surface-border bg-surface-alt/40 rounded-b-card space-y-1.5 print:hidden">
          <div className="print:hidden"><Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="contas" /></div>
          {comFiltro && comStatus.length > 0 && (
            <p className="text-[13px] text-ink-muted" data-total-filtrado>
              Total do filtro: <strong className="text-ink">{formatarMoeda(totalFiltrado)}</strong>
              {abertoFiltrado != null && <> · em aberto: <strong className="text-ink" data-aberto-filtrado>{formatarMoeda(abertoFiltrado)}</strong></>}
            </p>
          )}
        </div>
      </div>
      </PainelDaLista>
      <DetalheContaReceber id={detalheId} onFechar={fecharDetalhe} onAbrirConta={abrirDetalhe}
        painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} categorias={categorias} fundo="[data-lista-receber]"
        contaDaLista={contaDetalhe ? { ...contaDetalhe, interAtivo, remetente, contaPadraoId } : undefined} />

      {renegociando && listaEscolhidas.length > 0 && (
        <RenegociarCobrancas clienteId={listaEscolhidas[0].clienteId} clienteNome={listaEscolhidas[0].clienteNome} iniciais={listaEscolhidas.map((c) => c.id)}
          onPronto={() => { setRenegociando(false); limpar(); router.refresh(); }} onCancelar={() => setRenegociando(false)} />
      )}
      {podeNfeLote && (
        <EmitirNfeLote origens={nfeLote ?? []} aberto={!!nfeLote} onFechar={() => setNfeLote(null)} onConcluido={() => { limpar(); router.refresh(); }} />
      )}
    </div>
  );
}

/**
 * "Resumo do lançamento", como no Conta Azul: em cima "1/3 - descrição" (abre os detalhes); embaixo a etiqueta da
 * categoria (ou "2 categorias") e o cliente, e o link da origem do Frivo (contrato, medição, OS) no fim.
 */
function ResumoLancamento({ c, categorias, origem, onAbrir }: {
  c: ContaView; categorias: CategoriaFinanceiraOpcao[]; origem: { rotulo: string; href: string } | null; onAbrir: () => void;
}) {
  const resumo = resumoDoLancamento(c);
  const nf = numeroNotaDaLista(c.notas);
  const comFiscal = useModulos().tem("fiscal");
  // Parar o mouse em cima mostra o documento, a categoria e o cliente (como o Conta Azul); pelo teclado, ao focar
  const dica = linhasDaDicaDoResumo({ numero: c.numero, origem: origem?.rotulo ?? null, categoria: nomeDaCategoria(c, categorias), pessoa: c.clienteNome }, "receita");
  return (
    <div className="min-w-0 py-0.5" data-resumo-lancamento>
      <Dica texto={<>{dica.map((l, i) => <span key={i} className={cn("block", i === 0 && "font-semibold")} data-linha-dica>{l}</span>)}</>}>
        <button type="button" onClick={onAbrir} className="flex items-center gap-1 max-w-full text-left text-ink hover:text-primary-600" data-abrir-detalhes={c.id}>
          {c.recorrenciaId && <span className="inline-flex shrink-0 text-ink-muted" title="Lançamento que se repete" data-selo-recorrente={c.recorrenciaId}><Repeat className="w-3 h-3" aria-label="Lançamento que se repete" /></span>}
          <span className="truncate">{resumo}</span>
        </button>
      </Dica>
      <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
        {/* Ajustes do Faturar o mês (ponto 6): sem categoria, nada antes do cliente (o "—" ficava solto) */}
        {contaTemCategoria(c, categorias) && <span className="shrink-0 max-w-[45%] min-w-0"><CategoriaBadge conta={c} categorias={categorias} linhaUnica /></span>}
        <span className="min-w-0 truncate text-[12px] text-ink-muted" title={c.clienteCnpj ? `${c.clienteNome} · ${formatarCpfCnpj(c.clienteCnpj)}` : c.clienteNome} data-cliente-conta>{c.clienteNome}</span>
        {origem && <LinkSePode prefetch={false} href={origem.href} title={origem.rotulo} className="ml-auto shrink-0 max-w-[40%] truncate text-[11px] text-acento hover:underline" data-origem-conta>{origem.rotulo}</LinkSePode>}
        {/* "NF N", como o "Venda N / NF" das parcelas do Conta Azul (prova 22/12): abre a nota na central (sem o módulo
            fiscal, só o número). A central abre em todos os períodos, como o link do detalhe */}
        {nf && (comFiscal
          ? <Link prefetch={false} href={`/financeiro/notas-fiscais?q=${encodeURIComponent(nf)}&periodo=todos`} title={`Nota fiscal ${nf}`} className={cn("shrink-0 text-[11px] text-acento hover:underline", !origem && "ml-auto")} data-nf-conta={nf}>NF {nf}</Link>
          : <span className={cn("shrink-0 text-[11px] text-ink-muted", !origem && "ml-auto")} data-nf-conta={nf}>NF {nf}</span>)}
        {c.aguardandoPedido && c.medicaoId && <EtiquetaPedido situacao={{ aguardando: true, pedido: null }} alvo={{ medicaoId: c.medicaoId }} />}
      </div>
    </div>
  );
}

/** O nome da categoria para a dica do resumo; com rateio, "N categorias" */
function nomeDaCategoria(c: ContaView, categorias: CategoriaFinanceiraOpcao[]): string | null {
  if (c.rateio && c.rateio.length > 1) return rotuloCategorias(c.rateio.length);
  if (c.categoriaId) return categorias.find((k) => k.id === c.categoriaId)?.nome ?? c.categoria ?? null;
  return c.categoria ?? null;
}

/** O centro de custo da conta; com rateio, o da linha ou "N centros" */
function centroDaConta(c: ContaView, porId: Map<string, string>): string {
  if (c.rateio && c.rateio.length > 1) {
    const nomes = [...new Set(c.rateio.flatMap((l) => l.centros.map((x) => x.nome ?? x.centroCustoId)))];
    return nomes.length === 0 ? "—" : nomes.length === 1 ? nomes[0] : `${nomes.length} centros`;
  }
  return c.centroCustoId ? porId.get(c.centroCustoId) ?? "—" : "—";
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
  RECEBIDO: "Nenhuma conta recebida", PERDA: "Nenhuma perda", TOTAL: "Nenhuma conta", EM_ABERTO: "Nenhuma conta em aberto",
};

/**
 * A conta em perda: o marcador ao lado da situação, com a explicação ao passar o mouse (como no Conta Azul). Só na
 * tabela: o cartão do celular é um botão inteiro (não cabe outro dentro) e já escreve "Perdido R$ …".
 */
function MarcaPerda({ valor }: { valor: number }) {
  return (
    <span data-marca-perda>
      <Dica rotulo="Perda" texto={`${formatarMoeda(valor)} registrados como perda: fora do a receber e dos totais em aberto. Se o cliente pagar, a ação é Reverter perda.`} />
    </span>
  );
}

/** FIN-21: algum filtro além do período (busca, card, Conta, painel "Mais filtros") */
export function temFiltroAlemDoPeriodo(f: object, chaves: string[] = ["q", "card", "clienteId", "categoria", "centro", "forma", "contas", "origem", "fatura", "lancDe", "lancAte", "prevDe", "prevAte", "previsto", "recDe", "recAte", "recorrencia", "cadDe", "cadAte", "valorMin", "valorMax", "status", "cancelados", "aviso", "boleto"]): boolean {
  return chaves.some((k) => !!(f as Record<string, unknown>)[k]);
}

/** Baixa parcial: entrou uma parte e ainda falta (a situação continua a do vencimento) */
function SeloParcial() {
  return <span className="whitespace-nowrap text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-atencao-claro text-atencao-texto" data-selo-parcial>Parcial</span>;
}

/**
 * O código de barras da linha: verde = boleto emitido; vermelho = boleto com problema (lib/financeiro/boleto-problema),
 * com a causa no texto da marca (o filtro "Boleto › Com problema" mostra todas)
 */
const temMarcaBoleto = (c: ContaView) => !!problemaDoBoleto(c) || c.boletoStatus === "EMITIDO";
function MarcaBoleto({ conta }: { conta: ContaView }) {
  const problema = problemaDoBoleto(conta);
  if (problema) {
    const texto = TEXTO_PROBLEMA[problema];
    return <span title={texto} aria-label={`Boleto com problema: ${texto}`} data-boleto-problema={problema}><Barcode className="w-3.5 h-3.5 text-atrasado" /></span>;
  }
  return conta.boletoStatus === "EMITIDO" ? <Barcode className="w-3.5 h-3.5 text-ok-texto" aria-label="Boleto emitido" /> : null;
}
