"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, Archive, Check, CheckSquare, ChevronDown, FileUp, Pencil, Trash2, Unlink, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { useCadastro } from "@/components/cadastros/seletor-cadastro";
import { useJanelasConciliacao } from "@/components/financeiro/conciliacao/janelas";
import { ComJuros } from "@/components/financeiro/conciliacao/aviso-com-juros";
import { MSG_COM_JUROS, type SugestaoComJuros } from "@/lib/financeiro/conciliacao-juros";
import { BuscarLancamento } from "@/components/financeiro/conciliacao/buscar-lancamento";
import { RegraDaLinha } from "@/components/financeiro/conciliacao/configurar-conciliacao";
import { EditarEmLote } from "@/components/financeiro/conciliacao/editar-em-lote";
import { EditarEncontrado, NovoLancamentoNoPainel } from "@/components/financeiro/conciliacao/lancamento-no-painel";
import { enviar, ParConciliacao, type ContaOpcao, type ParTela } from "@/components/financeiro/conciliacao/par-conciliacao";
import { plural } from "@/lib/texto/plural";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { CaixaPesquisa } from "@/components/listagem/linha-pesquisa";
import { useAosPoucos } from "@/lib/ui/aos-poucos";
import { CadastrosCompartilhados } from "@/components/cadastros/campo-cadastro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR, SO_VER_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";
import {
  ehAberto, filtrarPendentes, ordenarPendentes, resumoDasPendentes, ROTULO_ORDEM, tipoDaLinha,
  type CandidatoFrivo, type FiltroTipoPendente, type LinhaBanco, type OrdemPendentes, type SugestaoLancamento,
} from "@/lib/financeiro/conciliacao";
import { linhasComDevolucao, MSG_DEVOLUCAO, paresDeDevolucao } from "@/lib/financeiro/conciliacao-devolucao";
import {
  aplicarEdicao, grauDoPar, idsDaSelecao, rascunhoInicial, regraDaLinha, rascunhoPronto, ROTULO_SELECAO, textoSelecionados,
  type EdicaoEmLote, type RascunhoLinha, type SelecaoPendentes,
} from "@/lib/financeiro/conciliacao-selecao";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export type { ContaOpcao, ParTela } from "@/components/financeiro/conciliacao/par-conciliacao";

const BOTAO_BARRA = "inline-flex items-center gap-1.5 px-3 py-1.5 lg:py-[3px] rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt";

/** O que o Completar informações leva do cartão para o formulário inteiro: o valor, a data e a conta são os do banco */
const camposDoRascunho = (l: LinhaBanco, r: RascunhoLinha, contaId: string) => ({
  contraparteId: r.contraparteId, competencia: l.dia, vencimento: l.dia, descricao: r.descricao, valor: Math.abs(l.valor), categoriaId: r.categoriaId || null,
  centroCustoId: r.centroCustoId || null, codigoReferencia: null, forma: null, contaBancariaId: contaId, observacao: null,
});

export interface AbaPendentesProps {
  conta: { id: string; nome: string; ativo: boolean };
  pares: ParTela[];
  resumo: { todos: number; recebimentos: number; pagamentos: number };
  aviso: { mes: string; texto: string } | null;
  /** Já importou extrato nesta conta (sem isso, a aba convida a importar) */
  importou: boolean;
  hoje: string;
  /** As contas da empresa (Nova transferência) */
  contas: ContaOpcao[];
  /** O que o Novo lançamento de cada linha já traz (automação ou a última conciliação da mesma descrição) */
  sugestoes?: Record<string, SugestaoLancamento>;
  /** As abas da conta, no alto do cartão como no Conta Azul */
  abas?: ReactNode;
  /** O débito sem par que parece uma conta vencida paga com juros: a pessoa revisa e confirma, um a um */
  comJuros?: Record<string, SugestaoComJuros>;
}

const SEM_SUGESTOES: Record<string, SugestaoLancamento> = {};
const SEM_JUROS: Record<string, SugestaoComJuros> = {};
/** O lugar do ícone no item de Ordenar que não está escolhido (os textos ficam alinhados) */
const Vazio = ({ className }: { className?: string }) => <span className={className} aria-hidden />;

