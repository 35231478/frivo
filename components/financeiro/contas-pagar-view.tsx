"use client";

import { useMemo, useState, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AcoesLote } from "@/components/financeiro/acoes-lote";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { cn, formatarMoeda, formatarData, formatarCpfCnpj } from "@/lib/utils";
import { statusVisualPagar, LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { ContaPagarAcoes } from "@/components/financeiro/conta-pagar-acoes";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import {
  Upload, AlertTriangle, CalendarClock, CheckCircle2, Search, SlidersHorizontal, Plus, Barcode, Loader2, Sigma, Download,
  FileText, ShoppingCart, Receipt, Repeat, X,
} from "lucide-react";
import { BarraPeriodo, CardResumo, GradeCards, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros, FiltroBusca, filtroCancelados, inputFiltro } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { CHAVES_PAGAR, totaisPagar } from "@/lib/listagem/totais-selecao";
import { temFiltroAlemDoPeriodo } from "@/components/financeiro/contas-receber-view";
import { rotuloCompetencia } from "@/lib/financeiro/conta-pagar-recorrencia";
import { resumoDoLancamento } from "@/lib/financeiro/parcelas";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCentros, type LinhaRateioView } from "@/lib/financeiro/rateio";

/** Rateio (P3): os nomes dos centros de custo das linhas, sem repetir (dois ou mais: a coluna mostra "2 centros") */
const centrosDoRateio = (c: { rateio?: LinhaRateioView[] | null }) =>
  [...new Set((c.rateio ?? []).flatMap((l) => l.centros.map((x) => x.nome ?? "—")))];

/** Uma conta a pagar já pronta para a tela (números em vez de Decimal, datas em texto) */
export interface ContaPagarView {
  id: string; numero: string; descricao: string;
  valorTotal: number; valorPago: number; saldoRestante: number;
  dataVencimento: string | null; status: string;
  /** Categoria ligada (por id) e o texto antigo (só exibido quando não há vínculo) */
  categoriaId: string | null; categoria: string | null;
  centroCusto: { id: string; nome: string; ativo: boolean } | null;
  /** fornecedorDaConta (o cadastro ligado; sem vínculo, o texto antigo) */
  fornecedor: { id: string | null; nome: string; documento: string | null; ativo: boolean; semCadastro: boolean };
  temBoleto: boolean;
  notaCompra: { id: string; numero: string } | null;
  pedidoCompra: { numero: string } | null;
  /** Veio de uma despesa recorrente (a regra) e a competência dela */
  recorrenciaId: string | null;
  refAno: number | null; refMes: number | null;
  /** Valor "a confirmar": a regra marcou como estimado (energia, água, cartão) */
  valorEstimado: boolean;
  /** Parcela do parcelado ou duplicata da nota: o "2/3" na frente da descrição (P1) */
  parcelaNumero?: number | null; parcelaTotal?: number | null;
  /** Rateio (P3): as categorias da conta (duas ou mais); a etiqueta mostra "2 categorias" */
  rateio?: LinhaRateioView[] | null;
  /** Conta de pagamento (de onde a despesa sai); nula nas contas antigas */
  contaBancariaId?: string | null;
}
interface Opcao { id: string; nome: string; ativo: boolean }

type CardKey = "VENCIDO" | "VENCE_HOJE" | "A_VENCER" | "PAGO" | "TOTAL";
/** Cards do período (lib/listas/filtros: CARDS_PERIODO_PAGAR): quantidade + R$ */
export type ResumoPagar = Record<CardKey, { v: number; q: number }>;

export interface FiltrosPagar {
  /** busca (fornecedor, descrição ou número) */
  fornecedor: string; card: string; status: string; fornecedorId: string; categoria: string; centro: string; origem: string;
  /** "Mostrar cancelados" ligado (conta como filtro além do período) */
  cancelados?: string;
}

/**
 * Contas a Pagar no padrão da casa (o mesmo de Contas a Receber): período pelo VENCIMENTO (‹ mês ›,
 * personalizado ou todo o período) + cards do período clicáveis como filtro, e a lista em "cara de
 * planilha" no desktop (cartões no celular). Busca, filtros, período e paginação rodam no SERVIDOR.
 */
