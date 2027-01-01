"use client";

import { useCallback, useMemo, useState } from "react";
import { baixarPeloLink } from "@/lib/baixar-cliente";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { BarChart3, ChevronDown, Download, FileSpreadsheet, FileText, FileUp, Pencil, Printer, Trash2, X } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { DICA_COLUNA_ORIGEM, DICA_COLUNA_RESUMO } from "@/lib/financeiro/lista-pagar";
import {
  contaDaLinhaCompetencia, ROTULO_ORIGEM_COMPETENCIA, ORIGENS_COMPETENCIA, somaCompetencia,
  type LinhaCompetencia, type OrdemCompetencia, type TotaisCompetencia,
} from "@/lib/financeiro/competencia";
import type { ParteEditarLote } from "@/lib/financeiro/editar-lote";
import { dicaDaParte } from "@/lib/financeiro/rateio-parte";
import { etiquetaDoRateio } from "@/lib/financeiro/rateio-filtro";
import { nomesDeCentros, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { hrefImportarReceitas } from "@/lib/importacao/receitas";
import { ROTULO_RELACAO_MENU, URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { hrefRelacaoDaTela } from "@/lib/financeiro/relacao-contas";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { BarraFiltros, FiltroBusca, inputFiltro, textoEtiqueta } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { AcoesComBotao, MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { MenuTopoCelular } from "@/components/ui/menu-topo-celular";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Modal } from "@/components/ui/modal";
import { ResumoLancamento } from "@/components/financeiro/resumo-lancamento";
import { MenuNovoLancamento } from "@/components/financeiro/menu-novo-lancamento";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { EditarEmLote } from "@/components/financeiro/editar-lote";
import { ExcluirLancamento, type ItemExclusao } from "@/components/financeiro/excluir-lancamento";
import { DetalheContaReceber } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { DetalheContaPagar } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";
import { PARAM_DESPESA, PARAM_DETALHE } from "@/lib/financeiro/detalhe-lancamento";
import { depoisDoVoltar } from "@/components/financeiro/detalhe/depois-do-voltar";
import { SemResultado } from "@/components/ui/sem-dado";
import { opcoesDeCentros } from "@/lib/financeiro/centros-custo";

/** Uma linha da competência já pronta para a tela */
export type LinhaCompetenciaTela = Omit<LinhaCompetencia, "contaId">;

export interface FiltrosCompetenciaTela { q: string; categoria: string; centro: string; pessoa: string; origem: string; card?: string }

interface Opcao { id: string; nome: string; ativo: boolean; codigo?: string | null }

export interface CompetenciaViewProps {
  linhas: LinhaCompetenciaTela[];
  totais: TotaisCompetencia;
  periodo: PeriodoTela;
  filtros: FiltrosCompetenciaTela;
  categorias: CategoriaFinanceiraOpcao[];
  centros: Opcao[];
  pessoas: string[];
  total: number; pagina: number; porPagina: number;
  ordem: OrdemCompetencia; dir: "asc" | "desc";
  podeReceber: boolean;
  podeVerPagar: boolean;
  contasTransferencia: ContaTransferencia[];
  hoje: string;
}

/** Sem link (a linha "Folha de pagamento" de quem não tem a permissão), a linha não abre */
const podeAbrir = (l: Pick<LinhaCompetenciaTela, "tipo" | "href">, p: Pick<CompetenciaViewProps, "podeReceber" | "podeVerPagar">) =>
  !!l.href && (l.tipo === "ENTRADA" ? p.podeReceber : p.podeVerPagar);

/** A seleção é da página, como nas listas */
export function CompetenciaView(p: CompetenciaViewProps) {
  const ids = useMemo(() => p.linhas.map((l) => l.id), [p.linhas]);
  return <SelecaoLinhasProvider idsPagina={ids}><CompetenciaTela {...p} /></SelecaoLinhasProvider>;
}

function CompetenciaTela(p: CompetenciaViewProps) {
  const { linhas, totais, periodo, filtros, categorias, centros, total, pagina, porPagina } = p;
  const router = useRouter();
  // O perfil somente leitura (Contador) consulta: sem Importar, Editar e Excluir (a seleção fica: ela soma)
  const { somenteLeitura } = usePermissoes();
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "competencia", qAtual: filtros.q });
  const [transferencia, setTransferencia] = useState<string | null>(null);
  const novaTransferencia = useCallback(() => setTransferencia("nova"), []);
  const { selecionados, limpar , ativa: comSelecao } = useSelecaoLinhas();
  const marcadas = useMemo(() => linhas.filter((l) => selecionados.has(l.id)), [linhas, selecionados]);
  const [exclusao, setExclusao] = useState<ItemExclusao[] | null>(null);
  const [edicao, setEdicao] = useState<ParteEditarLote[] | null>(null);
  const faixa = periodo.dias?.de && periodo.dias?.ate ? `${formatarData(periodo.dias.de)} a ${formatarData(periodo.dias.ate)}` : periodo.rotulo;

  const query = () => (typeof window === "undefined" ? "" : window.location.search);
  const exportar = () => { baixarPeloLink(`/api/financeiro/competencia/exportar${query()}`); };
  const imprimir = () => { window.open(`/financeiro/competencia/imprimir${query()}`, "_blank", "noopener"); };
  const ordenar = (k: string) => navegar({ ordenar: k === "competencia" ? null : k, dir: k === p.ordem && p.dir === "asc" ? "desc" : null });

  /** As contas da linha, para o Editar em lote: a linha "3x" é o lançamento inteiro e vale todas as parcelas dela */
  const contasDaLinha = (l: LinhaCompetenciaTela): ItemExclusao[] => {
    // O encargo da baixa (juros, desconto, tarifa) não se exclui: sai com o estorno da baixa, no detalhe da conta
    const c = l.encargo ? null : contaDaLinhaCompetencia(l.id);
    if (!c || !podeAbrir(l, p)) return [];
    return l.parcelas?.length ? l.parcelas.map((x) => ({ lista: c.lista, ...x })) : [{ ...c, numero: l.numero }];
  };
  /** O que o Excluir tira: um lançamento por linha (o parcelado sai com as parcelas); as linhas da mesma conta valem uma */
  const itensExclusao = (ls: LinhaCompetenciaTela[]): ItemExclusao[] => [...new Map(ls.filter((l) => contasDaLinha(l).length)
    .map((l) => { const c = contaDaLinhaCompetencia(l.id)!; return [`${c.lista}:${c.id}`, { ...c, numero: l.numero }] as const; })).values()];
  // O painel comum "Detalhes da receita" (docs/financeiro/detalhe-do-lancamento.md) por cima da lista, no endereço
  // (?conta=ID); a despesa, o painel comum "Detalhes da despesa" (?despesa=ID)
  const { id: detalheId, abrir: abrirDetalhe, fechar: fecharDetalhe, painel, abrirPainel, fecharPainel } = useDetalheNaUrl({ param: PARAM_DETALHE });
  const despesa = useDetalheNaUrl({ param: PARAM_DESPESA });
  const contaNoPainel = (l: LinhaCompetenciaTela) => (podeAbrir(l, p) ? contaDaLinhaCompetencia(l.id) : null);
  const abrirLinha = (l: LinhaCompetenciaTela) => {
    const c = contaNoPainel(l);
    if (!c) router.push(l.href);
    else if (c.lista === "receber") abrirDetalhe(c.id);
    else despesa.abrir(c.id);
  };
  /** Editar lançamento: o detalhe e, por cima, o Editar (Voltar cai no detalhe, que diz por que a conta não se edita) */
  const editarLinha = (l: LinhaCompetenciaTela) => {
    const c = contaNoPainel(l);
    if (!c) router.push(l.href);
    else if (c.lista === "receber") { abrirDetalhe(c.id); abrirPainel("editar"); }
    else { despesa.abrir(c.id); despesa.abrirPainel("editar"); }
  };
  const valorCls = (l: LinhaCompetenciaTela) => (l.tipo === "SAIDA" ? "text-atrasado" : "text-ink");
  const valorTexto = (l: LinhaCompetenciaTela) => (l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor);

  const Acoes = ({ l }: { l: LinhaCompetenciaTela }) => {
    const itens = itensExclusao([l]);
    if (!itens.length || somenteLeitura) return null;
    return (
      <MenuAcoes rotulo="Ações do lançamento" largura="min-w-56">
        {(fechar) => (
          <>
            <ItemMenu id="editar-lancamento" icone={Pencil} onClick={() => { fechar(); editarLinha(l); }}>Editar lançamento</ItemMenu>
            <ItemMenu id="excluir-lancamento" icone={Trash2} perigo onClick={() => { fechar(); setExclusao(itens); }}>Excluir lançamento</ItemMenu>
          </>
        )}
      </MenuAcoes>
    );
  };
  const Resumo = ({ l }: { l: LinhaCompetenciaTela }) => (
    <ResumoLancamento repete={l.repeticao} descricao={l.descricao} conta={l} categorias={categorias} nome={l.nome} etiqueta={etiquetaDoRateio(l) ?? (l.categoriaId?.startsWith("encargo:") ? l.categoria ?? undefined : undefined)}
      extra={l.origemFrivo && <LinkSePode prefetch={false} href={l.origemFrivo.href} className="shrink-0 text-primary-600 hover:underline pointer-events-auto" data-origem-frivo>{l.origemFrivo.rotulo}</LinkSePode>} />
  );
  const Condicao = ({ l }: { l: LinhaCompetenciaTela }) => (
    <span className="inline-flex items-center gap-1 tabular-nums text-ink-muted" data-condicao>
      {l.condicao}
    </span>
  );

  const comFiltro = !!(filtros.q || filtros.categoria || filtros.centro || filtros.pessoa || filtros.origem || filtros.card);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  // A barra da seleção no topo da tabela, sempre à vista (como no Conta Azul): a contagem, o Editar e o Excluir lançamento(s),
  // apagados sem nada que se possa editar ou excluir. No celular a barra flutua embaixo, só com algo marcado
  const excluirMarcadas = () => setExclusao(itensExclusao(marcadas));
  // O Editar em lote das listas, com as receitas e as despesas marcadas. As linhas da mesma conta (rateio, perda,
  // renegociação) valem uma, e a linha "3x" vale todas as parcelas; com uma conta só, abre o Editar dela, como nas listas
  const semLote = !marcadas.some((l) => contasDaLinha(l).length);
  const editarMarcadas = () => {
    const contas = new Map(marcadas.flatMap((l) => contasDaLinha(l).map((i) => [`${i.lista}:${i.id}`, { ...i, linha: l }] as const)));
    if (contas.size === 1) return editarLinha([...contas.values()][0].linha);
    const partes = (["receber", "pagar"] as const).map((tipo) => ({ tipo, contas: [...contas.values()].filter((c) => c.lista === tipo).map(({ id, numero }) => ({ id, numero })) }));
    setEdicao(partes.filter((x) => x.contas.length));
  };
  const aEditar = edicao?.reduce((s, x) => s + x.contas.length, 0) ?? 0;
  const barraSelecao = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" data-barra-selecao>
      <span className="text-ink whitespace-nowrap" data-barra-contagem>
        {marcadas.length} {marcadas.length === 1 ? "registro selecionado" : "registros selecionados"}
      </span>
      {!somenteLeitura && (
        <button type="button" onClick={editarMarcadas} disabled={semLote} data-editar-selecionados
          className="font-semibold text-acento hover:underline disabled:text-ink-subtle disabled:no-underline disabled:cursor-not-allowed">
          Editar lançamento(s)
        </button>
      )}
      {!somenteLeitura && (
        <button type="button" onClick={excluirMarcadas} disabled={semLote} data-excluir-selecionados
          className="font-semibold text-acento hover:underline disabled:text-ink-subtle disabled:no-underline disabled:cursor-not-allowed">
          Excluir lançamento(s)
        </button>
      )}
      {marcadas.length > 0 && <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>}
    </div>
  );
  // A faixa de resumo comum (components/listagem/faixa-resumo), como no Conta Azul: Receitas e Despesas filtram a lista
  const itensFaixa: ItemFaixa[] = [
    { id: "RECEITAS", rotulo: "Receitas (R$)", cor: "text-ok-texto", v: totais.receitas.v, q: totais.receitas.q },
    { id: "DESPESAS", rotulo: "Despesas (R$)", cor: "text-atrasado-texto", v: totais.despesas.v, q: totais.despesas.q },
    { id: "TOTAL", rotulo: "Total do período (R$)", cor: "text-acento", v: totais.total.v, q: totais.total.q,
      dica: "Receitas menos despesas com competência no período. Com busca ou filtro, só os lançamentos filtrados." },
  ];
  const card = filtros.card || "TOTAL";

  return (
    <div className="space-y-3" data-lista-competencia>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className="page-title">Competência</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2" data-topo-botoes>
          <MenuNovoLancamento podeReceber={p.podeReceber} onTransferencia={novaTransferencia} />
          {/* Celular: o Nova à vista e o resto no ⋮, como no Extrato (eram cinco botões em duas linhas) */}
          <MenuTopoCelular>
            {(f) => (
              <>
                <ItemMenu id="relacao" icone={FileText} href={hrefRelacaoDaTela({ filtro: "competencia", periodo })} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                {(p.podeReceber || p.podeVerPagar) && !somenteLeitura && <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={hrefImportarReceitas("competencia")}>Importar por planilha</ItemMenu>}
                <ItemMenu id="exportar" icone={Download} onClick={() => { f(); exportar(); }}>Exportar</ItemMenu>
                <ItemMenu id="imprimir" icone={Printer} onClick={() => { f(); imprimir(); }}>Imprimir</ItemMenu>
              </>
            )}
          </MenuTopoCelular>
          <div className="hidden md:contents" data-botoes-topo>
          <MenuAcoes rotulo="Relatórios" semIcones largura="min-w-56" dadosGatilho={{ "data-relatorios": "menu" }} classeGatilho={botao}
            gatilho={<><BarChart3 className="w-4 h-4" /> Relatórios <ChevronDown className="w-4 h-4" /></>}>
            {/* Os dois da Visão de competência do Conta Azul (print de 11/12): a relação (a tela dela, pela competência, no
                mês da tela, com os dois lados) e a página dos relatórios */}
            {(f) => (
              <>
                <ItemMenu id="relacao" icone={FileText} href={hrefRelacaoDaTela({ filtro: "competencia", periodo })} onClick={f}>{ROTULO_RELACAO_MENU}</ItemMenu>
                <ItemMenu id="relatorios-financeiros" icone={BarChart3} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
              </>
            )}
          </MenuAcoes>
          {/* Importar ▾ entre Relatórios e Exportar, como na Visão de competência do Conta Azul: o mesmo do Extrato */}
          {(p.podeReceber || p.podeVerPagar) && !somenteLeitura && (
            <MenuAcoes rotulo="Importar" semIcones largura="min-w-60" dadosGatilho={{ "data-importar": "menu" }} classeGatilho={botao}
              gatilho={<><FileUp className="w-4 h-4" /> Importar <ChevronDown className="w-4 h-4" /></>}>
              {() => <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={hrefImportarReceitas("competencia")}>Por planilha manualmente</ItemMenu>}
            </MenuAcoes>
          )}
          <button type="button" onClick={exportar} className={botao} data-exportar-competencia><Download className="w-4 h-4" /> Exportar</button>
          <button type="button" onClick={imprimir} className={botao} data-imprimir-competencia><Printer className="w-4 h-4" /> Imprimir</button>
          </div>
        </div>
      </div>

      <PainelDaLista>
      <BarraFiltros enxuta
        periodo={<BarraPeriodo rotulo="Competência" periodo={periodo} navegar={navegar} />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        navegar={navegar}
        filtros={[
          { id: "categoria", label: "Categoria", params: ["categoria"], etiqueta: () => textoEtiqueta("Categoria", categorias.find((x) => x.id === filtros.categoria)?.nome), render: () => (
            <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
              opcoes={categorias.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativa)` }))} />
          ) },
          { id: "centro", label: "Centro de custo", params: ["centro"], etiqueta: () => textoEtiqueta("Centro de custo", nomesDeCentros(filtros.centro, centros)), render: () => (
            <FiltroBusca param="centro" rotulo="Centro de custo" valor={filtros.centro} onChange={(v) => navegar({ centro: v || null })}
              opcoes={opcoesDeCentros(centros)} />
          ) },
          { id: "pessoa", label: "Cliente/Fornecedor", params: ["pessoa"], etiqueta: () => textoEtiqueta("Cliente/Fornecedor", filtros.pessoa), render: () => (
            <FiltroBusca param="pessoa" rotulo="Cliente/Fornecedor" valor={filtros.pessoa} onChange={(v) => navegar({ pessoa: v || null })}
              opcoes={p.pessoas.map((x) => ({ value: x, label: x }))} />
          ) },
          { id: "origem", label: "Origem do lançamento", params: ["origem"], etiqueta: () => textoEtiqueta("Origem do lançamento", ROTULO_ORIGEM_COMPETENCIA[filtros.origem as keyof typeof ROTULO_ORIGEM_COMPETENCIA]), render: () => (
            <select value={filtros.origem} onChange={(e) => navegar({ origem: e.target.value || null })} className={inputFiltro(filtros.origem)} data-filtro="origem" aria-label="Origem do lançamento">
              <option value="">Todas</option>
              {ORIGENS_COMPETENCIA.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_COMPETENCIA[o]}</option>)}
            </select>
          ) },
        ]}
      />

      <FaixaResumo itens={itensFaixa} ativo={card || "TOTAL"} unidade={["lançamento", "lançamentos"]}
        onEscolher={(k) => navegar({ card: k === "TOTAL" || card === k ? null : k })} />

      <div className="card overflow-hidden">
        {linhas.length === 0 ? (
          comFiltro ? <SemResultado periodo frase="Nenhum lançamento com estes filtros." /> : <SemResultado periodo frase="Nenhum lançamento no período." />
        ) : (
          <TabelaPro
            tela="competencia" colunasNoCabecalho
            atributos={{ "data-tabela-competencia": true }}
            ordenacao={{ ativa: p.ordem, dir: p.dir, onOrdenar: ordenar }}
            barra={comSelecao ? barraSelecao : null}
            colunas={[
              // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
              ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }] : []),
              { id: "competencia", titulo: "Competência", largura: 124, obrigatoria: true, ordenar: "competencia" },
              // Sem espaço (zoom de 125% com o menu fixo), depois de as colunas encolherem: sai a Origem (o filtro dela continua)
              { id: "origem", titulo: "Origem do lançamento", largura: 200, ordenar: "origem", saiSemEspaco: 1, dica: DICA_COLUNA_ORIGEM, dicaVisivel: true },
              { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true, dica: DICA_COLUNA_RESUMO, dicaVisivel: true },
              { id: "condicao", titulo: "Cond. pagto", largura: 96, dica: "1x na conta avulsa; no lançamento parcelado, o número de parcelas." },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true, ordenar: "valor" },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, grudada: true, largura: 96, alinhar: "direita" },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-competencia>
                {linhas.map((l) => {
                  const corpo = (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                        <span className="tabular-nums">{formatarData(l.dia)}</span>
                        <span data-origem={l.origem}>{ROTULO_ORIGEM_COMPETENCIA[l.origem]}</span>
                      </div>
                      <Resumo l={l} />
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <Condicao l={l} />
                        <span className={cn("font-semibold tabular-nums", valorCls(l))} data-valor title={dicaDaParte(l.valorCheio, l.valorCheio)}>{valorTexto(l)}</span>
                      </div>
                    </>
                  );
                  // O cartão abre o lançamento por um link que cobre o cartão inteiro (por baixo do conteúdo), e não por
                  // um <a> em volta: o link da origem (contrato, OS…) fica dentro do conteúdo, e <a> dentro de <a> não
                  // vale no HTML (o navegador desmonta e o React acusa erro de hidratação). O conteúdo deixa o toque
                  // passar para o link de baixo; só o link da origem pega o toque.
                  const abre = podeAbrir(l, p);
                  return (
                    <li key={l.id} data-cartao-linha={l.id} className={cn("relative flex items-start", selecionados.has(l.id) && "bg-primary-50")}>
                      {abre && <Link prefetch={false} href={l.href} aria-label={`Abrir ${l.descricao}`} data-abrir-cartao
                        className="absolute inset-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
                        onClick={contaNoPainel(l) ? (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); abrirLinha(l); } : undefined} />}
                      <div className="relative pl-4 pt-3.5 w-8 shrink-0"><CheckboxSelecao id={l.id} rotulo={l.numero || l.descricao} /></div>
                      <div className={cn("relative flex-1 min-w-0 pl-2 py-3 space-y-1", abre ? "pr-1 pointer-events-none" : "pr-4")}>{corpo}</div>
                      {abre && <div className="relative px-1 py-2"><Acoes l={l} /></div>}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: podeAbrir(l, p) ? l.href : undefined,
              aoAbrir: contaNoPainel(l) ? () => abrirLinha(l) : undefined,
              atributos: { "data-linha-competencia": l.id },
              classe: selecionados.has(l.id) ? "bg-primary-50" : undefined,
              celulas: {
                sel: <CheckboxSelecao id={l.id} rotulo={l.numero || l.descricao} />,
                competencia: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(l.dia)}</span>,
                origem: <span className={PLANILHA.apagado} data-origem={l.origem}>{ROTULO_ORIGEM_COMPETENCIA[l.origem]}</span>,
                resumo: <Resumo l={l} />,
                condicao: <Condicao l={l} />,
                valor: <span className={cn(PLANILHA.numero, "font-semibold", valorCls(l))} data-valor title={dicaDaParte(l.valorCheio, l.valorCheio)}>{valorTexto(l)}</span>,
                acoes: <AcoesComBotao><Acoes l={l} /></AcoesComBotao>,
              },
            }))}
          />
        )}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 space-y-3">
          <div className="flex items-end justify-between gap-3 flex-wrap" data-totais-periodo>
            <div>
              <p className="text-sm font-semibold text-ink">Totais do período</p>
              <p className="text-xs text-ink-muted">{faixa}</p>
            </div>
            <div className="flex items-end gap-6 text-right">
              <p>
                <span className="block text-xs text-ink-muted">Lançamentos selecionados (R$)</span>
                <strong className="text-ink tabular-nums" data-total-selecionados>{formatarMoeda(somaCompetencia(marcadas))}</strong>
              </p>
              <p>
                <span className="block text-xs text-ink-muted">Valor total do período (R$)</span>
                <strong className="text-ink tabular-nums" data-total-periodo>{formatarMoeda(totais.total.v)}</strong>
              </p>
            </div>
          </div>
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="lançamentos" />
        </div>
      </div>
      </PainelDaLista>

      {marcadas.length > 0 && <div className="h-24 md:hidden" aria-hidden data-espaco-barra />}
      {marcadas.length > 0 && (
        <div className="md:hidden fixed inset-x-0 bottom-16 z-30 flex justify-center px-4 pointer-events-none" data-barra-selecao-celular>
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-white shadow-card-hover px-4 py-3 max-w-full">
            <span className="text-sm text-ink" data-barra-contagem>
              <strong>{marcadas.length}</strong> {marcadas.length === 1 ? "registro selecionado" : "registros selecionados"}
            </span>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink px-2 py-1.5" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>
              {!somenteLeitura && (
                <button type="button" onClick={editarMarcadas} disabled={semLote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-ink border border-surface-border hover:bg-surface-alt disabled:opacity-50" data-editar-selecionados-celular>
                  <Pencil className="w-4 h-4" /> Editar lançamento(s)
                </button>
              )}
              {!somenteLeitura && (
                <button type="button" onClick={excluirMarcadas}
                  disabled={semLote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-atrasado border border-atrasado/30 hover:bg-atrasado-claro disabled:opacity-50" data-excluir-selecionados-celular>
                  <Trash2 className="w-4 h-4" /> Excluir lançamento(s)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <DetalheContaReceber id={detalheId} onFechar={fecharDetalhe} onAbrirConta={abrirDetalhe} categorias={categorias}
        painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} fundo="[data-lista-competencia]" onAlterada={() => depoisDoVoltar(() => router.refresh())} />
      <DetalheContaPagar id={despesa.id} onFechar={despesa.fechar} onAbrirConta={despesa.abrir}
        painel={despesa.painel} onAbrirPainel={despesa.abrirPainel} onFecharPainel={despesa.fecharPainel} fundo="[data-lista-competencia]" onAlterada={() => depoisDoVoltar(() => router.refresh())} />

      <Modal aberto={!!exclusao?.length} onFechar={() => setExclusao(null)} titulo={exclusao && exclusao.length > 1 ? "Excluir lançamentos" : "Excluir lançamento"}>
        {exclusao && <ExcluirLancamento itens={exclusao} onFechar={(feito) => { setExclusao(null); if (feito) { limpar(); router.refresh(); } }} />}
      </Modal>

      <Modal aberto={!!edicao} onFechar={() => setEdicao(null)} titulo={`Editar ${aEditar} lançamentos`} folha>
        {edicao && <EditarEmLote partes={edicao} onFechar={(mudou) => { setEdicao(null); if (mudou) { limpar(); router.refresh(); } }} />}
      </Modal>

      <TransferenciaGaveta aberto={!!transferencia} onFechar={() => setTransferencia(null)} editarId={transferencia === "nova" ? null : transferencia}
        contas={p.contasTransferencia} hoje={p.hoje} />
    </div>
  );
}