/**
 * O que o servidor já confirmou (conciliado ou arquivado) sai da lista e dos contadores na hora, enquanto a página é
 * relida. Vale por uma releitura: a que já estava a caminho ainda pode trazer a linha; a seguinte é a verdade (se a
 * conciliação foi desfeita, a linha volta).
 */
function useResolvidas(recebidos: ParTela[], recebido: AbaPendentesProps["resumo"]) {
  const [leitura, setLeitura] = useState({ pares: recebidos, n: 0 });
  if (leitura.pares !== recebidos) setLeitura({ pares: recebidos, n: leitura.n + 1 });
  const [foram, setForam] = useState<ReadonlyMap<string, number>>(new Map());
  const n = leitura.n;
  const resolver = useCallback((ids: string[]) => setForam((f) => new Map([...f, ...ids.map((id) => [id, n] as const)])), [n]);
  return useMemo(() => {
    const saiu = (p: ParTela) => { const em = foram.get(p.linha.id); return em !== undefined && n - em <= 1; };
    const fora = recebidos.filter(saiu);
    if (!fora.length) return { pares: recebidos, resumo: recebido, resolver };
    const r = resumoDasPendentes(fora.map((p) => p.linha));
    return {
      pares: recebidos.filter((p) => !saiu(p)), resolver,
      resumo: { todos: recebido.todos - r.todos, recebimentos: recebido.recebimentos - r.recebimentos, pagamentos: recebido.pagamentos - r.pagamentos },
    };
  }, [recebidos, recebido, foram, n, resolver]);
}

/**
 * A aba Conciliações pendentes do detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 7), na ordem do Conta
 * Azul: o aviso de mês anterior, a busca, os contadores que também filtram, Ordenar, e os pares lado a lado: a linha
 * do banco à esquerda, Conciliar no meio e, à direita, o lançamento encontrado ou o Novo lançamento / Nova
 * transferência, com a sugestão da automação ou da última conciliação. Buscar lançamento (e Buscar outro) abre a
 * tela de escolher; Desvincular tira o lançamento encontrado do par (fica o Novo lançamento). A barra de seleção (o menu
 * Selecionar lançamentos do Conta Azul) junta Conciliar, Editar, Desvincular e Arquivar em lote: o Conciliar leva também
 * as linhas de lançamento novo já preenchidas, e o Editar preenche várias de uma vez. O que cada linha tem preenchido
 * (`rascunhos`) fica aqui, e não no cartão, para o lote e o cartão verem a mesma coisa.
 */