interface PropsPagar {
  contas: ContaPagarView[]; resumo: ResumoPagar; periodo: PeriodoTela; filtros: FiltrosPagar;
  categorias: CategoriaFinanceiraOpcao[]; centros: Opcao[]; fornecedores: Opcao[];
  total: number; pagina: number; porPagina: number; totalFiltrado: number; totalAberto: number; podeImportarNf: boolean;
  /** A conta padrão da empresa: vem marcada no pagamento das contas sem conta de pagamento */
  contaPadraoId?: string | null;
}

export function ContasPagarView(props: PropsPagar) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados")
  return <SelecaoLinhasProvider idsPagina={props.contas.map((c) => c.id)}><ContasPagarCorpo {...props} /></SelecaoLinhasProvider>;
}

function ContasPagarCorpo({
  contas, resumo, periodo, filtros, categorias, centros, fornecedores, total, pagina, porPagina, totalFiltrado, totalAberto, podeImportarNf, contaPadraoId,
}: PropsPagar) {
  const { selecionados, limpar } = useSelecaoLinhas();
  const { busca, setBusca, navegar, pendente } = useListagemUrl({
    chave: "contas-pagar", qAtual: filtros.fornecedor, paramBusca: "fornecedor",
  });
  const router = useRouter();
  // "Ações em lote" (dar como pago, alterar vencimento, cancelar): a mesma permissão das ações de uma conta
  const podeLote = usePermissoes().pode("financeiro", "fluxoCaixa");
  const card = filtros.card as CardKey | "";
  const comStatus = useMemo(() => contas.map((c) => ({ c, sv: statusVisualPagar(c.status, c.dataVencimento) })), [contas]);
  // Painel do rodapé: totais do período (os cards) ou só das marcadas (lib/listagem/totais-selecao)
  const selecionadas = useMemo(() => contas.filter((c) => selecionados.has(c.id)), [contas, selecionados]);
  const totaisSelecao = useMemo(() => totaisPagar(selecionadas), [selecionadas]);
  const saldoSelecionadas = selecionadas.reduce((s, c) => s + c.saldoRestante, 0);
  const comBarra = podeLote && selecionadas.length > 0;

  /** Um select do painel: muda = vai para a URL na hora (o controle se destaca quando ativo) */
  const sel = (k: keyof FiltrosPagar) => ({
    value: filtros[k], onChange: (e: React.ChangeEvent<HTMLSelectElement>) => navegar({ [k]: e.target.value || null }),
    className: inputFiltro(filtros[k]), "data-filtro": k,
  });

  const acoes = (c: ContaPagarView) => (
    <ContaPagarAcoes conta={{
      id: c.id, numero: c.numero, fornecedor: c.fornecedor.nome, valorTotal: c.valorTotal, valorPago: c.valorPago,
      saldoRestante: c.saldoRestante, status: c.status, recorrenciaId: c.recorrenciaId, descricao: c.descricao, dataVencimento: c.dataVencimento,
      contaBancariaId: c.contaBancariaId ?? null,
    }} menu contaPadraoId={contaPadraoId} />
  );

  // FIN-33: o "Total do filtro" do rodapé só quando há filtro além do período (senão repete o card "Total")
  const comFiltro = temFiltroAlemDoPeriodo(filtros, ["fornecedor", "card", "status", "fornecedorId", "categoria", "centro", "origem", "cancelados"]);
  /** Exporta o FILTRO inteiro (FIN-32: o servidor monta o CSV com o mesmo where da tela) */
  function exportar() {
    window.location.href = `/api/contas-pagar/exportar${window.location.search}`;
  }
  // Nada no período: com um card ligado, diz qual e oferece tirá-lo; sem card, oferece todo o período
  const noPeriodo = periodo.tipo === "todos" ? "" : ` em ${periodo.tipo === "mes" ? periodo.rotulo.toLowerCase() : "o período"}`;
  const Vazio = () => (
    <div className="flex flex-col items-center gap-2 py-10 text-center" data-lista-vazia>
      <p className="text-sm font-medium text-ink">{card && VAZIO_CARD[card] ? `${VAZIO_CARD[card]}${noPeriodo}` : periodo.tipo === "todos" ? "Nenhuma conta a pagar encontrada" : `Nenhuma conta a pagar${noPeriodo}`}</p>
      {card ? (
        <button type="button" onClick={() => navegar({ card: null })} className="text-sm text-primary-600 hover:underline" data-tirar-card>Tirar filtro</button>
      ) : periodo.tipo !== "todos" && (
        <button type="button" onClick={() => navegar({ mes: null, de: null, ate: null, periodo: "todos" })} className="text-sm text-primary-600 hover:underline" data-ver-todo-periodo>Ver todo o período</button>
      )}
    </div>
  );

  const inputCls = "bg-white border border-surface-border rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all";

  const CARDS: { key: CardKey; rotulo: string; icone: ComponentType<{ className?: string }>; cor: string; dica?: string }[] = [
    { key: "VENCIDO", rotulo: "Vencidos", icone: AlertTriangle, cor: "text-atrasado", dica: "Pelo saldo que falta pagar (inclui as pagas em parte)." },
    { key: "VENCE_HOJE", rotulo: "Vencem hoje", icone: CalendarClock, cor: "text-atencao-texto" },
    { key: "A_VENCER", rotulo: "A vencer", icone: Receipt, cor: "text-primary-600", dica: "Pelo saldo que falta pagar (inclui as pagas em parte e as sem vencimento)." },
    { key: "PAGO", rotulo: "Pagos", icone: CheckCircle2, cor: "text-success-600", dica: "Contas quitadas, pelo valor pago." },
    { key: "TOTAL", rotulo: "Total do período", icone: Sigma, cor: "text-ink", dica: "Valor de todas as contas do período, menos as canceladas." },
  ];

  /** Nota de compra (link) ou pedido de compra de onde a conta veio */
  const Origem = ({ c, className }: { c: ContaPagarView; className?: string }) => c.notaCompra ? (
    <Link href={`/estoque/notas/${c.notaCompra.id}`} title={`NF ${c.notaCompra.numero}`} className={cn("inline-flex items-center gap-1 text-[11px] text-acento hover:underline", className)} data-origem-conta>
      <FileText className="w-3 h-3 shrink-0" /><span className="truncate">NF {c.notaCompra.numero}</span>
    </Link>
  ) : c.pedidoCompra ? (
    <span className={cn("inline-flex items-center gap-1 text-[11px] text-ink-muted", className)} title={`Pedido ${c.pedidoCompra.numero}`} data-origem-conta>
      <ShoppingCart className="w-3 h-3 shrink-0" /><span className="truncate">Pedido {c.pedidoCompra.numero}</span>
    </span>
  ) : null;

  /**
   * De onde a conta veio quando ela é de uma despesa recorrente — no MESMO lugar e no mesmo
   * formato discreto da origem NF/Pedido (coluna Descrição), não como pílula na Situação: ali a
   * coluna é estreita e as pílulas estouravam por cima do valor.
   *
   * `link` só no desktop: no cartão do celular isto fica DENTRO do link do cartão, e um <a> dentro
   * de outro <a> é HTML inválido — o navegador reorganiza a árvore e a hidratação quebra.
   */
  const marcaRecorrente = (c: ContaPagarView, className?: string) => {
    if (!c.recorrenciaId) return null;
    const titulo = `Conta de uma despesa que se repete${c.refAno && c.refMes ? ` (${rotuloCompetencia(c.refAno, c.refMes)})` : ""}. A repetição se ajusta dentro da própria conta.`;
    return (
      <span title={titulo} className={cn("inline-flex items-center gap-1 text-[11px] text-ink-muted", className)} data-selo-recorrente={c.recorrenciaId}>
        <Repeat className="w-3 h-3 shrink-0" /><span className="truncate">recorrente</span>
      </span>
    );
  };

  /** "a confirmar": o valor é estimado e vai mudar quando o boleto chegar — fica junto do valor */
  const marcaEstimado = (c: ContaPagarView, className?: string) => c.valorEstimado ? (
    <span className={cn("text-[11px] font-normal text-atencao-texto", className)}
      title="Valor estimado: ajuste quando o boleto chegar" data-selo-estimado>a confirmar</span>
  ) : null;

  const marcasFornecedor = (c: ContaPagarView) => (
    <>
      {!c.fornecedor.ativo && <span className="ml-1 text-[10px] font-semibold text-ink-muted">(inativo)</span>}
      {c.fornecedor.semCadastro && <span className="ml-1 text-[10px] font-semibold text-atencao-texto" title="Fornecedor só em texto: escolha o cadastro na edição">(sem cadastro)</span>}
    </>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Upload className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Contas a pagar</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={exportar} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors" data-exportar-pagar><Download className="w-4 h-4" /> Exportar</button>
          {podeImportarNf && (
            <Link href="/estoque/notas?de=contas-pagar" data-lancar-nf className="inline-flex items-center gap-2 bg-white border border-surface-border hover:border-primary-300 hover:bg-primary-50/40 text-ink px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm">
              <FileText className="w-4 h-4 text-primary-600" /> Lançar a partir de NF
            </Link>
          )}
          {/* Criar conta mexe em dinheiro: só quem tem Financeiro › fluxo de caixa (a tela /nova barra igual) */}
          {podeLote && (
            <Link href="/financeiro/contas-pagar/nova" data-nova-conta className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow">
              <Plus className="w-4 h-4" /> Nova despesa
            </Link>
          )}
        </div>
      </div>

      {/* Barra enxuta: período (pelo vencimento) + busca + "Mais filtros" (painel recolhido) — padrão da casa */}
      <BarraFiltros
        periodo={<BarraPeriodo rotulo="Vencimento" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data de vencimento." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar contas a pagar" carregando={pendente} />}
        paramBusca="fornecedor" navegar={navegar}
        filtros={[
          { id: "status", label: "Status", params: ["status"], render: () => (
            <select {...sel("status")} aria-label="Status">
              <option value="">Todos</option>
              {Object.entries(LABELS_STATUS_CONTA_PAGAR).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) },
          { id: "fornecedorId", label: "Fornecedor", params: ["fornecedorId"], render: () => (
            <FiltroBusca param="fornecedorId" rotulo="Fornecedor cadastrado" valor={filtros.fornecedorId} onChange={(v) => navegar({ fornecedorId: v || null })}
              opcoes={fornecedores.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativo)` }))} />
          ) },
          { id: "categoria", label: "Categoria", params: ["categoria"], render: () => (
            /* Filtro: inclui as inativas (contas antigas continuam filtráveis) */
            <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
              opcoes={categorias.filter((x) => !x.grupo && (!x.tipo || x.tipo === "DESPESA" || x.id === filtros.categoria)).map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativa)` }))} />
          ) },
          { id: "centro", label: "Centro de custo", params: ["centro"], render: () => (
            <FiltroBusca param="centro" rotulo="Centro de custo" valor={filtros.centro} onChange={(v) => navegar({ centro: v || null })}
              opcoes={centros.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativo)` }))} />
          ) },
          { id: "origem", label: "Origem", params: ["origem"], render: () => (
            <select {...sel("origem")} aria-label="Origem">
              <option value="">Todas</option>
              <option value="MANUAL">Manual</option>
              <option value="RECORRENTE">Recorrente</option>
              <option value="PEDIDO">Pedido de compra</option>
              <option value="NF">Nota de compra (NF)</option>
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
        {/* Celular: um cartão por conta (toque abre o detalhe; ações no ⋮) */}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes-pagar>
          {comStatus.length === 0 ? (
            <li><Vazio /></li>
          ) : comStatus.map(({ c, sv }) => (
            <li key={c.id} className={cn("flex items-start gap-3 px-4 py-3", sv.linhaVermelha && "bg-atrasado-claro", selecionados.has(c.id) && "bg-primary-50")} data-cartao-conta={c.id} data-selecionada={selecionados.has(c.id) ? "" : undefined}>
              <div className="pt-1 w-4 shrink-0"><CheckboxSelecao id={c.id} rotulo={c.numero} /></div>
              <Link href={`/financeiro/contas-pagar/${c.id}`} className="flex-1 min-w-0" aria-label={`Ver detalhes de ${c.numero}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-ink truncate">{c.fornecedor.nome}{marcasFornecedor(c)}</p>
                  <p className="font-bold text-ink shrink-0 tabular-nums text-right">
                    {formatarMoeda(c.valorTotal)}
                    {marcaEstimado(c, "block")}
                  </p>
                </div>
                <p className="text-xs text-ink-muted truncate">{c.numero} · {resumoDoLancamento(c)}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
                  <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)}>{sv.label}</span>
                  <span className="text-xs text-ink-subtle">{c.dataVencimento ? `Vence ${formatarData(c.dataVencimento)}` : "Sem vencimento"}</span>
                  {c.status === "PAGO_PARCIAL" && <span className="text-xs text-ink-muted">Falta {formatarMoeda(c.saldoRestante)}</span>}
                  {c.notaCompra && <span className="text-xs text-acento">NF {c.notaCompra.numero}</span>}
                  {marcaRecorrente(c)}
                  {c.temBoleto && <Barcode className="w-3.5 h-3.5 text-primary-600" aria-label="Boleto colado" />}
                </div>
              </Link>
              <div className="shrink-0 -mr-1">{acoes(c)}</div>
            </li>
          ))}
        </ul>

        {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
        <div data-tabela-pagar>
          {comStatus.length === 0 ? <div className="hidden md:block"><Vazio /></div> : (
            <TabelaPro
              tela="contas-pagar"
              colunas={[
                { id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" },
                { id: "vencimento", titulo: "Vencimento", largura: 96 },
                { id: "numero", titulo: "Nº/Doc", largura: 104, classe: "truncate" },
                { id: "fornecedor", titulo: "Fornecedor", largura: 220, obrigatoria: true },
                { id: "descricao", titulo: "Descrição" },
                { id: "categoria", titulo: "Categoria", largura: 144 },
                { id: "centro", titulo: "Centro de custo", largura: 128, classe: "truncate", oculta: true },
                { id: "situacao", titulo: "Situação", largura: 128 },
                { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
                { id: "acoes", titulo: "Ações", fixa: true, largura: 40, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={comStatus.map(({ c, sv }) => ({
                id: c.id,
                atributos: { "data-linha-conta": c.id }, href: `/financeiro/contas-pagar/${c.id}`,
                classe: sv.linhaVermelha ? "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70" : undefined,
                celulas: {
                  sel: <CheckboxSelecao id={c.id} rotulo={c.numero} />,
                  vencimento: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{c.dataVencimento ? formatarData(c.dataVencimento) : "—"}</span>,
                  numero: <Link href={`/financeiro/contas-pagar/${c.id}`} title={c.numero} className={cn(PLANILHA.codigo, "font-normal text-primary-600 hover:underline")} data-detalhe-conta={c.numero}>{c.numero}</Link>,
                  fornecedor: (
                    <p className={cn(PLANILHA.nome, "truncate")} data-fornecedor={c.fornecedor.id ?? "sem-cadastro"}
                      title={c.fornecedor.documento ? `${c.fornecedor.nome} · ${formatarCpfCnpj(c.fornecedor.documento)}` : c.fornecedor.nome}>
                      {c.fornecedor.nome}{marcasFornecedor(c)}
                    </p>
                  ),
                  descricao: (
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="min-w-0 truncate text-ink" title={resumoDoLancamento(c)} data-resumo-lancamento>{resumoDoLancamento(c)}</span>
                      <Origem c={c} className="shrink-0 max-w-[45%]" />
                      {marcaRecorrente(c, "shrink-0")}
                    </div>
                  ),
                  categoria: <CategoriaBadge conta={c} categorias={categorias} linhaUnica />,
                  centro: centrosDoRateio(c).length > 1
                    ? <span className={PLANILHA.apagado} title={centrosDoRateio(c).join(" · ")} data-centros-rateio={centrosDoRateio(c).length}>{rotuloCentros(centrosDoRateio(c).length)}</span>
                    : c.centroCusto
                    ? <span className={PLANILHA.apagado} title={c.centroCusto.nome} data-centro-custo={c.centroCusto.id}>{c.centroCusto.nome}{!c.centroCusto.ativo && " (inativo)"}</span>
                    : <span className="text-ink-subtle">—</span>,
                  situacao: (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full", sv.classe)} data-situacao>
                        {sv.linhaVermelha && <AlertTriangle className="w-3 h-3" />}{sv.label}
                      </span>
                      {c.temBoleto && <span className="inline-flex text-primary-600" title="Boleto colado: veja no detalhe da conta" data-tem-boleto><Barcode className="w-3.5 h-3.5" /></span>}
                    </span>
                  ),
                  valor: (
                    <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>
                      {valorSemMoeda(c.valorTotal)}
                      {/* Pago em parte: o que falta, logo abaixo (o card soma por ele) */}
                      {c.status === "PAGO_PARCIAL" && <span className="block text-[11px] font-normal text-ink-muted" data-saldo>falta {valorSemMoeda(c.saldoRestante)}</span>}
                      {marcaEstimado(c, "block")}
                    </span>
                  ),
                  acoes: acoes(c),
                },
              }))}
            />
          )}
        </div>

        {comStatus.length > 0 && <PainelTotais unidade={["conta", "contas"]}
          periodo={{
            rotulo: periodo.rotulo, subtitulo: periodo.tipo === "todos" ? "Todo o período" : periodo.rotulo,
            total: linhaTotal("TOTAL", resumo.TOTAL),
            linhas: CHAVES_PAGAR.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, resumo[k])),
          }}
          selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("TOTAL", totaisSelecao.TOTAL), linhas: CHAVES_PAGAR.filter((k) => k !== "TOTAL").map((k) => linhaTotal(k, totaisSelecao[k])) }}
        />}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 space-y-2">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="contas" />
          {comFiltro && comStatus.length > 0 && (
            <p className="text-sm text-ink-muted" data-total-filtrado>
              Total do filtro: <strong className="text-ink">{formatarMoeda(totalFiltrado)}</strong>{" "}
              <span className="mx-1 text-ink-subtle">·</span>{" "}
              Em aberto: <strong className="text-ink" data-total-aberto>{formatarMoeda(totalAberto)}</strong>
            </p>
          )}
        </div>
      </div>
      {/* Com a barra flutuante na tela, um respiro no fim para o painel de totais rolar acima dela */}
      {comBarra && <div className="h-24 md:h-20" aria-hidden data-espaco-barra />}

      {/* Barra da seleção: quantas, quanto falta e "Ações em lote" */}
      {comBarra && (
        <div className="fixed inset-x-0 bottom-16 md:bottom-4 z-30 flex justify-center px-4 pointer-events-none" data-barra-selecao>
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-white shadow-card-hover px-4 py-3 max-w-full">
            <span className="text-sm text-ink" data-barra-contagem>
              <strong>{selecionadas.length}</strong> {selecionadas.length === 1 ? "conta" : "contas"} · falta <strong className="tabular-nums">{formatarMoeda(saldoSelecionadas)}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink px-2 py-1.5" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>
              <AcoesLote lista={{ tipo: "pagar", contas: selecionadas }} onConcluido={() => { limpar(); router.refresh(); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


/** A lista vazia com um card ligado diz qual */
const VAZIO_CARD: Record<string, string> = {
  VENCIDO: "Nenhuma conta vencida", VENCE_HOJE: "Nenhuma conta vence hoje", A_VENCER: "Nenhuma conta a vencer",
  PAGO: "Nenhuma conta paga", TOTAL: "Nenhuma conta a pagar",
};

/** Uma linha do painel de totais com o rótulo e a cor do card correspondente */
const ROTULO_TOTAL: Record<string, { rotulo: string; cor?: string }> = {
  VENCIDO: { rotulo: "Em aberto (Vencido)", cor: "text-atrasado" }, VENCE_HOJE: { rotulo: "Em aberto (Vence hoje)", cor: "text-atencao-texto" },
  A_VENCER: { rotulo: "Em aberto (A vencer)" }, PAGO: { rotulo: "Pagos", cor: "text-success-600" }, TOTAL: { rotulo: "Total" },
};
const linhaTotal = (chave: string, s: { v: number; q: number }): LinhaTotal => ({ chave, ...ROTULO_TOTAL[chave], v: s.v, q: s.q });
