"use client";

import { useCallback, useMemo, useState } from "react";
import { baixarPeloLink } from "@/lib/baixar-cliente";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Check, ChevronDown, Copy, Download, Eye, FileSpreadsheet, FileText, FileUp, Link2, Paperclip, Pencil, Printer, Trash2, Unlink, X } from "lucide-react";
import { cn, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { DICA_COLUNA_ORIGEM, DICA_COLUNA_RESUMO } from "@/lib/financeiro/lista-pagar";
import { LINHA_VENCIDA, CARTAO_VENCIDO, Vencimento } from "@/components/financeiro/linha-conta";
import { situacaoNaTela, statusVisualPagar, statusVisualReceber } from "@/lib/financeiro-status";
import {
  etiquetaDaLinha, ORIGENS_EXTRATO, pessoaDaLinha, ROTULO_AGENDAMENTO_EXTRATO, ROTULO_ORIGEM_EXTRATO, ROTULO_RECORRENCIA_EXTRATO, ROTULO_SITUACAO_EXTRATO,
  ROTULO_TIPO_EXTRATO, tipoDaLinha, type CardExtrato, type LinhaExtrato, type SituacaoExtrato, type TotaisExtrato,
  valorNaLista,
} from "@/lib/financeiro/extrato";
import { nomesDeCategorias, nomesDeCentros, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { dicaDaParte } from "@/lib/financeiro/rateio-parte";
import { categoriasDaLinha, centrosDaLinha, etiquetaDoRateio } from "@/lib/financeiro/rateio-filtro";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FaixaResumo } from "@/components/listagem/faixa-resumo";
import { BarraFiltros, comOValorAtual, FiltroBusca, FiltroTextoUrl, inputFiltro, textoEtiqueta, textoIntervalo, type FiltroDef } from "@/components/listagem/barra-filtros";
import { InputData } from "@/components/ui/input-data";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { AcoesComBotao, MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { transferenciaDaLinha } from "@/lib/financeiro/transferencias";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { ResumoLancamento } from "@/components/financeiro/resumo-lancamento";
import { MenuNovoLancamento } from "@/components/financeiro/menu-novo-lancamento";
import { ExtratoLote } from "@/components/financeiro/extrato-lote";
import { hrefFluxoMensal } from "@/lib/financeiro/fluxo-mensal";
import { hrefImportarReceitas } from "@/lib/importacao/receitas";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Modal } from "@/components/ui/modal";
import { ExcluirLancamento, type ItemExclusao } from "@/components/financeiro/excluir-lancamento";
import { DesfazerConciliacao } from "@/components/financeiro/conciliacao/desfazer-conciliacao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import { ACOES_DE_LEITURA, acoesDaLinha, contaDaLinha, enderecosDaLinha, linhaSelecionavel, motivoNaoExclui } from "@/lib/financeiro/extrato-acoes";
import { EditarLancamentoConciliado, type LancamentoConciliado } from "@/components/financeiro/editar-lancamento-conciliado";
import { SITUACOES_CONCILIACAO } from "@/lib/financeiro/conciliacao";
import { DetalheContaReceber } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { DetalheContaPagar } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";
import { PARAM_DESPESA, PARAM_DETALHE } from "@/lib/financeiro/detalhe-lancamento";
import { depoisDoVoltar } from "@/components/financeiro/detalhe/depois-do-voltar";
import { SemResultado } from "@/components/ui/sem-dado";
import { MovimentacoesPorDia } from "@/components/financeiro/conciliacao/movimentacoes-por-dia";
import type { CartaoDia } from "@/lib/financeiro/movimentacoes-dia";
import { opcoesDeCentros } from "@/lib/financeiro/centros-custo";

/** Uma linha do extrato já pronta para a tela (sem o que a tela não usa) */
export type LinhaExtratoTela = Pick<LinhaExtrato,
  "id" | "origem" | "tipo" | "dia" | "valor" | "saldo" | "realizada" | "situacao" | "numero" | "descricao" | "nome" | "parcela"
  | "href" | "categoriaId" | "categoria" | "centroCustoId" | "contaId" | "conciliada" | "comprovante" | "contaBancariaId" | "lancamento"> & {
  /** Obrigatório de propósito: sem ele a conta rateada mostraria só a primeira categoria */
  rateio: LinhaExtrato["rateio"];
  /** Obrigatório pelo mesmo motivo: sem ele a linha filtrada mostraria o valor cheio, e o total, a parte */
  parte: LinhaExtrato["parte"];
  /** Conta em aberto cujo dia da linha é a data de previsão: o vencimento ("AAAA-MM-DD"), quando é outro */
  vencimento?: string;
};

export interface FiltrosExtratoTela {
  q: string; card: string; categoria: string; centro: string; pessoa: string; situacao: string; tipo: string; conciliacao?: string;
  /** Baixa (de / até), Valor em aberto e Valor pago/recebido (de / até): lib/financeiro/extrato (PARAMS_FAIXA_EXTRATO) */
  baixaDe?: string; baixaAte?: string; abertoMin?: string; abertoMax?: string; pagoMin?: string; pagoMax?: string;
  /** Os que olham a conta da linha (PARAMS_LANCAMENTO_EXTRATO): forma, origem, previsão, recorrência, agendamento, cadastro */
  forma?: string; origem?: string; prevDe?: string; prevAte?: string; recorrencia?: string; agendamento?: string; cadDe?: string; cadAte?: string; vencOrigDe?: string; vencOrigAte?: string;
}

interface Opcao { id: string; nome: string; ativo: boolean; codigo?: string | null }

export interface ExtratoViewProps {
  linhas: LinhaExtratoTela[];
  totais: TotaisExtrato;
  periodo: PeriodoTela;
  filtros: FiltrosExtratoTela;
  /** As contas ativas (o seletor) e as escolhidas (ids e "branco") */
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  categorias: CategoriaFinanceiraOpcao[];
  centros: Opcao[];
  /** Clientes e fornecedores das linhas do período */
  pessoas: string[];
  total: number; pagina: number; porPagina: number;
  ordem: "asc" | "desc";
  /** Nova receita (Contas a receber) e abrir a receita na lista dela */
  podeReceber: boolean;
  /** Abrir a despesa (Contas a pagar) */
  podeVerPagar: boolean;
  /** Todas as contas da empresa, com o saldo de hoje (a gaveta da transferência) */
  contasTransferencia: ContaTransferencia[];
  /** "AAAA-MM-DD" (Brasília) */
  hoje: string;
  /**
   * A aba Movimentações do detalhe da conta (Parte 6): o mesmo extrato, travado nesta conta. O título, o período e o
   * filtro de conta ficam no topo do detalhe
   */
  contaTravada?: {
    id: string;
    /** Por dia, como no Conta Azul (o Frivo e o banco lado a lado), ou a Lista de sempre, com as ações em lote */
    ver?: "dias" | "lista";
    /** Os cartões de cada dia (só com `ver` = dias) */
    dias?: CartaoDia<LinhaExtratoTela>[];
    /** Já importou extrato: há o lado do banco */
    comBanco?: boolean;
    hrefPendentes?: string | null;
  };
}

/** O lançamento vencido: a mesma regra das listas de receber e pagar */
const vencida = (l: Pick<LinhaExtratoTela, "dia" | "vencimento">) => statusVisualPagar("PENDENTE", l.vencimento ?? l.dia);
/** O dia da linha; na conta com data de previsão, também o vencimento; na vencida, há quantos dias, como nas listas */
function DiaDaLinha({ l }: { l: Pick<LinhaExtratoTela, "dia" | "vencimento" | "situacao"> }) {
  const previsto = !!l.vencimento && l.vencimento !== l.dia;
  const dia = l.situacao === "VENCIDO" ? <Vencimento data={l.dia} sv={vencida(l)} /> : formatarData(l.dia);
  if (!previsto) return <>{dia}</>;
  return <span title="Data de previsão" data-dia-previsto>{dia}<span className="block text-[11px] leading-tight" data-vencimento-linha>Vencimento {formatarData(l.vencimento)}</span></span>;
}

/** Selo e cor da situação (as cores das listas de receber e pagar) */
function selo(l: Pick<LinhaExtratoTela, "situacao" | "dia" | "tipo" | "vencimento">) {
  if (l.situacao === "SALDO_INICIAL") return null;
  if (l.situacao === "RECEBIDO") return statusVisualReceber("RECEBIDO", null);
  if (l.situacao === "PAGO") return statusVisualPagar("PAGO_TOTAL", null);
  if (l.situacao === "VENCIDO") return situacaoNaTela(vencida(l));
  if (l.situacao === "TRANSFERIDO") return { label: ROTULO_SITUACAO_EXTRATO.TRANSFERIDO, classe: "bg-acento-claro text-acento" };
  return { label: ROTULO_SITUACAO_EXTRATO.EM_ABERTO, classe: "bg-atencao-claro text-atencao-texto" };
}

/** As situações do filtro (sem o saldo inicial, que não é lançamento) */
const SITUACOES = (Object.keys(ROTULO_SITUACAO_EXTRATO) as SituacaoExtrato[]).filter((v) => v !== "SALDO_INICIAL").map((v) => ({ v, l: ROTULO_SITUACAO_EXTRATO[v] }));

/** A faixa de resumo comum (components/listagem/faixa-resumo), como no Conta Azul: o rótulo em "(R$)" e o valor na cor */
const CARDS: { key: CardExtrato | "TOTAL"; rotulo: string; cor: string }[] = [
  { key: "RECEITAS_ABERTO", rotulo: "Receitas em aberto (R$)", cor: "text-ok-texto" },
  { key: "RECEITAS_REALIZADAS", rotulo: "Receitas realizadas (R$)", cor: "text-ok-texto" },
  { key: "DESPESAS_ABERTO", rotulo: "Despesas em aberto (R$)", cor: "text-atrasado-texto" },
  { key: "DESPESAS_REALIZADAS", rotulo: "Despesas realizadas (R$)", cor: "text-atrasado-texto" },
  { key: "TOTAL", rotulo: "Total do período (R$)", cor: "text-acento" },
];

/** A seleção é da página (como nas listas): o saldo inicial não se marca */
export function ExtratoView(p: ExtratoViewProps) {
  // Somente leitura (Contador): sem a seleção, que só serve às ações em lote
  const { somenteLeitura } = usePermissoes();
  const ids = useMemo(() => (somenteLeitura ? [] : p.linhas.filter((l) => linhaSelecionavel(l.id)).map((l) => l.id)), [p.linhas, somenteLeitura]);
  return <SelecaoLinhasProvider idsPagina={ids}><ExtratoTela {...p} /></SelecaoLinhasProvider>;
}

function ExtratoTela(p: ExtratoViewProps) {
  const { linhas, totais, periodo, filtros, categorias, centros, total, pagina, porPagina, ordem } = p;
  const router = useRouter();
  // O perfil somente leitura (Contador) consulta: sem Nova, Importar, seleção em lote e as ações que gravam
  const { pode, somenteLeitura } = usePermissoes();
  const selecionavel = (id: string) => !somenteLeitura && linhaSelecionavel(id);
  // Conciliação PR5: desfazer a conciliação pede Financeiro › Conciliar extrato
  const podeConc = pode("financeiro", "conciliar");
  const travada = p.contaTravada?.id ?? null;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: travada ? "conta-financeira" : "extrato", qAtual: filtros.q });
  const card = filtros.card;
  // A gaveta da transferência: "nova" ou o id da que está sendo editada (null = fechada)
  const [transferencia, setTransferencia] = useState<string | null>(null);
  // O fluxo do ano que está na tela: em janeiro, quem olha dezembro abre o ano de dezembro
  const hrefMensal = hrefFluxoMensal(Number((periodo.dias?.ate ?? p.hoje).slice(0, 4)));
  const faixa = periodo.dias?.de && periodo.dias?.ate ? `${formatarData(periodo.dias.de)} a ${formatarData(periodo.dias.ate)}` : periodo.rotulo;

  const novaTransferencia = useCallback(() => setTransferencia("nova"), []);
  const { selecionados, limpar , ativa: comSelecao } = useSelecaoLinhas();
  const marcadas = useMemo(() => linhas.filter((l) => selecionados.has(l.id)), [linhas, selecionados]);
  const linhasLote = marcadas.map((l) => ({ id: l.id, numero: l.numero, valor: l.valor, contaBancariaId: l.contaBancariaId }));
  const aoConcluirLote = () => { limpar(); router.refresh(); };
  // A barra da seleção no topo da tabela, sempre à vista (como no Conta Azul e no Contas a receber): a contagem e as
  // Ações em lote, apagadas sem nada marcado. No celular a barra flutua embaixo, só com algo marcado
  const barraSelecao = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" data-barra-selecao>
      <span className="text-ink whitespace-nowrap" data-barra-contagem>
        {marcadas.length} {marcadas.length === 1 ? "registro selecionado" : "registros selecionados"}
      </span>
      <ExtratoLote paraBaixo linhas={linhasLote} podeReceber={p.podeReceber} onConcluido={aoConcluirLote} />
      {marcadas.length > 0 && <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>}
    </div>
  );
  const [exclusao, setExclusao] = useState<ItemExclusao | null>(null);
  const [desfazer, setDesfazer] = useState<string | null>(null);
  const [conciliado, setConciliado] = useState<LancamentoConciliado | null>(null);
  // O painel comum "Detalhes da receita" (docs/financeiro/detalhe-do-lancamento.md) por cima do extrato, no endereço
  // (?conta=ID), como no Contas a receber; a despesa, o painel comum "Detalhes da despesa" (?despesa=ID)
  const { id: detalheId, abrir: abrirDetalhe, fechar: fecharDetalhe, painel, abrirPainel, fecharPainel } = useDetalheNaUrl({ param: PARAM_DETALHE });
  const despesa = useDetalheNaUrl({ param: PARAM_DESPESA });

  const query = () => {
    if (typeof window === "undefined") return "";
    if (!travada) return window.location.search;
    const sp = new URLSearchParams(window.location.search);
    sp.delete("contas");
    sp.set("travada", travada);
    return `?${sp.toString()}`;
  };
  const exportar = () => { baixarPeloLink(`/api/financeiro/extrato/exportar${query()}`); };
  const imprimir = () => { window.open(`/financeiro/extrato/imprimir${query()}`, "_blank", "noopener"); };

  const nomeCentro = (id: string | null) => (id ? centros.find((c) => c.id === id)?.nome ?? "" : "");
  const hrefLinha = (l: LinhaExtratoTela) =>
    !l.href ? undefined : l.tipo === "ENTRADA" ? (p.podeReceber ? l.href : undefined) : (p.podeVerPagar ? l.href : undefined);
  const valorCls = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "text-atrasado" : "text-ink");
  const valorTexto = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(valorNaLista(l));
  const saldoCls = (l: LinhaExtratoTela) => (l.realizada ? (l.saldo < 0 ? "text-atrasado" : "text-ink") : "text-ink-subtle");
  const tipoTexto = (l: LinhaExtratoTela) => (l.origem === "SALDO_INICIAL" ? "" : ROTULO_TIPO_EXTRATO[tipoDaLinha(l)]);
  const idTransferencia = (l: LinhaExtratoTela) => (l.origem === "TRANSFERENCIA" ? transferenciaDaLinha(l.id) : null);
  /** A receita ou a despesa por trás da linha, quando quem vê pode abrir a lista dela (o clique abre o painel comum) */
  const contaNoPainel = (l: LinhaExtratoTela) => {
    const c = hrefLinha(l) ? contaDaLinha(l) : null;
    return c && (c.lista === "receber" ? p.podeReceber : p.podeVerPagar) ? c : null;
  };
  const abrirNoPainel = (c: { lista: "receber" | "pagar"; id: string }) => (c.lista === "receber" ? abrirDetalhe(c.id) : despesa.abrir(c.id));
  /** Editar lançamento: o detalhe e, por cima, o Editar (Voltar cai no detalhe, que diz por que a conta não se edita) */
  const editarNoPainel = (c: { lista: "receber" | "pagar"; id: string }) => {
    if (c.lista === "receber") { abrirDetalhe(c.id); abrirPainel("editar"); } else { despesa.abrir(c.id); despesa.abrirPainel("editar"); }
  };

  async function excluirTransferencia(id: string) {
    if (!(await confirmar({ titulo: "Excluir transferência?", mensagem: "Ela sai do saldo das duas contas.", perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return;
    const res = await fetch(`/api/financeiro/transferencias/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a transferência. Tente de novo.", "erro"); return; }
    toast("Transferência excluída.");
    router.refresh();
  }
  // Desfazer conciliação (Parte 7): a janela com as 3 opções do Conta Azul (só desfazer, voltar para em aberto, excluir)
  const desfazerConciliacao = (l: Pick<LinhaExtratoTela, "id">) => setDesfazer(l.id);
  const porDia = p.contaTravada?.ver === "dias" ? p.contaTravada.dias ?? [] : null;
  // As ações da linha, na ordem do Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 1). Transferência:
  // editar e excluir a transferência. Receita e despesa: Editar, Desfazer conciliação, Ver comprovante, Ver detalhes,
  // Clonar e Excluir lançamento, cada uma no fluxo que já existe (lib/financeiro/extrato-acoes)
  const Acoes = ({ l }: { l: LinhaExtratoTela }) => {
    const id = idTransferencia(l);
    if (id) {
      if (somenteLeitura) return null;
      return (
        <MenuAcoes rotulo="Ações da transferência" largura="min-w-56">
          {(fechar) => (
            <>
              <ItemMenu id="editar-transferencia" icone={Pencil} onClick={() => { fechar(); setTransferencia(id); }}>Editar transferência</ItemMenu>
              {l.conciliada && <ItemMenu id="desfazer-conciliacao" icone={Unlink} desabilitado={!podeConc} motivo={podeConc ? null : SEM_PERMISSAO_CONCILIAR} onClick={() => { fechar(); desfazerConciliacao(l); }}>Desfazer conciliação</ItemMenu>}
              <ItemMenu id="excluir-transferencia" icone={Trash2} perigo onClick={() => { fechar(); void excluirTransferencia(id); }}>Excluir transferência</ItemMenu>
            </>
          )}
        </MenuAcoes>
      );
    }
    const acoes = acoesDaLinha(l.id, { receber: p.podeReceber, pagar: p.podeVerPagar }, l)
      .filter((a) => !somenteLeitura || ACOES_DE_LEITURA.includes(a));
    const conta = contaDaLinha(l);
    if (!acoes.length || !conta) {
      if (!l.conciliada || somenteLeitura) return null;
      return (
        <MenuAcoes rotulo="Ações do lançamento" largura="min-w-56">
          {(fechar) => <ItemMenu id="desfazer-conciliacao" icone={Unlink} desabilitado={!podeConc} motivo={podeConc ? null : SEM_PERMISSAO_CONCILIAR} onClick={() => { fechar(); desfazerConciliacao(l); }}>Desfazer conciliação</ItemMenu>}
        </MenuAcoes>
      );
    }
    const end = enderecosDaLinha(conta, l.id);
    // Conciliada: Editar pagamento (ou recebimento) em tela cheia, com o aviso, o Desfazer a conciliação e só a descrição e
    // os anexos livres (como no Conta Azul)
    // A receita e a despesa abrem o painel comum por cima do extrato: Ver detalhes, o detalhe; Editar, o Editar empilhado
    const editar = () => (l.conciliada
      ? setConciliado({ lista: conta.lista, id: conta.id, numero: l.numero, descricao: l.descricao, linhaId: l.id })
      : editarNoPainel(conta));
    return (
      <MenuAcoes rotulo="Ações do lançamento" largura="min-w-60">
        {(fechar) => (
          <>
            {acoes.includes("editar") && <ItemMenu id="editar-lancamento" icone={Pencil} onClick={() => { fechar(); editar(); }}>Editar lançamento</ItemMenu>}
            {acoes.includes("desfazer") && <ItemMenu id="desfazer-conciliacao" icone={Unlink} desabilitado={!podeConc} motivo={podeConc ? null : SEM_PERMISSAO_CONCILIAR} onClick={() => { fechar(); desfazerConciliacao(l); }}>Desfazer conciliação</ItemMenu>}
            {acoes.includes("comprovante") && end.comprovante && <ItemMenu id="ver-comprovante" icone={Paperclip} onClick={() => { fechar(); window.open(end.comprovante!, "_blank", "noopener"); }}>Ver comprovante</ItemMenu>}
            {acoes.includes("detalhes") && <ItemMenu id="ver-detalhes" icone={Eye} onClick={() => { fechar(); abrirNoPainel(conta); }}>Ver detalhes do lançamento</ItemMenu>}
            {acoes.includes("clonar") && <ItemMenu id="clonar-lancamento" icone={Copy} onClick={() => { fechar(); router.push(end.clonar); }}>Clonar lançamento</ItemMenu>}
            {acoes.includes("excluir") && <ItemMenu id="excluir-lancamento" icone={Trash2} perigo desabilitado={!!motivoNaoExclui(l.id, l.conciliada)} motivo={motivoNaoExclui(l.id, l.conciliada)} onClick={() => { fechar(); setExclusao({ ...conta, numero: l.numero }); }}>Excluir lançamento</ItemMenu>}
          </>
        )}
      </MenuAcoes>
    );
  };

  /** O lançamento conciliado que é de outro período (Movimentações por dia): daqui, só dá para desfazer */
  const AcoesDeFora = ({ id }: { id: string }) => (somenteLeitura ? null : (
    <MenuAcoes rotulo="Ações do lançamento" largura="min-w-56">
      {(fechar) => <ItemMenu id="desfazer-conciliacao" icone={Unlink} desabilitado={!podeConc} motivo={podeConc ? null : SEM_PERMISSAO_CONCILIAR} onClick={() => { fechar(); desfazerConciliacao({ id }); }}>Desfazer conciliação</ItemMenu>}
    </MenuAcoes>
  ));
  const aoAbrirLinha = (l: LinhaExtratoTela) => {
    const idT = idTransferencia(l), noPainel = contaNoPainel(l);
    return idT ? (somenteLeitura ? undefined : () => setTransferencia(idT)) : noPainel ? () => abrirNoPainel(noPainel) : undefined;
  };

  const Situacao = ({ l }: { l: LinhaExtratoTela }) => {
    const s = selo(l);
    if (!s) return <span className="text-ink-subtle">{ROTULO_SITUACAO_EXTRATO.SALDO_INICIAL}</span>;
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", s.classe)} data-situacao={l.situacao}>
          {s.label}{(l.situacao === "RECEBIDO" || l.situacao === "PAGO") && <Check className="w-3 h-3" aria-hidden data-quitada />}
        </span>
        {l.conciliada && <span title="Conciliado com o extrato do banco" aria-label="Conciliado com o extrato do banco" data-conciliada><Link2 className="w-3.5 h-3.5 text-primary-600" aria-hidden /></span>}
      </span>
    );
  };
  const Resumo = ({ l }: { l: LinhaExtratoTela }) => (
    <ResumoLancamento descricao={l.descricao} parcela={l.parcela} conta={l} categorias={categorias} nome={l.nome}
      etiqueta={etiquetaDaLinha(l) ?? etiquetaDoRateio(l)} />
  );

  const comFiltro = Object.values(filtros).some((v) => !!v);
  // De / até de uma data (Baixa, Data de cadastro, Previsão) e de um valor (Valor em aberto, Valor pago/recebido),
  // cada ponta no seu parâmetro
  const sel = (k: keyof FiltrosExtratoTela) => ({
    value: filtros[k] ?? "", onChange: (e: React.ChangeEvent<HTMLSelectElement>) => navegar({ [k]: e.target.value || null }),
    className: inputFiltro(filtros[k]), "data-filtro": k,
  });
  const datas = (de: "baixaDe" | "cadDe" | "prevDe" | "vencOrigDe", ate: "baixaAte" | "cadAte" | "prevAte" | "vencOrigAte", rotulo: string) => (
    <div className="flex gap-2" data-filtro={de}>
      <InputData value={filtros[de] ?? ""} onChange={(v) => navegar({ [de]: v || null })} aria-label={`${rotulo}: de`} className="min-w-0 flex-1" />
      <InputData value={filtros[ate] ?? ""} onChange={(v) => navegar({ [ate]: v || null })} aria-label={`${rotulo}: até`} className="min-w-0 flex-1" />
    </div>
  );
  const valores = (min: "abertoMin" | "pagoMin", max: "abertoMax" | "pagoMax", rotulo: string) => (
    <div className="flex gap-2" data-filtro={min}>
      <FiltroTextoUrl param={min} navegar={navegar} tipo="number" placeholder="0,00" rotulo={`${rotulo}: de`} />
      <FiltroTextoUrl param={max} navegar={navegar} tipo="number" placeholder="0,00" rotulo={`${rotulo}: até`} />
    </div>
  );
  const filtrosDoMenu: FiltroDef[] = [
    // Em ordem alfabética, como os do Conta Azul (Baixa, Categoria… Tipo, Valor em aberto, Valor pago/recebido).
    // O "Vencimento original" do CA não entra: o Frivo não guarda o vencimento de antes de uma alteração
    { id: "baixa", label: "Baixa", params: ["baixaDe", "baixaAte"], etiqueta: () => textoIntervalo("Baixa", filtros.baixaDe, filtros.baixaAte, formatarData), render: () => datas("baixaDe", "baixaAte", "Baixa") },
    { id: "categoria", label: "Categoria", params: ["categoria"], etiqueta: () => textoEtiqueta("Categoria", nomesDeCategorias(filtros.categoria, categorias)), render: () => (
      <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
        opcoes={comOValorAtual(categorias.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativa)` })), filtros.categoria, nomesDeCategorias(filtros.categoria, categorias))} />
    ) },
    { id: "centro", label: "Centro de custo", params: ["centro"], etiqueta: () => textoEtiqueta("Centro de custo", nomesDeCentros(filtros.centro, centros)), render: () => (
      <FiltroBusca param="centro" rotulo="Centro de custo" valor={filtros.centro} onChange={(v) => navegar({ centro: v || null })}
        opcoes={comOValorAtual(opcoesDeCentros(centros), filtros.centro, nomesDeCentros(filtros.centro, centros))} />
    ) },
    { id: "pessoa", label: "Cliente/Fornecedor", params: ["pessoa"], etiqueta: () => textoEtiqueta("Cliente/Fornecedor", filtros.pessoa), render: () => (
      <FiltroBusca param="pessoa" rotulo="Cliente/Fornecedor" valor={filtros.pessoa} onChange={(v) => navegar({ pessoa: v || null })}
        opcoes={p.pessoas.map((x) => ({ value: x, label: x }))} />
    ) },
    { id: "cadastro", label: "Data de cadastro", params: ["cadDe", "cadAte"], etiqueta: () => textoIntervalo("Data de cadastro", filtros.cadDe, filtros.cadAte, formatarData), render: () => datas("cadDe", "cadAte", "Data de cadastro") },
    { id: "forma", label: "Forma de pagamento", params: ["forma"], etiqueta: () => textoEtiqueta("Forma de pagamento", LABELS_FORMA_PAGAMENTO[filtros.forma as keyof typeof LABELS_FORMA_PAGAMENTO]), render: () => (
      <select {...sel("forma")} aria-label="Forma de pagamento">
        <option value="">Todas</option>
        {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "origem", label: "Origem do lançamento", params: ["origem"], etiqueta: () => textoEtiqueta("Origem do lançamento", ROTULO_ORIGEM_EXTRATO[filtros.origem as keyof typeof ROTULO_ORIGEM_EXTRATO]), render: () => (
      <select {...sel("origem")} aria-label="Origem do lançamento">
        <option value="">Todas</option>
        {ORIGENS_EXTRATO.map((o) => <option key={o} value={o}>{ROTULO_ORIGEM_EXTRATO[o]}</option>)}
      </select>
    ) },
    { id: "previsao", label: "Previsão de pagamento/recebimento", params: ["prevDe", "prevAte"], etiqueta: () => textoIntervalo("Previsão de pagamento/recebimento", filtros.prevDe, filtros.prevAte, formatarData), render: () => datas("prevDe", "prevAte", "Previsão de pagamento/recebimento") },
    { id: "recorrencia", label: "Recorrência", params: ["recorrencia"], etiqueta: () => textoEtiqueta("Recorrência", ROTULO_RECORRENCIA_EXTRATO[filtros.recorrencia as keyof typeof ROTULO_RECORRENCIA_EXTRATO]), render: () => (
      <select {...sel("recorrencia")} aria-label="Recorrência">
        <option value="">Todas</option>
        {Object.entries(ROTULO_RECORRENCIA_EXTRATO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => textoEtiqueta("Situação", SITUACOES.find((s) => s.v === filtros.situacao)?.l), render: () => (
      <select {...sel("situacao")} aria-label="Situação">
        <option value="">Todas</option>
        {SITUACOES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
      </select>
    ) },
    { id: "conciliacao", label: "Situação da conciliação", params: ["conciliacao"], etiqueta: () => textoEtiqueta("Situação da conciliação", SITUACOES_CONCILIACAO.find((s) => s.v === filtros.conciliacao)?.l), render: () => (
      <select value={filtros.conciliacao ?? ""} onChange={(e) => navegar({ conciliacao: e.target.value || null })} className={inputFiltro(filtros.conciliacao ?? "")} data-filtro="conciliacao" aria-label="Situação da conciliação">
        <option value="">Todas</option>
        {SITUACOES_CONCILIACAO.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
      </select>
    ) },
    { id: "agendamento", label: "Situação do agendamento", params: ["agendamento"], etiqueta: () => textoEtiqueta("Situação do agendamento", ROTULO_AGENDAMENTO_EXTRATO[filtros.agendamento as keyof typeof ROTULO_AGENDAMENTO_EXTRATO]), render: () => (
      <select {...sel("agendamento")} aria-label="Situação do agendamento">
        <option value="">Todas</option>
        {Object.entries(ROTULO_AGENDAMENTO_EXTRATO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
    { id: "tipo", label: "Tipo", params: ["tipo"], etiqueta: () => textoEtiqueta("Tipo", ROTULO_TIPO_EXTRATO[filtros.tipo as keyof typeof ROTULO_TIPO_EXTRATO]), render: () => (
      <select {...sel("tipo")} aria-label="Tipo">
        <option value="">Todos</option>
        {(Object.keys(ROTULO_TIPO_EXTRATO) as (keyof typeof ROTULO_TIPO_EXTRATO)[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_EXTRATO[t]}</option>)}
      </select>
    ) },
    { id: "aberto", label: "Valor em aberto", params: ["abertoMin", "abertoMax"], etiqueta: () => textoIntervalo("Valor em aberto", filtros.abertoMin, filtros.abertoMax, (v) => formatarMoeda(Number(v))), render: () => valores("abertoMin", "abertoMax", "Valor em aberto") },
    { id: "pago", label: "Valor pago/recebido", params: ["pagoMin", "pagoMax"], etiqueta: () => textoIntervalo("Valor pago/recebido", filtros.pagoMin, filtros.pagoMax, (v) => formatarMoeda(Number(v))), render: () => valores("pagoMin", "pagoMax", "Valor pago/recebido") },
    // O 16º do CA: o vencimento de antes da primeira troca (a conta que nunca mudou vale pelo próprio vencimento)
    { id: "vencimento", label: "Vencimento original", params: ["vencOrigDe", "vencOrigAte"], etiqueta: () => textoIntervalo("Vencimento original", filtros.vencOrigDe, filtros.vencOrigAte, formatarData), render: () => datas("vencOrigDe", "vencOrigAte", "Vencimento original") },
  ];
  const Vazio = () => (
    comFiltro ? <SemResultado filtros={["tipo"]} periodo frase="Nenhum lançamento com estes filtros." /> : <SemResultado periodo frase="Nenhum lançamento no período." />
  );

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3" data-lista-extrato>
      <div className={cn("flex items-center gap-3 flex-wrap", travada ? "justify-end" : "justify-between")}>
        {!travada && (
          <div className="flex items-center gap-3">
            <h1 className="page-title">Extrato</h1>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2" data-topo-botoes>
          <MenuNovoLancamento podeReceber={p.podeReceber} onTransferencia={novaTransferencia} />
          {/* Celular: o Nova à vista e o resto no ⋮, como no Contas a receber (eram três linhas de botões) */}
          <div className="md:hidden" data-menu-topo-celular>
            <MenuAcoes rotulo="Mais opções" largura="min-w-64">
              {(f) => (
                <>
                  <ItemMenu id="fluxo-mensal" icone={BarChart3} href={hrefMensal}>Fluxo de caixa mensal</ItemMenu>
                  <ItemMenu id="relatorios-financeiros" icone={FileText} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
                  <ItemMenu id="exportar" icone={Download} onClick={() => { f(); exportar(); }}>Exportar</ItemMenu>
                  <ItemMenu id="imprimir" icone={Printer} onClick={() => { f(); imprimir(); }}>Imprimir</ItemMenu>
                  {p.podeReceber && !somenteLeitura && <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={hrefImportarReceitas("extrato")}>Importar por planilha</ItemMenu>}
                </>
              )}
            </MenuAcoes>
          </div>
          <div className="hidden md:contents" data-botoes-topo>
          <MenuAcoes rotulo="Relatórios" semIcones largura="min-w-56" dadosGatilho={{ "data-relatorios": "menu" }} classeGatilho={botao}
            gatilho={<><BarChart3 className="w-4 h-4" /> Relatórios <ChevronDown className="w-4 h-4" /></>}>
            {/* Os dois do Conta Azul, na ordem dele (conferido em 11/12) */}
            {() => (
              <>
                <ItemMenu id="fluxo-mensal" icone={BarChart3} href={hrefMensal}>Fluxo de caixa mensal</ItemMenu>
                <ItemMenu id="relatorios-financeiros" icone={FileText} href={URL_RELATORIOS}>Relatórios financeiros</ItemMenu>
              </>
            )}
          </MenuAcoes>
          <button type="button" onClick={exportar} className={botao} data-exportar-extrato><Download className="w-4 h-4" /> Exportar</button>
          <button type="button" onClick={imprimir} className={botao} data-imprimir-extrato><Printer className="w-4 h-4" /> Imprimir</button>
          {/* Importar ▾ depois do Imprimir, como no Conta Azul. De lá, só "Por planilha manualmente": a planilha
              única de receitas e despesas (voltando para cá); o "Com ajuda da IA" ainda não existe. Entra quem lança um dos
              dois lados */}
          {(p.podeReceber || p.podeVerPagar) && !somenteLeitura && (
            <MenuAcoes rotulo="Importar" semIcones largura="min-w-60" dadosGatilho={{ "data-importar": "menu" }} classeGatilho={botao}
              gatilho={<><FileUp className="w-4 h-4" /> Importar <ChevronDown className="w-4 h-4" /></>}>
              {() => <ItemMenu id="importar-planilha" icone={FileSpreadsheet} href={hrefImportarReceitas("extrato")}>Por planilha manualmente</ItemMenu>}
            </MenuAcoes>
          )}
          </div>
        </div>
      </div>

      <PainelDaLista>
      <BarraFiltros enxuta
        periodo={travada ? undefined : <BarraPeriodo periodo={periodo} navegar={navegar} />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        campos={travada ? undefined : <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />}
        navegar={navegar}
        filtros={filtrosDoMenu}
      />

      {/* O Total do período fica marcado sem filtro; clicar nele tira o filtro (como no Contas a receber) */}
      <FaixaResumo unidade={["lançamento", "lançamentos"]} ativo={card || "TOTAL"}
        onEscolher={(k) => navegar({ card: k === "TOTAL" || card === k ? null : k })}
        itens={CARDS.map((c) => {
          const t = c.key === "TOTAL" ? totais.total
            : { RECEITAS_ABERTO: totais.receitasEmAberto, RECEITAS_REALIZADAS: totais.receitasRealizadas, DESPESAS_ABERTO: totais.despesasEmAberto, DESPESAS_REALIZADAS: totais.despesasRealizadas }[c.key];
          return { id: c.key, rotulo: c.rotulo, cor: c.cor, v: t.v, q: t.q,
            dica: c.key === "TOTAL" ? `Receitas menos despesas do período, de ${faixa}. Com busca ou filtro, só os lançamentos filtrados.` : undefined };
        })} />

      {travada && p.contaTravada?.ver && (
        <div className="flex justify-end px-3 py-2" role="group" aria-label="Como ver as movimentações" data-ver-movimentacoes={p.contaTravada.ver}>
          {([["dias", "Por dia"], ["lista", "Lista"]] as const).map(([v, r]) => (
            <button key={v} type="button" onClick={() => navegar({ ver: v })} aria-pressed={p.contaTravada?.ver === v} data-ver={v}
              className={cn("px-3 py-1.5 text-sm font-medium border first:rounded-l-lg last:rounded-r-lg last:-ml-px", p.contaTravada?.ver === v ? "relative border-primary-600 bg-primary-50 text-primary-700" : "border-surface-border bg-white text-ink-muted hover:bg-surface-alt")}>{r}</button>
          ))}
        </div>
      )}
      {porDia && (
        <MovimentacoesPorDia dias={porDia} comBanco={!!p.contaTravada?.comBanco} hrefPendentes={p.contaTravada?.hrefPendentes ?? null} vazio={<Vazio />}
          resumo={(l) => <Resumo l={l} />} aoAbrir={aoAbrirLinha}
          acoes={(l) => <AcoesComBotao>{"origem" in l ? <Acoes l={l} /> : <AcoesDeFora id={l.id} />}</AcoesComBotao>} />
      )}
      {!porDia && <div className="card overflow-hidden">
        {linhas.length === 0 ? <Vazio /> : (
          <TabelaPro
            tela="extrato" colunasNoCabecalho
            atributos={{ "data-tabela-extrato": true }}
            barra={comSelecao ? barraSelecao : null}
            ordenacao={{ ativa: "data", dir: ordem, onOrdenar: () => navegar({ ordem: ordem === "asc" ? "desc" : null }) }}
            colunas={[
              // As 14 do Conta Azul, na ordem dele: as 5 primeiras marcadas; as outras no menu "Colunas"
              // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
              ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }] : []),
              { id: "data", titulo: "Data", largura: 96, obrigatoria: true, ordenar: "data" },
              { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true, dica: DICA_COLUNA_RESUMO, dicaVisivel: true },
              { id: "situacao", titulo: "Situação", largura: 132 },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
              { id: "saldo", titulo: "Saldo (R$)", alinhar: "direita", largura: 128, dica: "O saldo inicial das contas escolhidas mais o que entrou, menos o que saiu. Em cinza, com o que está em aberto. O que está em aberto e já venceu não entra.", dicaVisivel: true },
              { id: "origem", titulo: "Origem do lançamento", largura: 190, classe: "truncate", oculta: true, dica: DICA_COLUNA_ORIGEM, dicaVisivel: true },
              { id: "descricao", titulo: "Descrição", largura: 200, classe: "truncate", oculta: true },
              { id: "pessoa", titulo: "Cliente/Fornecedor", largura: 180, classe: "truncate", oculta: true },
              { id: "recorrencia", titulo: "Recorrência", largura: 110, oculta: true, dica: "Sim: a conta veio de uma repetição." },
              { id: "categoria", titulo: "Categoria", largura: 150, classe: "truncate", oculta: true },
              { id: "centro", titulo: "Centro de custo", largura: 140, classe: "truncate", oculta: true },
              { id: "tipo", titulo: "Tipo", largura: 90, oculta: true },
              { id: "forma", titulo: "Forma de pagamento", largura: 140, oculta: true },
              { id: "codigo", titulo: "Código de referência", largura: 120, classe: "truncate", oculta: true, dica: "O número da conta no Frivo." },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, grudada: true, largura: 96, alinhar: "direita" },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-extrato>
                {linhas.map((l) => {
                  const href = hrefLinha(l);
                  const idT = idTransferencia(l);
                  const noPainel = contaNoPainel(l);
                  const corpo = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-ink-muted tabular-nums"><DiaDaLinha l={l} /></span>
                        <Situacao l={l} />
                      </div>
                      <Resumo l={l} />
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className={cn("font-semibold tabular-nums", valorCls(l))} data-valor title={dicaDaParte(l.parte, l.valor)}>{valorTexto(l)}</span>
                        <span className={cn("tabular-nums", saldoCls(l))} data-saldo>Saldo {valorSemMoeda(l.saldo)}</span>
                      </div>
                    </>
                  );
                  return (
                    <li key={l.id} data-cartao-linha={l.id} className={cn("flex items-start", l.situacao === "VENCIDO" && CARTAO_VENCIDO, selecionados.has(l.id) && "bg-primary-50")}>
                      <div className="pl-4 pt-3.5 w-8 shrink-0">{selecionavel(l.id) && <CheckboxSelecao id={l.id} rotulo={l.numero || l.descricao} />}</div>
                      {href ? <Link prefetch={false} href={href} className="flex-1 min-w-0 block pl-2 pr-1 py-3 space-y-1"
                          onClick={noPainel ? (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); abrirNoPainel(noPainel); } : undefined}>{corpo}</Link>
                        : idT && !somenteLeitura ? <button type="button" onClick={() => setTransferencia(idT)} className="flex-1 min-w-0 text-left pl-2 pr-1 py-3 space-y-1">{corpo}</button>
                        : <div className="flex-1 min-w-0 pl-2 pr-4 py-3 space-y-1">{corpo}</div>}
                      {(href || idT) && <div className="px-1 py-2"><Acoes l={l} /></div>}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: hrefLinha(l),
              aoAbrir: aoAbrirLinha(l),
              atributos: { "data-linha-extrato": l.id, "data-realizada": l.realizada ? "" : undefined },
              classe: selecionados.has(l.id) ? "bg-primary-50" : l.situacao === "VENCIDO" ? LINHA_VENCIDA : undefined,
              celulas: {
                sel: selecionavel(l.id) ? <CheckboxSelecao id={l.id} rotulo={l.numero || l.descricao} /> : null,
                data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}><DiaDaLinha l={l} /></span>,
                resumo: <Resumo l={l} />,
                situacao: <Situacao l={l} />,
                valor: <span className={cn(PLANILHA.numero, "font-semibold", valorCls(l))} data-valor title={dicaDaParte(l.parte, l.valor)}>{valorTexto(l)}</span>,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(l))} data-saldo>{valorSemMoeda(l.saldo)}</span>,
                origem: <span className={PLANILHA.apagado} data-origem-lancamento>{l.lancamento ? ROTULO_ORIGEM_EXTRATO[l.lancamento.origem] : ""}</span>,
                descricao: <span title={l.descricao}>{l.descricao}</span>,
                recorrencia: <span className={PLANILHA.apagado}>{l.lancamento ? (l.lancamento.recorrente ? "Sim" : "Não") : ""}</span>,
                forma: <span className={PLANILHA.apagado}>{l.lancamento?.forma ? LABELS_FORMA_PAGAMENTO[l.lancamento.forma] ?? l.lancamento.forma : ""}</span>,
                pessoa: <span className={PLANILHA.apagado} title={pessoaDaLinha(l)}>{pessoaDaLinha(l)}</span>,
                categoria: <span className={PLANILHA.apagado}>{categoriasDaLinha(l, categorias)}</span>,
                centro: <span className={PLANILHA.apagado}>{centrosDaLinha(l, nomeCentro)}</span>,
                tipo: <span className={PLANILHA.apagado}>{tipoTexto(l)}</span>,
                codigo: <span className={PLANILHA.codigo}>{l.numero}</span>,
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
            <p className="text-right">
              <span className="block text-xs text-ink-muted">Valor total do período (R$)</span>
              <strong className="text-ink tabular-nums" data-total-periodo>{formatarMoeda(totais.total.v)}</strong>
            </p>
          </div>
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="lançamentos" />
        </div>
      </div>}
      </PainelDaLista>

      {/* Com a barra da seleção na tela, um respiro no fim para o rodapé rolar acima dela */}
      {marcadas.length > 0 && <div className="h-24 md:hidden" aria-hidden data-espaco-barra />}
      {marcadas.length > 0 && (
        <div className="md:hidden fixed inset-x-0 bottom-16 z-30 flex justify-center px-4 pointer-events-none" data-barra-selecao-celular>
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-white shadow-card-hover px-4 py-3 max-w-full">
            <span className="text-sm text-ink" data-barra-contagem>
              <strong>{marcadas.length}</strong> {marcadas.length === 1 ? "registro selecionado" : "registros selecionados"}
            </span>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button type="button" onClick={limpar} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink px-2 py-1.5" data-limpar-escolha><X className="w-3.5 h-3.5" /> Limpar</button>
              <ExtratoLote linhas={linhasLote} podeReceber={p.podeReceber} onConcluido={aoConcluirLote} />
            </div>
          </div>
        </div>
      )}

      <DetalheContaReceber id={detalheId} onFechar={fecharDetalhe} onAbrirConta={abrirDetalhe} categorias={categorias}
        painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} fundo="[data-lista-extrato]" onAlterada={() => depoisDoVoltar(() => router.refresh())} />
      <DetalheContaPagar id={despesa.id} onFechar={despesa.fechar} onAbrirConta={despesa.abrir}
        painel={despesa.painel} onAbrirPainel={despesa.abrirPainel} onFecharPainel={despesa.fecharPainel} fundo="[data-lista-extrato]" onAlterada={() => depoisDoVoltar(() => router.refresh())} />

      {conciliado && (
        <EditarLancamentoConciliado l={conciliado} fundo="[data-lista-extrato]" onFechar={() => setConciliado(null)} onSalvo={() => router.refresh()}
          onDesfazer={() => { setConciliado(null); desfazerConciliacao({ id: conciliado.linhaId }); }}
          onDetalhes={() => { setConciliado(null); abrirNoPainel({ lista: conciliado.lista, id: conciliado.id }); }}
          onClonar={() => router.push(enderecosDaLinha(conciliado, conciliado.linhaId).clonar)} />
      )}

      <Modal aberto={!!desfazer} onFechar={() => setDesfazer(null)} titulo="Desfazer conciliação" tamanho="grande">
        {desfazer && <DesfazerConciliacao movimento={desfazer} onFechar={(feito) => { setDesfazer(null); if (feito) router.refresh(); }} />}
      </Modal>
      <Modal aberto={!!exclusao} onFechar={() => setExclusao(null)} titulo="Excluir lançamento">
        {exclusao && <ExcluirLancamento itens={[exclusao]} onFechar={(feito) => { setExclusao(null); if (feito) router.refresh(); }} />}
      </Modal>

      <TransferenciaGaveta aberto={!!transferencia} onFechar={() => setTransferencia(null)} editarId={transferencia === "nova" ? null : transferencia}
        contas={p.contasTransferencia} hoje={p.hoje} />
    </div>
  );
}
