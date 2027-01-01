"use client";

import { CabecalhoListaImpressa } from "@/components/financeiro/cabecalho-lista-impressa";
import { LinhaTotal as LinhaDoTotal, ValorTotal } from "@/components/documento/estilo-documento";
import type { EmpresaDocumento } from "@/components/documento/timbre-empresa";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { baixarPeloLink } from "@/lib/baixar-cliente";
import Link from "next/link";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { useRouter, useSearchParams } from "next/navigation";
import { ROTULO_APROVACAO, SITUACOES_APROVACAO, seloComAprovacao, type SituacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento";
import { AcoesLote } from "@/components/financeiro/acoes-lote";
import { CARTAO_VENCIDO, ClipeDoAnexo, LINHA_VENCIDA, TextoOuLink, Vencimento, type AnexoDaLinha } from "@/components/financeiro/linha-conta";
import { BarraPresa, PaginacaoTopo } from "@/components/listagem/barra-presa";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarMoeda, formatarData, formatarCpfCnpj, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { textoSemJuros } from "@/lib/financeiro/vencimento-banco";
import { CARDS_EM_ABERTO, situacaoNaTela, situacaoPagar, textoVencida, LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { ContaPagarAcoes } from "@/components/financeiro/conta-pagar-acoes";
import { DetalheContaPagar } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";
import { PARAM_DETALHE, PARAM_PAINEL } from "@/lib/financeiro/detalhe-lancamento";
import { hrefDetalhePagar } from "@/lib/financeiro/movimentos";
import { CategoriaBadge, contaTemCategoria } from "@/components/financeiro/categoria-badge";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { CONTA_EM_BRANCO } from "@/lib/financeiro/extrato";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { ImportarComprovantes } from "@/components/financeiro/importar-comprovantes";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { AbasDaTela, type AbaDaTela } from "@/components/layout/abas-da-tela";
import { InputData } from "@/components/ui/input-data";
import { Barcode, BarChart3, Check, ChevronDown, Download, FileSpreadsheet, FileText, Paperclip, PieChart, Plus, Printer, Repeat, ScanLine, ShoppingCart, Upload, X } from "lucide-react";
import { useModulos } from "@/components/providers/modulos-provider";
import { ROTULO_IMPORTAR_IA, URL_IMPORTAR_IA } from "@/lib/financeiro/importacao-ia";
import { URL_IMPORTAR_DESPESAS } from "@/lib/importacao/despesas";
import { ROTULO_PREVISTO_DO_FLUXO } from "@/lib/financeiro/fluxo-mensal";
import { textoDoFiltroPagar } from "@/lib/financeiro/relacao-pagar";
import { hrefGraficoDespesas, ROTULO_RELACAO_MENU, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { hrefRelacaoDaTela } from "@/lib/financeiro/relacao-contas";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { textoEtiqueta, textoIntervalo, BarraFiltros, comOValorAtual, FiltroBusca, filtroCancelados, FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { dicaDaParte, type PartePagar } from "@/lib/financeiro/rateio-parte";
import { CHAVES_PAGAR, totaisPagar } from "@/lib/listagem/totais-selecao";
import { rotuloSelecao, temFiltroAlemDoPeriodo } from "@/components/financeiro/contas-receber-view";
import { rotuloCompetencia } from "@/lib/financeiro/conta-pagar-recorrencia";
import { numeroNoConjunto, resumoDoLancamento } from "@/lib/financeiro/parcelas";
import { nomesDeCategorias, nomesDeCentros, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCentros, type LinhaRateioView } from "@/lib/financeiro/rateio";
import {
  DICA_COLUNA_ORIGEM, DICA_COLUNA_PAGAMENTO, DICA_COLUNA_RESUMO, ORIGENS_PAGAR, ROTULO_ORIGEM_PAGAR, TELA_TABELA_PAGAR, TELA_TABELA_PAGAR_ANTIGA, dataDaColunaPagamento,
  migrarPreferenciaPagar, valorAPagar, type OrigemPagar,
} from "@/lib/financeiro/lista-pagar";
import { APagarPorConta, type APagarNaConta } from "@/components/financeiro/a-pagar-por-conta";
import { CopiarPagamento } from "@/components/financeiro/copiar-pagamento";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { opcoesDeCentros } from "@/lib/financeiro/centros-custo";

/** Rateio (P3): os nomes dos centros de custo das linhas, sem repetir (dois ou mais: a coluna mostra "2 centros") */
const centrosDoRateio = (c: { rateio?: LinhaRateioView[] | null }) =>
  [...new Set((c.rateio ?? []).flatMap((l) => l.centros.map((x) => x.nome ?? "—")))];

/** Uma conta a pagar já pronta para a tela (números em vez de Decimal, datas em texto) */
export interface ContaPagarView {
  id: string; numero: string; descricao: string;
  valorTotal: number; valorPago: number; saldoRestante: number;
  /** O valor antes dos juros e do desconto do pagamento (o Tornar recorrente repete este) */
  valorLancado?: number;
  /** Com filtro de categoria ou centro: a parte da conta com rateio que é do filtro (a lista mostra e soma só ela) */
  parte?: PartePagar | null;
  dataVencimento: string | null; status: string;
  /** Categoria ligada (por id) e o texto antigo (só exibido quando não há vínculo) */
  categoriaId: string | null; categoria: string | null;
  centroCusto: { id: string; nome: string; ativo: boolean } | null;
  /** fornecedorDaConta (o cadastro ligado; sem vínculo, o texto antigo) */
  fornecedor: { id: string | null; nome: string; documento: string | null; ativo: boolean; semCadastro: boolean };
  temBoleto: boolean;
  /** Para copiar na própria lista: a linha digitável e a chave Pix de quem recebe (só para quem vê os dados de pagamento) */
  linhaDigitavel?: string | null; pix?: string | null;
  notaCompra: { id: string; numero: string } | null;
  pedidoCompra: { numero: string } | null;
  /** Veio de uma despesa que se repete (a regra) e a competência dela */
  recorrenciaId: string | null;
  refAno: number | null; refMes: number | null;
  /** Valor "a confirmar": a regra marcou como estimado (energia, água, cartão) */
  valorEstimado: boolean;
  /** Parcela do parcelado, duplicata da nota ou ocorrência da repetição: o "2/3" na frente da descrição */
  parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Só a parcela do parcelado (a ocorrência da repetição também tem N/M): "Editar parcela" no menu */
  ehParcela?: boolean;
  /** Rateio (P3): as categorias da conta (duas ou mais); a etiqueta mostra "2 categorias" */
  rateio?: LinhaRateioView[] | null;
  /** Conta de pagamento (de onde a despesa sai); nula nas contas antigas */
  contaBancariaId?: string | null;
  /** P6: as colunas novas (Pagamento, Forma, Competência, Conta, Obra e Previsão) */
  dataPagamento?: string | null; previsaoPagamento?: string | null; formaPagamento?: string | null; dataCompetencia?: string | null;
  contaBancariaNome?: string | null; projetoId?: string | null; projetoNumero?: string | null;
  /** P7: marcada como agendada (quando); a situação mostra "Agendado" até ser paga */
  agendadoEm?: string | null;
  /** Aprovar pagamento: só com a exigência da empresa ligada */
  situacaoAprovacao?: SituacaoAprovacao | null; lancadaPorMim?: boolean;
  /** As colunas do Conta Azul e o clipe da linha */
  codigoReferencia?: string | null; origem?: OrigemPagar; anexos?: AnexoDaLinha[];
}
interface Opcao { id: string; nome: string; ativo: boolean; codigo?: string | null }

type CardKey = "VENCIDO" | "VENCE_HOJE" | "A_VENCER" | "PAGO" | "TOTAL";
const BOTAO_TOPO = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
/** Importar ▾ › Nota de compra (XML): a importação de notas do Estoque, voltando para Contas a pagar */
const URL_IMPORTAR_NF = "/estoque/notas?de=contas-pagar";

/** Cards do período (lib/listas/filtros: CARDS_PERIODO_PAGAR): quantidade + R$ */
export type ResumoPagar = Record<CardKey, { v: number; q: number }>;

export interface FiltrosPagar {
  /** busca (fornecedor, descrição, número, código, banco) */
  fornecedor: string; card: string; status: string; fornecedorId: string; categoria: string; centro: string; origem: string;
  /** "Mostrar cancelados" ligado (conta como filtro além do período) */
  cancelados?: string;
  /** "1": só o que forma o Previsto do Fluxo de caixa mensal */
  previsto?: string;
  /** P6: a Conta da barra ("id1,id2,branco"; vazio = todas) e os Mais filtros do Conta Azul */
  contas?: string; forma?: string; lancDe?: string; lancAte?: string; prevDe?: string; prevAte?: string; pagDe?: string; pagAte?: string;
  recorrencia?: string; boleto?: string; agendado?: string; aprovacao?: string; valorMin?: string; valorMax?: string;
  /** Data de cadastro (de/até): quando a despesa foi criada no sistema ("Data do lançamento" é a competência) */
  cadDe?: string; cadAte?: string;
  /** PR C: a conta aberta no painel "Detalhes da despesa" (?conta=), lida pelo servidor (não é filtro) */
  conta?: string;
  /** P6: a coluna da ordem e o sentido (vazio = vencimento, do mais antigo) */
  ordem?: string; dir?: string;
}

interface PropsPagar {
  contas: ContaPagarView[]; resumo: ResumoPagar; periodo: PeriodoTela; filtros: FiltrosPagar;
  categorias: CategoriaFinanceiraOpcao[]; centros: Opcao[]; fornecedores: Opcao[];
  /** As contas bancárias da Conta da barra (ativas e inativas) e as escolhidas na URL (null = todas) */
  contasBancarias?: Opcao[]; contasEscolhidas?: string[] | null;
  /** Quem assina o cabeçalho da lista impressa */
  empresaImpressao?: EmpresaDocumento | null;
  total: number; pagina: number; porPagina: number; totalFiltrado: number; totalAberto: number; podeImportarNf: boolean;
  /** A folha do filtro, junta, para quem não tem a permissão Folha (já somada nos totais) */
  folha?: { quantidade: number; total: number; aberto: number } | null;
  /** Aberta pelo Previsto do Fluxo de caixa: os pedidos de compra que entram nele (já somados nos totais) */
  compras?: { quantidade: number; total: number } | null;
  /** Com Vencidos, Vencem hoje ou A vencer escolhido: quanto sai de cada conta bancária */
  porConta?: APagarNaConta[];
  /** A conta padrão da empresa: vem marcada no pagamento das contas sem conta de pagamento */
  contaPadraoId?: string | null;
  /** Junção de 16/12: as abas da tela (Contas a pagar e Despesas de campo) que a pessoa pode abrir */
  abas?: AbaDaTela[];
  /** A empresa exige aprovar o pagamento: o selo, o filtro e as ações aparecem */
  exigeAprovacao?: boolean;
}

/** O boleto que venceu no fim de semana ou feriado, no dia útil seguinte */
const semJuros = (c: ContaPagarView) => (c.temBoleto || c.formaPagamento === "BOLETO" ? textoSemJuros(c.dataVencimento?.slice(0, 10), chaveHojeBR()) : null);

/** Os valores que a lista mostra e soma: os da conta ou, no filtro, os da parte dela (as ações usam sempre os da conta) */
const naLista = (c: ContaPagarView): ContaPagarView => (c.parte ? { ...c, ...c.parte } : c);

/**
 * Contas a pagar no desenho do Conta Azul (docs/contas-pagar/proposta.md, Parte 2; P6), o mesmo do receber (PR 6):
 * período pelo VENCIMENTO, busca, Conta e "Mais filtros" na barra; a faixa do resumo do período (filtra a lista); a
 * seleção em cima da tabela; as colunas dele, ordenáveis, com o "Resumo do lançamento" e a coluna Pagamento. Cartões no
 * celular. Busca, filtros, ordem, período e paginação rodam no SERVIDOR (a URL é a fonte da verdade).
 */
export function ContasPagarView(props: PropsPagar) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados" + o lote)
  return <SelecaoLinhasProvider idsPagina={props.contas.map((c) => c.id)}><ContasPagarCorpo {...props} /></SelecaoLinhasProvider>;
}

/** A faixa do resumo (Parte 5): o valor na cor do significado; a quantidade de cada quadro fica no ⓘ */
const CARDS: { key: CardKey; rotulo: string; cor: string; dica?: string }[] = [
  { key: "VENCIDO", rotulo: "Vencidos (R$)", cor: "text-atrasado-texto" },
  { key: "VENCE_HOJE", rotulo: "Vencem hoje (R$)", cor: "text-atencao-texto" },
  { key: "A_VENCER", rotulo: "A vencer (R$)", cor: "text-acento" },
  { key: "PAGO", rotulo: "Pagos (R$)", cor: "text-ok-texto" },
  { key: "TOTAL", rotulo: "Total do período (R$)", cor: "text-acento", dica: "Todas as contas do período, menos as canceladas. Vencidos, vencem hoje e a vencer contam pelo que falta pagar; pagos, pelo que já foi pago, no todo ou em parte." },
];

/** Os parâmetros da tela que não são filtro: o painel aberto (PR C) */
const NAVEGACAO_PAGAR = [PARAM_DETALHE, PARAM_PAINEL] as const;

/** Os filtros que contam como "além do período" (o "Total do filtro" do rodapé) */
const CHAVES_FILTRO = ["fornecedor", "card", "status", "fornecedorId", "categoria", "centro", "origem", "cancelados", "contas", "forma", "lancDe", "lancAte", "prevDe", "prevAte", "previsto", "pagDe", "pagAte", "recorrencia", "boleto", "agendado", "aprovacao", "valorMin", "valorMax", "cadDe", "cadAte"];

function ContasPagarCorpo({
  contas, resumo, periodo, filtros, categorias, centros, fornecedores, contasBancarias = [], contasEscolhidas = null,
  total, pagina, porPagina, empresaImpressao, totalFiltrado, totalAberto, folha = null, compras = null, porConta = [], podeImportarNf, contaPadraoId, abas = [], exigeAprovacao = false,
}: PropsPagar) {
  const { selecionados, limpar , ativa: comSelecao } = useSelecaoLinhas();
  // ?conta= e &painel= são o painel aberto, não filtro: não entram no filtro lembrado nem contam para "abrir limpa"
  const { busca, setBusca, navegar, pendente } = useListagemUrl({
    chave: filtros.aprovacao ? "contas-pagar-aprovacao" : "contas-pagar", qAtual: filtros.fornecedor, paramBusca: "fornecedor", navegacao: NAVEGACAO_PAGAR,
  });
  const router = useRouter();
  // PR C: o detalhe do lançamento (painel por cima da lista), o mesmo do receber: abrir põe ?conta= no endereço
  // (pushState, sem ir ao servidor) e fechar volta uma entrada; a lista por baixo não muda
  const { id: detalheId, abrir: abrirDetalhe, fechar: fecharDetalhe, painel, abrirPainel, abrirComPainel, fecharPainel } = useDetalheNaUrl({ inicial: filtros.conta || null, param: PARAM_DETALHE });
  // "Ações em lote" e criar: a mesma permissão das ações de uma conta (Financeiro › fluxo de caixa)
  const { pode, podeVer } = usePermissoes();
  const podeLote = pode("financeiro", "fluxoCaixa");
  const podeAprovar = exigeAprovacao && pode("financeiro", "aprovarPagamento");
  // Importar ▾ › Com ajuda da IA: a fila de documentos lidos (o mesmo Ler documento da Nova despesa), com o módulo Frivo IA
  const comIa = useModulos().tem("frivoIa");
  // Importar › Comprovantes de pagamento: o PDF do banco com um comprovante por página
  const arquivoComprovantes = useRef<HTMLInputElement>(null);
  const [comprovantes, setComprovantes] = useState<File | null>(null);
  // O gráfico só lê: o perfil somente leitura (Contador) também o abre
  const veGrafico = podeVer("financeiro", "fluxoCaixa");
  const card = filtros.card as CardKey | "";
  const comStatus = useMemo(() => contas.map((c) => ({ c, sv: seloComAprovacao(situacaoNaTela(situacaoPagar(c.status, c.dataVencimento, c.agendadoEm)), c.situacaoAprovacao) })), [contas]);
  // Painel do rodapé: totais do período (a faixa) ou só das marcadas (lib/listagem/totais-selecao)
  const selecionadas = useMemo(() => contas.filter((c) => selecionados.has(c.id)), [contas, selecionados]);
  const totaisSelecao = useMemo(() => totaisPagar(selecionadas.map(naLista)), [selecionadas]);

  const acoes = (c: ContaPagarView) => (
    <ContaPagarAcoes conta={{
      id: c.id, numero: c.numero, fornecedor: c.fornecedor.nome, valorTotal: c.valorTotal, valorLancado: c.valorLancado, valorPago: c.valorPago,
      saldoRestante: c.saldoRestante, status: c.status, recorrenciaId: c.recorrenciaId, descricao: c.descricao, dataVencimento: c.dataVencimento,
      contaBancariaId: c.contaBancariaId ?? null, agendadoEm: c.agendadoEm ?? null, formaPagamento: c.formaPagamento ?? null,
      ehParcela: c.ehParcela, situacaoAprovacao: c.situacaoAprovacao, lancadaPorMim: c.lancadaPorMim,
    }} contaPadraoId={contaPadraoId} onDetalhes={() => abrirDetalhe(c.id)} onPainel={(p) => abrirComPainel(c.id, p)} />
  );
  const caixa = (c: ContaPagarView) => <CheckboxSelecao id={c.id} rotulo={c.numero} />;

  // FIN-33: o "Total do filtro" do rodapé só quando há filtro além do período (senão repete o card "Total")
  const comFiltro = temFiltroAlemDoPeriodo(filtros, CHAVES_FILTRO);
  /** Exporta o FILTRO inteiro (FIN-32: o servidor monta o CSV com o mesmo where da tela) */
  function exportar() {
    baixarPeloLink(`/api/contas-pagar/exportar${window.location.search}`);
  }
  const params = useSearchParams();
  // Relatórios ▾ › Relação de contas a receber/pagar: a tela da relação (a do CA), só do pagar, no mês da lista
  const hrefRelacao = hrefRelacaoDaTela({ lado: "pagar", periodo });
  // Imprimir: a lista como está na tela (o CSS de impressão esconde o resto: menu, barra de filtros, seleção, ações)
  const imprimir = () => window.print();
  // O filtro em texto, para o papel (os nomes do cadastro, não os ids): o mesmo texto do cabeçalho do PDF
  const filtroEmTexto = useMemo(() => textoDoFiltroPagar(filtros as unknown as Record<string, string>, periodo.rotulo, {
    fornecedores, categorias, centros, contas: contasBancarias,
  }), [filtros, periodo.rotulo, fornecedores, categorias, centros, contasBancarias]);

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

  // Nada no período: com um card ligado, diz qual e oferece tirá-lo; sem card, oferece todo o período
  const noPeriodo = periodo.tipo === "todos" ? "" : ` em ${periodo.tipo === "mes" ? periodo.rotulo.toLowerCase() : "o período"}`;
  const verTodoPeriodo = <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="btn-secondary" data-ver-todo-periodo>Ver todo o período</button>;
  const Vazio = () => (
    card
    ? <SemResultado frase={VAZIO_CARD[card] ? `${VAZIO_CARD[card]}${noPeriodo}.` : undefined} />
    : comFiltro
      ? <SemResultado busca={filtros.fornecedor} acao={periodo.tipo !== "todos" && verTodoPeriodo} />
      : periodo.tipo !== "todos"
        ? <SemResultado frase={`Nenhuma conta a pagar${noPeriodo}.`} acao={<>{verTodoPeriodo}{podeLote && <AcaoVazio rotulo="Nova despesa" href="/financeiro/contas-pagar/nova" />}</>} />
        : <PrimeiraVez frase="Nenhuma conta a pagar lançada." acao={podeLote && <AcaoVazio rotulo="Nova despesa" href="/financeiro/contas-pagar/nova" />} />
  );

  /** Um select do filtro: muda = vai para a URL na hora (o controle se destaca quando ativo) */
  const sel = (k: keyof FiltrosPagar, rotulo: string) => ({
    value: filtros[k] ?? "", onChange: (e: React.ChangeEvent<HTMLSelectElement>) => navegar({ [k]: e.target.value || null }),
    className: inputFiltro(filtros[k] ?? ""), "data-filtro": k, "aria-label": rotulo,
  });
  // Data de / até (lançamento, previsão, pagamento, cadastro): dois campos de data, na URL
  const deAte = (de: "lancDe" | "prevDe" | "pagDe" | "cadDe", ate: "lancAte" | "prevAte" | "pagAte" | "cadAte", rotulo: string) => (
    <div className="flex gap-2" data-filtro-datas={de}>
      <InputData value={filtros[de] ?? ""} onChange={(v) => navegar({ [de]: v || null })} aria-label={`${rotulo}: de`} className="min-w-0 flex-1" />
      <InputData value={filtros[ate] ?? ""} onChange={(v) => navegar({ [ate]: v || null })} aria-label={`${rotulo}: até`} className="min-w-0 flex-1" />
    </div>
  );
  const simNao = (k: "recorrencia" | "boleto", rotulo: string) => (
    <select {...sel(k, rotulo)}>
      <option value="">Todas</option>
      <option value="SIM">Sim</option>
      <option value="NAO">Não</option>
    </select>
  );
  // Os textos das etiquetas ("Mais filtros selecionados")
  const diaBR = (chave: string) => chave.slice(0, 10).split("-").reverse().join("/");
  const reais = (v: string) => formatarMoeda(Number(v));
  // Mais filtros: os do Conta Azul, na ordem dele; depois o do Frivo
  const maisFiltros: FiltroDef[] = [
    { id: "fornecedorId", label: "Fornecedor", params: ["fornecedorId"], etiqueta: () => textoEtiqueta("Fornecedor", fornecedores.find((x) => x.id === filtros.fornecedorId)?.nome), render: () => (
      <FiltroBusca param="fornecedorId" rotulo="Fornecedor" valor={filtros.fornecedorId} onChange={(v) => navegar({ fornecedorId: v || null })}
        opcoes={fornecedores.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativo)` }))} />
    ) },
    { id: "categoria", label: "Categoria", params: ["categoria"], etiqueta: () => textoEtiqueta("Categoria", nomesDeCategorias(filtros.categoria, categorias)), render: () => (
      /* Filtro: inclui as inativas (contas antigas continuam filtráveis) */
      <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
        opcoes={comOValorAtual(categorias.filter((x) => !x.grupo && (!x.tipo || x.tipo === "DESPESA" || x.id === filtros.categoria)).map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativa)` })), filtros.categoria, nomesDeCategorias(filtros.categoria, categorias))} />
    ) },
    { id: "centro", label: "Centro de custo", params: ["centro"], etiqueta: () => textoEtiqueta("Centro de custo", nomesDeCentros(filtros.centro, centros)), render: () => (
      <FiltroBusca param="centro" rotulo="Centro de custo" vazio="Todos" valor={filtros.centro} onChange={(v) => navegar({ centro: v || null })}
        opcoes={comOValorAtual(opcoesDeCentros(centros), filtros.centro, nomesDeCentros(filtros.centro, centros))} />
    ) },
    { id: "lancamento", label: "Data do lançamento", params: ["lancDe", "lancAte"], etiqueta: () => textoIntervalo("Data do lançamento", filtros.lancDe, filtros.lancAte, diaBR), render: () => deAte("lancDe", "lancAte", "Data do lançamento") },
    { id: "forma", label: "Forma de pagamento", params: ["forma"], etiqueta: () => textoEtiqueta("Forma de pagamento", LABELS_FORMA_PAGAMENTO[filtros.forma as keyof typeof LABELS_FORMA_PAGAMENTO]), render: () => (
      <select {...sel("forma", "Forma de pagamento")}>
        <option value="">Todas</option>
        {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "origem", label: "Origem do lançamento", params: ["origem"], etiqueta: () => textoEtiqueta("Origem do lançamento", ROTULO_ORIGEM_PAGAR[filtros.origem as keyof typeof ROTULO_ORIGEM_PAGAR]), render: () => (
      <select {...sel("origem", "Origem do lançamento")}>
        <option value="">Todas</option>
        {ORIGENS_PAGAR.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_PAGAR[o]}</option>)}
      </select>
    ) },
    { id: "previsao", label: "Previsão de pagamento", params: ["prevDe", "prevAte"], etiqueta: () => textoIntervalo("Previsão de pagamento", filtros.prevDe, filtros.prevAte, diaBR), render: () => deAte("prevDe", "prevAte", "Previsão de pagamento") },
    { id: "pagamento", label: "Pagamento", params: ["pagDe", "pagAte"], etiqueta: () => textoIntervalo("Pagamento", filtros.pagDe, filtros.pagAte, diaBR), render: () => deAte("pagDe", "pagAte", "Pagamento") },
    { id: "recorrencia", label: "Recorrência", params: ["recorrencia"], etiqueta: () => textoEtiqueta("Recorrência", filtros.recorrencia === "SIM" ? "Sim" : "Não"), render: () => simNao("recorrencia", "Recorrência") },
    { id: "status", label: "Situação", params: ["status"], etiqueta: () => textoEtiqueta("Situação", LABELS_STATUS_CONTA_PAGAR[filtros.status as keyof typeof LABELS_STATUS_CONTA_PAGAR]), render: () => (
      <select {...sel("status", "Situação")}>
        <option value="">Todas</option>
        {Object.entries(LABELS_STATUS_CONTA_PAGAR).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "agendado", label: "Situação do agendamento", params: ["agendado"], etiqueta: () => textoEtiqueta("Situação do agendamento", filtros.agendado === "SIM" ? "agendadas" : "não agendadas"), render: () => (
      <select {...sel("agendado", "Situação do agendamento")}>
        <option value="">Todas</option>
        <option value="SIM">Agendadas</option>
        <option value="NAO">Não agendadas</option>
      </select>
    ) },
    ...(exigeAprovacao ? [{ id: "aprovacao", label: "Aprovação", params: ["aprovacao"], etiqueta: () => textoEtiqueta("Aprovação", ROTULO_APROVACAO[filtros.aprovacao as SituacaoAprovacao]), render: () => (
      <select {...sel("aprovacao", "Aprovação")}>
        <option value="">Todas</option>
        {SITUACOES_APROVACAO.map((s) => <option key={s} value={s}>{ROTULO_APROVACAO[s]}</option>)}
      </select>
    ) } satisfies FiltroDef] : []),
    { id: "boleto", label: "Vinculado a boleto", params: ["boleto"], etiqueta: () => textoEtiqueta("Vinculado a boleto", filtros.boleto === "SIM" ? "Sim" : "Não"), render: () => simNao("boleto", "Vinculado a boleto") },
    { id: "valor", label: "Valor da parcela", params: ["valorMin", "valorMax"], etiqueta: () => textoIntervalo("Valor da parcela", filtros.valorMin, filtros.valorMax, reais), render: () => (
      <div className="flex gap-2">
        <FiltroTextoUrl param="valorMin" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor de" />
        <FiltroTextoUrl param="valorMax" navegar={navegar} tipo="number" placeholder="0,00" rotulo="Valor até" />
      </div>
    ) },
    // Como no receber (#759): a data de criação, separada da "Data do lançamento" (a competência)
    { id: "cadastro", label: "Data de cadastro", params: ["cadDe", "cadAte"], etiqueta: () => textoIntervalo("Data de cadastro", filtros.cadDe, filtros.cadAte, diaBR), render: () => deAte("cadDe", "cadAte", "Data de cadastro") },
    filtroCancelados(navegar),
    // Só na lista aberta pelo Fluxo de caixa mensal: tirar a etiqueta volta às contas todas
    ...(filtros.previsto ? [filtroCancelados(navegar, ROTULO_PREVISTO_DO_FLUXO, "previsto")] : []),
  ];

  const faixa: ItemFaixa[] = CARDS.map((c) => ({ id: c.key, rotulo: c.rotulo, cor: c.cor, dica: c.dica, v: resumo[c.key].v, q: resumo[c.key].q }));

  // O período, a pesquisa e as páginas: na barra de filtros e, ao rolar, na barra presa no alto (como no Conta Azul)
  const barraPeriodo = (dica?: string) => <BarraPeriodo rotulo="Vencimento" periodo={periodo} navegar={navegar} permitirTodos dica={dica} />;
  const campoBusca = (atalho = true) => <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no período selecionado" carregando={pendente} atalho={atalho} aoConfirmar />;
  const paginas = (alta = false) => <PaginacaoTopo total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} alta={alta} />;

  // A faixa da seleção, em cima da tabela (como no Conta Azul): sem barra flutuante
  const n = selecionados.size;
  const barraSelecao = (celular = false): ReactNode => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" {...(celular ? { "data-barra-selecao-celular": "" } : { "data-barra-selecao": "" })}>
      <span className="text-ink whitespace-nowrap" data-barra-contagem>{rotuloSelecao(n)}</span>
      {(podeLote || podeAprovar) && (
          <AcoesLote emCima lista={{ tipo: "pagar", contas: selecionadas }} onConcluido={() => { limpar(); router.refresh(); }}
            aprovar={podeAprovar} soAprovar={!podeLote} onEditar={podeLote ? (id) => abrirComPainel(id, "editar") : undefined} />
      )}
      {/* Sem a tabela (celular) não há a caixa da página para desmarcar tudo */}
      {celular && n > 0 && <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>}
    </div>
  );

  return (
    <div className="space-y-3" data-lista-pagar>
      {/* Impressão (P8): folha deitada, as colunas da tela cabem; janela aberta (gaveta, modal) não vai ao papel */}
      <style>{"@media print { @page { size: A4 landscape; margin: 1.5cm; } [role=dialog] { display: none !important; } }"}</style>
      {empresaImpressao && <CabecalhoListaImpressa empresa={empresaImpressao} titulo="Contas a pagar" />}
      {/* Sem espaço (zoom de 125% com o menu fixo), os botões descem para a linha de baixo em vez de cortar o título */}
      <div className="flex flex-wrap max-md:flex-nowrap items-center justify-between gap-3" data-topo-lista>
        <h1 className="page-title min-w-0 lg:truncate">Contas a pagar</h1>
        <div className="flex flex-wrap max-md:flex-nowrap max-md:shrink-0 items-center justify-end gap-2 min-w-0 ml-auto print:hidden" data-topo-botoes>
          {/* Criar conta mexe em dinheiro: só quem tem Financeiro › fluxo de caixa (a tela /nova barra igual) */}
          {podeLote && (
            <Link href="/financeiro/contas-pagar/nova" data-nova-conta className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow">
              <Plus className="w-4 h-4" aria-hidden /> <span>Nova<span className="max-sm:sr-only"> despesa</span></span>
            </Link>
          )}
          {/* Os botões do topo na ordem do Conta Azul: Relatórios ▾, Importar ▾, Exportar, Imprimir */}
          <div className="hidden md:flex flex-wrap items-center justify-end gap-2" data-botoes-topo>
            <MenuAcoes rotulo="Relatórios" semIcones largura="min-w-64" dadosGatilho={{ "data-relatorios": "" }} classeGatilho={BOTAO_TOPO}
              gatilho={<><FileText className="w-4 h-4" /> Relatórios <ChevronDown className="w-3.5 h-3.5" /></>}>
              {(f) => (
                // Os três do Conta Azul (print de 11/12), na ordem dele: o gráfico (a Análise por categorias nas
                // despesas do período, que pede o fluxo de caixa), a relação (a tela dela, só do pagar, no mês da
                // lista) e a página dos relatórios
                <>
                  {veGrafico && <ItemMenu id="grafico-despesas" icone={PieChart} href={hrefGraficoDespesas(params)}>Gráfico de despesas por categoria</ItemMenu>}
                  <ItemMenu id="relacao" icone={FileText} href={hrefRelacao} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                  <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                </>
              )}
            </MenuAcoes>
            {/* Importar ▾: "Por planilha manualmente", como no Conta Azul (a permissão da Nova despesa), e a nota de
                compra (o "Lançar a partir de NF" de antes), com a permissão de Estoque */}
            {(podeLote || podeImportarNf) && (
              <MenuAcoes rotulo="Importar" semIcones largura="min-w-56" dadosGatilho={{ "data-importar": "" }} classeGatilho={BOTAO_TOPO}
                gatilho={<><Upload className="w-4 h-4" /> Importar <ChevronDown className="w-3.5 h-3.5" /></>}>
                {(f) => (
                  <>
                    {podeLote && comIa && <ItemMenu id="importar-ia" icone={ScanLine} href={URL_IMPORTAR_IA.despesa}>{ROTULO_IMPORTAR_IA}</ItemMenu>}
                    {podeLote && <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={URL_IMPORTAR_DESPESAS}>Por planilha manualmente</ItemMenu>}
                    {podeImportarNf && <ItemMenu id="lancar-nf" icone={FileText} href={URL_IMPORTAR_NF}>Nota de compra (XML)</ItemMenu>}
                    {podeLote && <ItemMenu id="importar-comprovantes" icone={FileText} onClick={() => { f(); arquivoComprovantes.current?.click(); }}>Comprovantes de pagamento (PDF)</ItemMenu>}
                  </>
                )}
              </MenuAcoes>
            )}
            <button type="button" onClick={exportar} className={BOTAO_TOPO} data-exportar-pagar><Download className="w-4 h-4" /> Exportar</button>
            <button type="button" onClick={imprimir} className={BOTAO_TOPO} data-imprimir><Printer className="w-4 h-4" /> Imprimir</button>
          </div>
          {/* Celular: os outros botões do topo num menu (a primeira conta cabe na primeira tela) */}
          <div className="md:hidden order-last" data-menu-topo-celular>
            <MenuAcoes rotulo="Mais opções" largura="min-w-64">
              {(f) => (
                <>
                  {veGrafico && <ItemMenu id="grafico-despesas" icone={PieChart} href={hrefGraficoDespesas(params)}>Gráfico de despesas por categoria</ItemMenu>}
                  <ItemMenu id="relacao" icone={FileText} href={hrefRelacao} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                  <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                  {podeLote && comIa && <ItemMenu id="importar-ia" icone={ScanLine} href={URL_IMPORTAR_IA.despesa}>Importar com ajuda da IA</ItemMenu>}
                  {podeLote && <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={URL_IMPORTAR_DESPESAS}>Importar por planilha</ItemMenu>}
                  {podeImportarNf && <ItemMenu id="lancar-nf" icone={Upload} href={URL_IMPORTAR_NF}>Importar nota de compra (XML)</ItemMenu>}
                  {podeLote && <ItemMenu id="importar-comprovantes" icone={FileText} onClick={() => { f(); arquivoComprovantes.current?.click(); }}>Importar comprovantes (PDF)</ItemMenu>}
                  <ItemMenu id="exportar" icone={Download} onClick={() => { f(); exportar(); }}>Exportar</ItemMenu>
                  <ItemMenu id="imprimir" icone={Printer} onClick={() => { f(); imprimir(); }}>Imprimir</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </div>
        </div>
      </div>
      {podeLote && (
        <>
          <input ref={arquivoComprovantes} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="PDF dos comprovantes" data-arquivo-comprovantes
            onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) setComprovantes(a); }} />
          <ImportarComprovantes arquivo={comprovantes} onFechar={() => setComprovantes(null)} />
        </>
      )}
      {/* Junção de 16/12: Despesas de campo é aba de Contas a pagar (acima da barra e da faixa da situação, sem misturar) */}
      <div className="print:hidden"><AbasDaTela abas={abas} /></div>

      {/* No papel: o filtro em texto no lugar da barra (que é de mexer, não de ler) */}
      <div className="hidden print:block text-xs text-ink-muted space-y-0.5" data-filtro-impressao>
        <p>{filtroEmTexto.join(" · ")}</p>
        {total > contas.length && <p>Contas {(pagina - 1) * porPagina + 1} a {(pagina - 1) * porPagina + contas.length} de {total} (a página da tela).</p>}
      </div>
      {/* Barra enxuta: período (pelo vencimento) + busca + Conta + "Mais filtros" */}
      <PainelDaLista>
      <div className="max-lg:p-3 print:hidden" data-barra-filtros-pagar>
      <BarraFiltros
        compacto enxuta
        periodo={barraPeriodo("Pela data de vencimento.")}
        busca={campoBusca()}
        campos={<SeletorContas contas={opcoesConta} escolhidas={escolhidasConta} navegar={navegar} />}
        paramBusca="fornecedor" navegar={navegar}
        filtros={maisFiltros}
      />
      </div>
      <BarraPresa filtros="[data-barra-filtros-pagar]" busca={campoBusca(false)} periodo={barraPeriodo()} paginas={paginas(true)} />
      {/* "Em aberto" (o link do Painel financeiro): a soma de Vencidos, Vencem hoje e A vencer, os três marcados */}
      <FaixaResumo itens={faixa} ativo={filtros.card === "EM_ABERTO" ? CARDS_EM_ABERTO : card || "TOTAL"} unidade={["conta", "contas"]} onEscolher={(k) => navegar({ card: k === "TOTAL" || card === k ? null : k })} />

      {/* Sem overflow-hidden: o menu "Ações em lote" abre para baixo, por cima das linhas */}
      <div className="card print:border-0 print:shadow-none print:rounded-none">
        {/* No alto: os cards são só das contas, e este é o valor que falta para o total de onde a pessoa veio */}
        {compras && (
          <div className={cn("flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 border-b border-surface-border", comStatus.length > 0 && "print:hidden")} data-linha-compras>
            <p className="text-ink"><Link href="/compras/pedidos" className="font-medium hover:underline">Pedidos de compra em aberto</Link> <span className="text-xs text-ink-muted">{compras.quantidade} {compras.quantidade === 1 ? "pedido" : "pedidos"}, sem conta a pagar</span></p>
            <p className="text-sm text-ink-muted tabular-nums"><strong className="text-ink">{formatarMoeda(compras.total)}</strong>{" · "}total com as contas <strong className="text-ink">{formatarMoeda(totalFiltrado)}</strong></p>
          </div>
        )}
        <APagarPorConta contas={porConta} escolhida={filtros.contas || null} onEscolher={(id) => navegar({ contas: id })} />
        <div data-tabela-pagar>
          {comStatus.length === 0 ? <div className="hidden md:block print:block"><Vazio /></div> : (
            <TabelaPro
              tela={TELA_TABELA_PAGAR}
              preferenciaAntiga={{ tela: TELA_TABELA_PAGAR_ANTIGA, migrar: migrarPreferenciaPagar }}
              barra={comSelecao ? barraSelecao() : null}
              barraDireita={paginas()}
              cabecalhoPreso colunasNoCabecalho
              ordenacao={{ ativa: ordemAtiva, dir: dirAtiva, onOrdenar: ordenar }}
              fechoImpresso={(
                <div className="ml-auto w-96 py-2" data-total-impresso>
                  {folha && <LinhaDoTotal rotulo={`Folha de pagamento, ${folha.quantidade} ${folha.quantidade === 1 ? "conta" : "contas"}`} valor={formatarMoeda(folha.total)} />}
                  {compras && <LinhaDoTotal rotulo={`Pedidos de compra em aberto, ${compras.quantidade}`} valor={formatarMoeda(compras.total)} />}
                  <LinhaDoTotal rotulo="Em aberto" valor={formatarMoeda(totalAberto)} />
                  <ValorTotal rotulo={comFiltro ? "Total do filtro" : "Total do período"} valor={formatarMoeda(totalFiltrado)} />
                </div>
              )}
              colunas={[
                // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
                ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" } satisfies ColunaPro] : []),
                { id: "vencimento", titulo: "Vencimento", largura: 120, ordenar: "vencimento" },
                { id: "pagamento", titulo: "Pagamento", largura: 124, ordenar: "pagamento", dica: DICA_COLUNA_PAGAMENTO, dicaVisivel: true, saiSemEspaco: 1 },
                // Número da parcela: "2/3" (parcelado, duplicata da nota), "5/12" (repetição); sem fim, só o número. Ordena pelo número; sem espaço, é a primeira a sair (o resumo já traz o número)
                { id: "parcela", titulo: "Parcela", largura: 84, ordenar: "parcela", saiSemEspaco: 0, dica: "A posição da despesa na série: parcela, duplicata da nota ou repetição. Repetição sem fim mostra só o número." },
                { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true, ordenar: "resumo", minimo: 160, dica: DICA_COLUNA_RESUMO, dicaVisivel: true },
                { id: "total", titulo: "Total (R$)", alinhar: "direita", largura: 112, obrigatoria: true, ordenar: "total" },
                { id: "aPagar", titulo: "A pagar (R$)", alinhar: "direita", largura: 116, ordenar: "aPagar" },
                { id: "situacao", titulo: "Situação", largura: exigeAprovacao ? 164 : 136, ordenar: "situacao" },
                // Do Frivo, no "Colunas", desligadas
                { id: "numero", titulo: "Nº", largura: 112, classe: "truncate", oculta: true, ordenar: "numero" },
                { id: "categoria", titulo: "Categoria", largura: 160, oculta: true },
                { id: "centro", titulo: "Centro de custo", largura: 150, oculta: true, classe: "truncate" },
                { id: "competencia", titulo: "Competência", largura: 108, oculta: true, ordenar: "competencia" },
                { id: "forma", titulo: "Forma de pagamento", largura: 170, oculta: true, ordenar: "forma" },
                { id: "conta", titulo: "Conta", largura: 150, oculta: true, classe: "truncate" },
                { id: "obra", titulo: "Obra", largura: 100, oculta: true, classe: "truncate" },
                { id: "previsao", titulo: "Previsão", largura: 104, oculta: true, ordenar: "previsao", dica: "Previsão de pagamento: a data em que a empresa pretende pagar." },
                { id: "nota", titulo: "Nota fiscal", largura: 120, oculta: true, nova: true, classe: "truncate" },
                { id: "fornecedor", titulo: "Fornecedor", largura: 200, oculta: true, nova: true, classe: "truncate" },
                { id: "descricao", titulo: "Descrição", largura: 220, oculta: true, nova: true, classe: "truncate" },
                { id: "origem", titulo: "Origem do lançamento", largura: 190, oculta: true, nova: true, classe: "truncate", dica: DICA_COLUNA_ORIGEM, dicaVisivel: true },
                { id: "recorrencia", titulo: "Recorrência", largura: 104, oculta: true, nova: true },
                { id: "codigo", titulo: "Código de referência", largura: 160, oculta: true, nova: true, classe: "truncate" },
                { id: "acoes", titulo: "Ações", fixa: true, largura: 160, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={comStatus.map(({ c, sv }) => {
                const v = naLista(c);
                const aPagar = valorAPagar(v);
                const pag = dataDaColunaPagamento(c);
                return {
                  id: c.id,
                  // Clicar na conta abre os detalhes ali mesmo (Ctrl/⌘ + clique: a conta numa aba nova, pelo ?conta=)
                  atributos: { "data-linha-conta": c.id }, href: hrefDetalhePagar(c.id), aoAbrir: () => abrirDetalhe(c.id),
                  classe: sv.linhaVermelha ? LINHA_VENCIDA : undefined,
                  titulos: { numero: c.numero },
                  celulas: {
                    sel: caixa(c),
                    vencimento: <span className={cn(PLANILHA.data, PLANILHA.apagado, "block")}><Vencimento data={c.dataVencimento} sv={sv} semJuros={semJuros(c)} /></span>,
                    pagamento: (
                      <span className={cn(PLANILHA.data, pag.prevista ? "text-ink-subtle" : PLANILHA.apagado)} data-pagamento={pag.prevista ? "previsto" : "pago"}
                        title={pag.prevista && pag.data ? (c.previsaoPagamento ? "Previsão de pagamento" : "Sem previsão: o vencimento") : undefined}>
                        {pag.data ? formatarData(pag.data) : "—"}
                      </span>
                    ),
                    parcela: <span className={cn(PLANILHA.data, "text-ink")} data-parcela-coluna>{numeroNoConjunto(c) ?? "—"}</span>,
                    resumo: <ResumoLancamento c={c} categorias={categorias} onAbrir={() => abrirDetalhe(c.id)} />,
                    total: (
                      <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor title={dicaDaParte(c.parte, c.valorTotal)}>
                        {valorSemMoeda(v.valorTotal)}
                        {c.valorEstimado && <span className="block text-[11px] font-normal text-atencao-texto" title="Valor estimado: ajuste quando o boleto chegar" data-selo-estimado>a confirmar</span>}
                      </span>
                    ),
                    // O que falta: igual ao valor sem pagamento; menor na paga em parte; 0 na paga; "—" na cancelada
                    aPagar: <span className={cn(PLANILHA.numero, "text-ink")} data-a-pagar>{aPagar !== null ? valorSemMoeda(aPagar) : "—"}</span>,
                    situacao: (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)} data-situacao>
                          {sv.label}{sv.chave === "PAGO" && <Check className="w-3 h-3" aria-hidden data-quitada />}
                        </span>
                      </span>
                    ),
                    numero: <button type="button" onClick={() => abrirDetalhe(c.id)} title={c.numero} className={cn(PLANILHA.codigo, "font-normal text-primary-600 hover:underline")} data-detalhe-conta={c.numero}>{c.numero}</button>,
                    categoria: <CategoriaBadge conta={c} categorias={categorias} linhaUnica />,
                    centro: centrosDoRateio(c).length > 1
                      ? <span className={PLANILHA.apagado} title={centrosDoRateio(c).join(" · ")} data-centros-rateio={centrosDoRateio(c).length}>{rotuloCentros(centrosDoRateio(c).length)}</span>
                      : c.centroCusto
                      ? <span className={PLANILHA.apagado} title={c.centroCusto.nome} data-centro-custo={c.centroCusto.id}>{c.centroCusto.nome}{!c.centroCusto.ativo && " (inativo)"}</span>
                      : <span className="text-ink-subtle">—</span>,
                    competencia: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-competencia>{c.dataCompetencia ? formatarData(c.dataCompetencia) : "—"}</span>,
                    forma: <span className="text-ink" data-forma>{c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : "—"}</span>,
                    conta: <span className="text-ink" data-conta-bancaria>{c.contaBancariaNome ?? "—"}</span>,
                    obra: c.projetoId && c.projetoNumero
                      ? <LinkSePode prefetch={false} href={`/projetos/${c.projetoId}`} className="text-acento hover:underline" data-obra>{c.projetoNumero}</LinkSePode>
                      : <span className="text-ink-subtle">—</span>,
                    previsao: <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-previsao>{c.previsaoPagamento ? formatarData(c.previsaoPagamento) : "—"}</span>,
                    nota: <TextoOuLink texto={c.notaCompra?.numero ?? null} href={c.notaCompra && `/estoque/notas/${c.notaCompra.id}`} />,
                    fornecedor: <TextoOuLink texto={c.fornecedor.nome} />,
                    descricao: <TextoOuLink texto={c.descricao} />,
                    origem: <TextoOuLink texto={c.origem ? ROTULO_ORIGEM_PAGAR[c.origem] : null} />,
                    recorrencia: <span className="text-ink">{c.recorrenciaId ? "Sim" : "Não"}</span>,
                    codigo: <TextoOuLink texto={c.codigoReferencia ?? null} />,
                    // Ao lado de Ações, no máximo três ícones: o anexo, o boleto e o Pix (os dois copiam)
                    acoes: (
                      <div className="flex items-center justify-end gap-0.5" data-icones-linha>
                        <ClipeDoAnexo anexos={c.anexos ?? []} onDetalhes={() => abrirDetalhe(c.id)} />
                        <CopiarPagamento conta={c} boleto={<Barcode className="w-3.5 h-3.5" aria-hidden />} />
                        <AcoesComBotao>{acoes(c)}</AcoesComBotao>
                      </div>
                    ),
                  },
                };
              })}
            />
          )}
        </div>

        {/* Celular: a seleção em cima (só com alguma marcada) e um cartão por conta (toque abre o detalhe; ações no ⋮) */}
        {n > 0 && <div className="md:hidden print:hidden px-4 py-2 border-b border-surface-border">{barraSelecao(true)}</div>}
        {comStatus.length > 0 && <LugarBarraCartoes tela={TELA_TABELA_PAGAR} className="md:hidden print:hidden" />}
        <ul className="md:hidden print:hidden divide-y divide-surface-border" data-cartoes-pagar>
          {comStatus.length === 0 ? (
            <li><Vazio /></li>
          ) : comStatus.map(({ c, sv }) => (
            <li key={c.id} className={cn("flex items-start gap-3 px-4 py-3", sv.linhaVermelha && CARTAO_VENCIDO, selecionados.has(c.id) && "bg-primary-50")} data-cartao-conta={c.id} data-selecionada={selecionados.has(c.id) ? "" : undefined}>
              {comSelecao && <div className="pt-1 w-4 shrink-0">{caixa(c)}</div>}
              <button type="button" onClick={() => abrirDetalhe(c.id)} className="flex-1 min-w-0 text-left" aria-label={`Ver detalhes de ${c.numero}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-ink truncate">{c.fornecedor.nome}<MarcasFornecedor c={c} /></p>
                  <p className="font-bold text-ink shrink-0 tabular-nums text-right">
                    <span title={dicaDaParte(c.parte, c.valorTotal)}>{formatarMoeda(naLista(c).valorTotal)}</span>
                    {c.valorEstimado && <span className="block text-[11px] font-normal text-atencao-texto" data-selo-estimado>a confirmar</span>}
                  </p>
                </div>
                <p className="text-xs text-ink-muted truncate">{c.recorrenciaId && <span className="inline-flex mr-1 align-[-2px]" data-selo-recorrente={c.recorrenciaId}><Repeat className="w-3 h-3" aria-label="Lançamento que se repete" /></span>}{resumoDoLancamento(c)}</p>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1.5">
                  <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)}>{sv.label}{sv.chave === "PAGO" && <Check className="w-3 h-3" aria-hidden data-quitada />}</span>
                  <span className="text-xs text-ink-subtle">{c.dataVencimento ? `${textoVencida(sv) ? "" : "Vence "}${formatarData(c.dataVencimento)}` : "Sem vencimento"}</span>
                  {textoVencida(sv) && <span className="text-xs text-atrasado-texto" data-venceu-ha={sv.diasAtraso}>{textoVencida(sv)}</span>}
                  {textoVencida(sv) && semJuros(c) && <span className="text-xs text-ink-muted" data-sem-juros>{semJuros(c)}</span>}
                  {c.status === "PAGO_PARCIAL" && <span className="text-xs text-ink-muted">Falta {formatarMoeda(naLista(c).saldoRestante)}</span>}
                  {c.notaCompra && <span className="text-xs text-acento">NF {c.notaCompra.numero}</span>}
                  {!!c.anexos?.length && <Paperclip className="w-3.5 h-3.5 text-ink-muted" aria-label="Com anexo" />}
                </div>
              </button>
              <div className="flex flex-col items-center shrink-0 -mr-1">{acoes(c)}<CopiarPagamento conta={c} celular boleto={<Barcode className="w-4 h-4" aria-hidden />} /></div>
            </li>
          ))}
        </ul>

        {folha && (
          <div className={cn("flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 border-t border-surface-border", comStatus.length > 0 && "print:hidden")} data-linha-folha>
            <p className="font-medium text-ink">Folha de pagamento <span className="text-xs font-normal text-ink-muted">{folha.quantidade} {folha.quantidade === 1 ? "conta" : "contas"}</span></p>
            <p className="text-sm text-ink-muted tabular-nums"><strong className="text-ink">{formatarMoeda(folha.total)}</strong>{" · "}em aberto {formatarMoeda(folha.aberto)}</p>
          </div>
        )}
        {comStatus.length > 0 && <div className="print:hidden"><PainelTotais unidade={["conta", "contas"]} abertoInicial={false} lembrarComo="totais-pagar"
          periodo={{
            rotulo: periodo.rotulo, subtitulo: periodo.tipo === "todos" ? "Todo o período" : periodo.rotulo,
            total: linhaTotal("TOTAL", resumo.TOTAL),
            linhas: CHAVES_PAGAR.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, resumo[k])),
          }}
          selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("TOTAL", totaisSelecao.TOTAL), linhas: CHAVES_PAGAR.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, totaisSelecao[k])) }}
        /></div>}
        {/* No papel, o total já saiu junto da última linha: esta faixa abria uma folha só para ela */}
        <div className={cn("px-3 py-2 border-t border-surface-border bg-surface-alt/40 rounded-b-card space-y-1.5", comStatus.length > 0 && "print:hidden")}>
          <div className="print:hidden"><Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="contas" /></div>
          {comFiltro && (comStatus.length > 0 || folha || compras) && (
            <p className="text-[13px] text-ink-muted" data-total-filtrado>
              Total do filtro: <strong className="text-ink">{formatarMoeda(totalFiltrado)}</strong>
              {" · "}em aberto: <strong className="text-ink" data-total-aberto>{formatarMoeda(totalAberto)}</strong>
            </p>
          )}
        </div>
      </div>
      </PainelDaLista>
      <DetalheContaPagar id={detalheId} onFechar={fecharDetalhe} onAbrirConta={abrirDetalhe} fundo="[data-lista-pagar]"
        painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} />
    </div>
  );
}

function MarcasFornecedor({ c }: { c: ContaPagarView }) {
  return (
    <>
      {!c.fornecedor.ativo && <span className="ml-1 text-[10px] font-semibold text-ink-muted">(inativo)</span>}
      {c.fornecedor.semCadastro && <span className="ml-1 text-[10px] font-semibold text-atencao-texto" title="Fornecedor só em texto: escolha o cadastro na edição">(sem cadastro)</span>}
    </>
  );
}

/**
 * "Resumo do lançamento", como no Conta Azul: em cima "N/M - descrição", com o ícone de repetição na frente; embaixo a
 * etiqueta da categoria (ou "2 categorias"), o centro de custo e o fornecedor, e a origem do Frivo (NF, pedido) no fim.
 */
function ResumoLancamento({ c, categorias, onAbrir }: { c: ContaPagarView; categorias: CategoriaFinanceiraOpcao[]; onAbrir: () => void }) {
  const resumo = resumoDoLancamento(c);
  const centros = centrosDoRateio(c);
  const centro = centros.length > 1 ? rotuloCentros(centros.length) : c.centroCusto?.nome ?? null;
  const tituloRepeticao = `Lançamento que se repete${c.refAno && c.refMes ? ` (${rotuloCompetencia(c.refAno, c.refMes)})` : ""}`;
  return (
    <div className="min-w-0 py-0.5" data-resumo-lancamento>
      <button type="button" onClick={onAbrir} title={resumo} className="flex items-center gap-1 max-w-full text-left text-ink hover:text-primary-600" data-abrir-detalhes={c.id}>
        {c.recorrenciaId && <span className="inline-flex shrink-0 text-ink-muted" title={tituloRepeticao} data-selo-recorrente={c.recorrenciaId}><Repeat className="w-3 h-3" aria-label={tituloRepeticao} /></span>}
        <span className="truncate">{resumo}</span>
      </button>
      <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
        {contaTemCategoria(c, categorias) && <span className="shrink-0 max-w-[40%] min-w-0"><CategoriaBadge conta={c} categorias={categorias} linhaUnica /></span>}
        {centro && <span className="shrink-0 max-w-[25%] truncate text-[11px] px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted" title={centros.length > 1 ? centros.join(" · ") : centro} data-centro-resumo>{centro}</span>}
        <span className="min-w-0 truncate text-[12px] text-ink-muted" data-fornecedor={c.fornecedor.id ?? "sem-cadastro"}
          title={c.fornecedor.documento ? `${c.fornecedor.nome} · ${formatarCpfCnpj(c.fornecedor.documento)}` : c.fornecedor.nome}>
          {c.fornecedor.nome}<MarcasFornecedor c={c} />
        </span>
        {c.notaCompra ? (
          <LinkSePode prefetch={false} href={`/estoque/notas/${c.notaCompra.id}`} title={`NF ${c.notaCompra.numero}`} className="ml-auto shrink-0 max-w-[30%] inline-flex items-center gap-1 text-[11px] text-acento hover:underline" data-origem-conta>
            <FileText className="w-3 h-3 shrink-0" /><span className="truncate">NF {c.notaCompra.numero}</span>
          </LinkSePode>
        ) : c.pedidoCompra ? (
          <span className="ml-auto shrink-0 max-w-[30%] inline-flex items-center gap-1 text-[11px] text-ink-muted" title={`Pedido ${c.pedidoCompra.numero}`} data-origem-conta>
            <ShoppingCart className="w-3 h-3 shrink-0" /><span className="truncate">Pedido {c.pedidoCompra.numero}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** A lista vazia com um card ligado diz qual */
const VAZIO_CARD: Record<string, string> = {
  VENCIDO: "Nenhuma conta vencida", VENCE_HOJE: "Nenhuma conta vence hoje", A_VENCER: "Nenhuma conta a vencer",
  PAGO: "Nenhuma conta paga", TOTAL: "Nenhuma conta a pagar", EM_ABERTO: "Nenhuma conta em aberto",
};

/** Uma linha do painel de totais com o rótulo e a cor do card correspondente */
const ROTULO_TOTAL: Record<string, { rotulo: string; cor?: string }> = {
  VENCIDO: { rotulo: "Em aberto (Vencido)", cor: "text-atrasado" }, VENCE_HOJE: { rotulo: "Em aberto (Vence hoje)", cor: "text-atencao-texto" },
  A_VENCER: { rotulo: "Em aberto (A vencer)" }, PAGO: { rotulo: "Pagos", cor: "text-success-600" }, TOTAL: { rotulo: "Total" },
};
const linhaTotal = (chave: string, s: { v: number; q: number }): LinhaTotal => ({ chave, ...ROTULO_TOTAL[chave], v: s.v, q: s.q });