export function AbaPendentes({ conta, pares: recebidos, resumo: recebido, aviso, importou, hoje, contas, sugestoes = SEM_SUGESTOES, abas, comJuros = SEM_JUROS }: AbaPendentesProps) {
  const janelas = useJanelasConciliacao();
  // Conciliação PR5: sem "Conciliar extrato", a tela é só para ver (o servidor recusa do mesmo jeito)
  const permissoes = usePermissoes();
  const podeConc = permissoes.pode("financeiro", "conciliar");
  // Caçada CO-1: conciliar sozinho não dá poder de lançar (a receita pede Contas a receber; a despesa, o Fluxo de caixa)
  const recebe = permissoes.pode("financeiro", "contasReceber"), paga = permissoes.pode("financeiro", "fluxoCaixa");
  const podeLancar = useMemo(() => ({ entrada: recebe, saida: paga }), [recebe, paga]);
  const onImportar = () => janelas?.abrir("importar");
  const onArquivados = () => janelas?.abrir("arquivados");
  const router = useRouter();
  const { pares, resumo, resolver } = useResolvidas(recebidos, recebido);
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<FiltroTipoPendente>("TODOS");
  const [ordem, setOrdem] = useState<OrdemPendentes>("DATA_ASC");
  const categorias = useCadastro("categorias-financeiras");
  const centros = useCadastro("centros-custo");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dispensados, setDispensados] = useState<Set<string>>(new Set());
  const [buscando, setBuscando] = useState<{ linha: LinhaBanco; escolher: string | null; revisar?: CandidatoFrivo } | null>(null);
  const [editando, setEditando] = useState<CandidatoFrivo | null>(null);
  const [completando, setCompletando] = useState<LinhaBanco | null>(null);
  const [comRegra, setComRegra] = useState<LinhaBanco | null>(null);
  const [editarLote, setEditarLote] = useState(false);
  // A mesma lista em todo desenho: uma nova faria todas as linhas serem redesenhadas
  const outras = useMemo(() => contas.filter((c) => c.id !== conta.id && c.ativo), [contas, conta.id]);
  // Só o que a pessoa mexeu; o resto é o rascunho inicial (a descrição do banco e a sugestão)
  const [rascunhos, setRascunhos] = useState<Record<string, RascunhoLinha>>({});
  const [lote, setLote] = useState<"" | "conciliar" | "arquivar">("");

  const visiveis = useMemo(() => {
    const porId = new Map(pares.map((p) => [p.linha.id, p]));
    return ordenarPendentes(filtrarPendentes(pares.map((p) => p.linha), tipo, q), ordem).map((l) => porId.get(l.id)!);
  }, [pares, tipo, q, ordem]);
  const devolucoes = useMemo(() => paresDeDevolucao(pares.map((p) => p.linha)), [pares]);
  // Nem o Encontramos nem o Conciliar da barra levam estas (a mesma regra da conciliação automática)
  const devolvidas = useMemo(() => linhasComDevolucao(pares.map((p) => p.linha)), [pares]);
  // Os primeiros já na abertura; os demais entram sozinhos em seguida (marcar todos e os contadores valem para todos)
  const desenhar = useAosPoucos(visiveis.length);

  // De tudo que o servidor mandou: a linha que sai da tela não troca o rascunho das outras (só ela é redesenhada)
  const iniciais = useMemo(() => new Map(recebidos.map((p) => [p.linha.id, rascunhoInicial(p.linha, sugestoes[p.linha.id])])), [recebidos, sugestoes]);
  const mudarRascunho = useCallback((id: string, m: Partial<RascunhoLinha>) => setRascunhos((r) => ({ ...r, [id]: { ...(r[id] ?? iniciais.get(id)!), ...m } })), [iniciais]);
  const alternar = useCallback((id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const desvincular = useCallback((id: string) => setDispensados((d) => new Set(d).add(id)), []);
  const buscar = useCallback((linha: LinhaBanco) => setBuscando({ linha, escolher: null }), []);
  const juros = useMemo(() => ({ sugestoes: comJuros, onRevisar: (linha: LinhaBanco, conta: CandidatoFrivo) => setBuscando({ linha, escolher: null, revisar: conta }) }), [comJuros]);
  const atualizar = useCallback(() => { setSel(new Set()); router.refresh(); }, [router]);
  const resolvidas = useCallback((ids: string[]) => { resolver(ids); atualizar(); }, [resolver, atualizar]);
  const resolvida = useCallback((...ids: string[]) => resolvidas(ids), [resolvidas]);

  const hrefAviso = (mes: string) => {
    const p = new URLSearchParams(sp.toString());
    for (const k of ["de", "ate", "periodo", "ref", "pagina"]) p.delete(k);
    p.set("mes", mes); p.set("aba", "pendentes");
    return `${pathname}?${p.toString()}`;
  };

  if (!importou) {
    return (
      <div className="card p-8 text-center space-y-3" data-conciliacao-vazia>
        <FileUp className="w-8 h-8 mx-auto text-ink-subtle" aria-hidden />
        <p className="text-sm text-ink">Importe o extrato do banco (arquivo OFX) para conciliar os lançamentos desta conta.</p>
        <p className="text-xs text-ink-muted">No site ou no aplicativo do banco, exporte o extrato no formato OFX (Money).</p>
        {conta.ativo && podeConc && <Button onClick={onImportar} data-importar-vazio><FileUp className="w-4 h-4" />Importar extrato (.OFX)</Button>}
        {!podeConc && <p className="text-xs text-atencao-texto" data-so-ver-conciliacao>{SEM_PERMISSAO_CONCILIAR}</p>}
      </div>
    );
  }

  const contadores: { chave: FiltroTipoPendente; rotulo: string; n: number; cor: string }[] = [
    { chave: "TODOS", rotulo: "Todos", n: resumo.todos, cor: "text-primary-700" },
    { chave: "RECEBIMENTOS", rotulo: "Recebimentos", n: resumo.recebimentos, cor: "text-ok-texto" },
    { chave: "PAGAMENTOS", rotulo: "Pagamentos", n: resumo.pagamentos, cor: "text-atrasado" },
  ];
  // O par que vale na tela: o encontrado, se ninguém desvinculou
  const parDe = (p: ParTela) => (p.par && !dispensados.has(p.linha.id) ? p.par : null);
  const marcados = visiveis.filter((p) => sel.has(p.linha.id));
  const comPar = marcados.filter((p) => parDe(p));
  const semPar = marcados.filter((p) => !parDe(p));
  const rascunhoDe = (p: ParTela) => rascunhos[p.linha.id] ?? iniciais.get(p.linha.id)!;
  const lancaNa = (l: LinhaBanco) => (tipoDaLinha(l) === "ENTRADA" ? podeLancar.entrada : podeLancar.saida);
  // Parece conta paga com juros e ninguém mexeu na linha: o lote lançaria a despesa de novo
  const esperaRevisar = (p: ParTela) => !parDe(p) && !!comJuros[p.linha.id] && !rascunhos[p.linha.id];
  // O que o Conciliar da barra leva: os pares e as linhas novas já preenchidas (o que a pessoa não pode lançar fica)
  const prontos = marcados.filter((p) => {
    if (devolvidas.has(p.linha.id)) return false;
    const par = parDe(p);
    if (par) return !ehAberto(par) || lancaNa(p.linha);
    if (esperaRevisar(p)) return false;
    const r = rascunhoDe(p);
    return rascunhoPronto(r) && (r.aba === "transferencia" || lancaNa(p.linha));
  });
  const itensSelecao = visiveis.map((p) => { const par = parDe(p); return { id: p.linha.id, grau: par && grauDoPar(p.linha, par), sugestao: !!sugestoes[p.linha.id], devolvida: devolvidas.has(p.linha.id) }; });
  const selecionar = (s: SelecaoPendentes) => setSel(new Set(idsDaSelecao(itensSelecao, s)));
  const todosMarcados = visiveis.length > 0 && marcados.length === visiveis.length;

  async function conciliarLote() {
    if (!prontos.length || lote) return;
    const comVolta = marcados.filter((p) => devolvidas.has(p.linha.id)).length;
    const fora = marcados.length - prontos.length - comVolta;
    setLote("conciliar");
    try {
      const r = await fetch("/api/financeiro/conciliacao/lote", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pares: prontos.map((p) => {
          const par = parDe(p), itemId = p.linha.id;
          if (par) return { itemId, chave: par.chave };
          const x = rascunhoDe(p);
          return x.aba === "transferencia" ? { itemId, transferencia: { outraContaId: x.outraContaId, descricao: x.descricao } }
            : { itemId, novo: { descricao: x.descricao, categoriaId: x.categoriaId, contraparteId: x.contraparteId || null, centroCustoId: x.centroCustoId || null } };
        }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível conciliar. Tente de novo.", "erro"); return; }
      const n = d.feitos.length, f = d.falhas.length;
      if (n) toast(n === 1 ? "1 lançamento conciliado." : `${n} lançamentos conciliados.`);
      if (f) toast(`${f === 1 ? "1 lançamento não foi conciliado" : `${f} lançamentos não foram conciliados`}: ${d.falhas[0].erro}`, "erro");
      if (comVolta) toast(MSG_DEVOLUCAO.lote, "info");
      if (fora) toast(`${plural(fora, "lançamento ficou", "lançamentos ficaram")} de fora: ${marcados.some((p) => !devolvidas.has(p.linha.id) && esperaRevisar(p)) ? MSG_COM_JUROS.foraDoLote : marcados.some((p) => !prontos.includes(p) && !devolvidas.has(p.linha.id) && !lancaNa(p.linha)) ? "falta permissão ou preenchimento" : "falta preencher a descrição ou a categoria"}.`, "info");
      resolvidas(d.feitos);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setLote(""); }
  }
  function aplicarEmLote(e: EdicaoEmLote) {
    setRascunhos((r) => ({ ...r, ...Object.fromEntries(semPar.map((p) => [p.linha.id, aplicarEdicao(rascunhoDe(p), p.linha, e)])) }));
    setEditarLote(false);
    toast(semPar.length === 1 ? "1 lançamento preenchido." : `${semPar.length} lançamentos preenchidos.`);
  }
  /** Completar informações: a conta criada no formulário inteiro já concilia com a linha do banco dela */
  async function conciliarCriada(linha: LinhaBanco, id: string) {
    const chave = `${tipoDaLinha(linha) === "ENTRADA" ? "cr" : "cp"}:${id}`;
    setCompletando(null);
    const r = await enviar(`/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}/conciliar`, { chave });
    if (r.ok) { toast("Lançamento conciliado."); resolvida(linha.id); return; }
    // O valor mudou no formulário: a conta fica criada, e o Pesquisar abre com ela marcada para fechar a diferença
    toast(r.erro ?? "Não foi possível conciliar. Tente de novo.", "erro");
    setBuscando({ linha, escolher: chave });
  }
  function desvincularLote() {
    setDispensados((d) => new Set([...d, ...comPar.map((p) => p.linha.id)]));
    setSel(new Set());
  }
  async function arquivarLote() {
    if (!marcados.length || lote) return;
    setLote("arquivar");
    const r = await enviar("/api/financeiro/conciliacao/itens", { acao: "arquivar", ids: marcados.map((p) => p.linha.id) });
    setLote("");
    if (!r.ok) { toast(r.erro ?? "Não foi possível arquivar. Tente de novo.", "erro"); return; }
    toast(marcados.length === 1 ? "Lançamento do banco arquivado." : `${marcados.length} lançamentos do banco arquivados.`);
    resolvidas(marcados.map((p) => p.linha.id));
  }

  const regra = comRegra && regraDaLinha(comRegra, rascunhos[comRegra.id] ?? iniciais.get(comRegra.id)!);
  // Celular: sem lançamento marcado, os botões do lote saem (o primeiro par da conciliação sobe)
  const semMarcados = marcados.length ? undefined : "max-md:hidden";
  return (
    <div className="space-y-4" data-aba-pendentes>
      {aviso && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-card border border-atencao/40 bg-atencao-claro px-4 py-2 max-lg:py-2.5 text-sm text-atencao-texto" data-aviso-mes>
          <span>{aviso.texto}</span>
          <Link href={hrefAviso(aviso.mes)} className="inline-flex items-center rounded-lg border border-surface-border bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-alt">Ver conciliações pendentes</Link>
        </div>
      )}

      <div className={cn("card p-4 space-y-4 lg:space-y-3", abas && "pt-1")}>
        {abas}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
            <CaixaPesquisa rotulo="Pesquise o lançamento do banco" className="basis-full sm:basis-auto sm:w-80 max-sm:[&>span:first-child]:sr-only">
              <CampoBusca valor={q} onChange={setQ} placeholder="Descrição ou valor" rotulo="Pesquise o lançamento do banco" />
            </CaixaPesquisa>
            {/* Sempre à vista, apagado sem filtro, como no Conta Azul */}
            <button type="button" onClick={() => { setQ(""); setTipo("TODOS"); }} disabled={!q && tipo === "TODOS"} data-limpar-pendentes
              className={cn("h-10 inline-flex items-center gap-1.5 text-sm font-medium text-acento enabled:hover:underline disabled:opacity-50", !q && tipo === "TODOS" && "max-sm:hidden")}>
              <Trash2 className="w-4 h-4" aria-hidden /> Limpar filtros
            </button>
          </div>
          <Button variant="outline" size="sm" className="max-md:hidden" onClick={onArquivados} data-ver-arquivados><Archive className="w-4 h-4" />Ver lançamentos arquivados</Button>
        </div>

        {!podeConc && (
          <p className="rounded-lg bg-atencao-claro border border-atencao px-3 py-2 text-sm text-atencao-texto" data-so-ver-conciliacao>{SO_VER_CONCILIACAO}</p>
        )}
        {/* Os três quadros e a barra de seleção numa peça só, sem vão, como no Conta Azul */}
        <div className="border border-surface-border" data-quadros-pendentes>
        <div className="grid grid-cols-3" role="tablist" aria-label="Tipo de lançamento do banco">
          {contadores.map((c) => (
            <button key={c.chave} type="button" role="tab" aria-selected={tipo === c.chave} onClick={() => setTipo(c.chave)} data-contador={c.chave}
              className={cn("py-1.5 text-center border-t-2 transition-colors", tipo === c.chave ? "border-primary-600 bg-white" : "border-transparent bg-white hover:bg-surface-alt/40",
                c.chave !== "TODOS" && "border-l border-l-surface-border")}>
              <span className="block text-xs text-ink-muted">{c.rotulo}</span>
              <span className={cn("block text-xl font-semibold tabular-nums", c.cor)}>{c.n}</span>
            </button>
          ))}
        </div>

        <div className={cn("flex flex-wrap items-center justify-between gap-2 border-t border-surface-border px-3 py-2 lg:py-1.5 transition-colors", marcados.length ? "bg-primary-50" : "bg-surface-alt/60")} data-barra-lote={marcados.length}>
          <div className="flex flex-wrap items-center gap-2">
            <input type="checkbox" checked={todosMarcados} disabled={!visiveis.length} aria-label="Selecionar todos"
              onChange={() => setSel(todosMarcados ? new Set() : new Set(visiveis.map((p) => p.linha.id)))} data-selecionar-todos />
            <MenuAcoes rotulo="Selecionar lançamentos" largura="min-w-64" dadosGatilho={{ "data-selecionar-menu": "" }} classeGatilho={BOTAO_BARRA}
              gatilho={<><span>Selecionar<span className="max-sm:sr-only"> lançamentos</span></span><ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => <>
                {(Object.keys(ROTULO_SELECAO) as SelecaoPendentes[]).map((o) => (
                  <ItemMenu key={o} id={`selecao-${o}`} icone={CheckSquare} desabilitado={!idsDaSelecao(itensSelecao, o).length} onClick={() => { fechar(); selecionar(o); }}>{ROTULO_SELECAO[o]}</ItemMenu>
                ))}
                <ItemMenu id="selecao-remover" icone={X} desabilitado={!marcados.length} onClick={() => { fechar(); setSel(new Set()); }}>Remover seleção</ItemMenu>
              </>}
            </MenuAcoes>
            <span className={cn("px-1 text-sm tabular-nums", marcados.length ? "font-semibold text-primary-800" : "text-ink-muted max-sm:hidden")} data-texto-selecao>{textoSelecionados(marcados.map((p) => p.linha))}</span>
            <Button size="sm" className={semMarcados} variant="outline" onClick={conciliarLote} loading={lote === "conciliar"} disabled={!prontos.length || !!lote || !conta.ativo || !podeConc} title={!podeConc ? SEM_PERMISSAO_CONCILIAR : !prontos.length && marcados.some((p) => devolvidas.has(p.linha.id)) ? MSG_DEVOLUCAO.lote : undefined} data-lote-conciliar><Check className="w-4 h-4" />Conciliar</Button>
            <Button size="sm" className={semMarcados} variant="outline" onClick={() => setEditarLote(true)} disabled={!semPar.length || !!lote || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-lote-editar><Pencil className="w-4 h-4" />Editar</Button>
            <Button size="sm" className={semMarcados} variant="outline" onClick={desvincularLote} disabled={!comPar.length || !!lote} data-lote-desvincular><Unlink className="w-4 h-4" />Desvincular</Button>
            <Button size="sm" className={semMarcados} variant="outline" onClick={arquivarLote} loading={lote === "arquivar"} disabled={!marcados.length || !!lote || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-lote-arquivar><Archive className="w-4 h-4" />Arquivar</Button>
          </div>
          <MenuAcoes rotulo="Ordenar" largura="min-w-64" dadosGatilho={{ "data-ordenar": "menu" }}
            classeGatilho={BOTAO_BARRA}
            gatilho={<><ArrowDownUp className="w-4 h-4" />Ordenar</>}>
            {(fechar) => (Object.keys(ROTULO_ORDEM) as OrdemPendentes[]).map((o) => (
              <ItemMenu key={o} id={`ordem-${o}`} icone={o === ordem ? Check : Vazio} onClick={() => { fechar(); setOrdem(o); }} className={o === ordem ? "font-semibold text-primary-700" : undefined}>{ROTULO_ORDEM[o]}</ItemMenu>
            ))}
          </MenuAcoes>
        </div>
        </div>

        {visiveis.length === 0 ? (
          pares.length
            ? <SemResultado frase="Nenhum lançamento do banco com estes filtros." onLimpar={() => { setQ(""); setTipo("TODOS"); }} data-sem-pendentes />
            : <PrimeiraVez frase="Nenhum lançamento do banco pendente neste mês." data-sem-pendentes />
        ) : (
          <div className="space-y-4 lg:space-y-3">
            <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.25fr)] gap-4 text-sm font-semibold text-ink">
              <span>Lançamentos do banco</span><span /><span>Lançamentos do Frivo</span>
            </div>
            <CadastrosCompartilhados><ComJuros.Provider value={juros}>
            {visiveis.slice(0, desenhar).map((p) => (
              <ParConciliacao key={p.linha.id} conta={conta} linha={p.linha} outroLado={devolucoes.get(p.linha.id)} achado={parDe(p)} hoje={hoje} outras={outras}
                categorias={categorias.itens} centros={centros.itens} sugestao={sugestoes[p.linha.id] ?? null}
                rascunho={rascunhoDe(p)} descricaoInicial={iniciais.get(p.linha.id)!.descricao} podeConc={podeConc} podeLancar={podeLancar} selecionado={sel.has(p.linha.id)}
                onRascunho={mudarRascunho} onSelecionar={alternar} onBuscar={buscar} onDesvincular={desvincular} onEditar={setEditando} onCompletar={setCompletando} onRegra={setComRegra} aoMudar={atualizar} onResolvida={resolvida} />
            ))}
            </ComJuros.Provider></CadastrosCompartilhados>
            {desenhar < visiveis.length && <p className="py-2 text-center text-sm text-ink-muted" role="status" data-completando>Carregando mais {visiveis.length - desenhar}…</p>}
          </div>
        )}
      </div>
      <BuscarLancamento linha={buscando?.linha ?? null} escolher={buscando?.escolher} revisar={buscando?.revisar} conta={conta} contas={contas} hoje={hoje} podeLancar={podeLancar}
        onFechar={() => { setBuscando(null); if (buscando?.escolher) router.refresh(); }} onConciliado={() => { const feita = buscando?.linha.id; setBuscando(null); if (feita) resolvida(feita); else atualizar(); }} />
      <EditarEmLote aberto={editarLote} entradas={semPar.filter((p) => tipoDaLinha(p.linha) === "ENTRADA").length} saidas={semPar.filter((p) => tipoDaLinha(p.linha) === "SAIDA").length} comPar={comPar.length}
        categorias={categorias.itens} centros={centros.itens} onFechar={() => setEditarLote(false)} onAplicar={aplicarEmLote} />
      <RegraDaLinha inicial={regra} onFechar={() => setComRegra(null)} onSalva={() => { setComRegra(null); router.refresh(); }} />
      <EditarEncontrado candidato={editando} onFechar={() => setEditando(null)} onAlterada={() => router.refresh()} />
      <NovoLancamentoNoPainel entrada={!!completando && tipoDaLinha(completando) === "ENTRADA"} campos={completando && camposDoRascunho(completando, rascunhos[completando.id] ?? iniciais.get(completando.id)!, conta.id)}
        onVoltar={() => setCompletando(null)} onCriada={(id) => { if (completando) void conciliarCriada(completando, id); }} />
    </div>
  );
}

