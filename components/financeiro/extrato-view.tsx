"use client";

import { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, ChevronDown, Download, Pencil, Plus, Printer, Sigma, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { statusVisualPagar, statusVisualReceber } from "@/lib/financeiro-status";
import { etiquetaDaLinha, pessoaDaLinha, ROTULO_SITUACAO_EXTRATO, ROTULO_TIPO_EXTRATO, tipoDaLinha, type CardExtrato, type LinhaExtrato, type SituacaoExtrato, type TotaisExtrato } from "@/lib/financeiro/extrato";
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, CardResumo, GradeCards, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros, FiltroBusca, inputFiltro } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { transferenciaDaLinha } from "@/lib/financeiro/transferencias";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { ResumoLancamento } from "@/components/financeiro/resumo-lancamento";

/** Uma linha do extrato já pronta para a tela (sem o que a tela não usa) */
export type LinhaExtratoTela = Pick<LinhaExtrato,
  "id" | "origem" | "tipo" | "dia" | "valor" | "saldo" | "realizada" | "situacao" | "numero" | "descricao" | "nome" | "parcela"
  | "href" | "categoriaId" | "categoria" | "centroCustoId">;

export interface FiltrosExtratoTela { q: string; card: string; categoria: string; centro: string; pessoa: string; situacao: string; tipo: string }

interface Opcao { id: string; nome: string; ativo: boolean }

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
  contaTravada?: { id: string };
}

/** Selo e cor da situação (as cores das listas de receber e pagar) */
function selo(l: Pick<LinhaExtratoTela, "situacao" | "dia" | "tipo">) {
  if (l.situacao === "SALDO_INICIAL") return null;
  if (l.situacao === "RECEBIDO") return statusVisualReceber("RECEBIDO", null);
  if (l.situacao === "PAGO") return statusVisualPagar("PAGO_TOTAL", null);
  if (l.situacao === "VENCIDO") return statusVisualPagar("PENDENTE", l.dia);
  if (l.situacao === "TRANSFERIDO") return { label: ROTULO_SITUACAO_EXTRATO.TRANSFERIDO, classe: "bg-acento-claro text-acento" };
  return { label: ROTULO_SITUACAO_EXTRATO.EM_ABERTO, classe: "bg-atencao-claro text-atencao-texto" };
}

/** As situações do filtro (sem o saldo inicial, que não é lançamento) */
const SITUACOES = (Object.keys(ROTULO_SITUACAO_EXTRATO) as SituacaoExtrato[]).filter((v) => v !== "SALDO_INICIAL").map((v) => ({ v, l: ROTULO_SITUACAO_EXTRATO[v] }));

const CARDS: { key: CardExtrato | "TOTAL"; rotulo: string; icone: ComponentType<{ className?: string }>; cor: string }[] = [
  { key: "RECEITAS_ABERTO", rotulo: "Receitas em aberto", icone: ArrowDownCircle, cor: "text-primary-600" },
  { key: "RECEITAS_REALIZADAS", rotulo: "Receitas realizadas", icone: TrendingUp, cor: "text-success-600" },
  { key: "DESPESAS_ABERTO", rotulo: "Despesas em aberto", icone: ArrowUpCircle, cor: "text-atencao-texto" },
  { key: "DESPESAS_REALIZADAS", rotulo: "Despesas realizadas", icone: TrendingDown, cor: "text-atrasado" },
  { key: "TOTAL", rotulo: "Total do período", icone: Sigma, cor: "text-ink" },
];

export function ExtratoView(p: ExtratoViewProps) {
  const { linhas, totais, periodo, filtros, categorias, centros, total, pagina, porPagina, ordem } = p;
  const router = useRouter();
  const travada = p.contaTravada?.id ?? null;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: travada ? "conta-financeira" : "extrato", qAtual: filtros.q });
  const card = filtros.card;
  const hrefReceita = "/financeiro/contas-receber/nova";
  const hrefDespesa = "/financeiro/contas-pagar/nova";
  // A gaveta da transferência: "nova" ou o id da que está sendo editada (null = fechada)
  const [transferencia, setTransferencia] = useState<string | null>(null);
  const faixa = periodo.dias?.de && periodo.dias?.ate ? `${formatarData(periodo.dias.de)} a ${formatarData(periodo.dias.ate)}` : periodo.rotulo;

  // Atalhos do Nova (como no Conta Azul): Alt+R receita, Alt+D despesa
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "r" && p.podeReceber) { e.preventDefault(); router.push(hrefReceita); }
      if (k === "d") { e.preventDefault(); router.push(hrefDespesa); }
      if (k === "t") { e.preventDefault(); setTransferencia("nova"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, p.podeReceber]);

  const query = () => {
    if (typeof window === "undefined") return "";
    if (!travada) return window.location.search;
    const sp = new URLSearchParams(window.location.search);
    sp.set("contas", travada);
    return `?${sp.toString()}`;
  };
  const exportar = () => { window.location.href = `/api/financeiro/extrato/exportar${query()}`; };
  const imprimir = () => { window.open(`/financeiro/extrato/imprimir${query()}`, "_blank", "noopener"); };

  const nomeCentro = (id: string | null) => (id ? centros.find((c) => c.id === id)?.nome ?? "" : "");
  const hrefLinha = (l: LinhaExtratoTela) =>
    !l.href ? undefined : l.tipo === "ENTRADA" ? (p.podeReceber ? l.href : undefined) : (p.podeVerPagar ? l.href : undefined);
  const sel = (k: keyof FiltrosExtratoTela) => ({
    value: filtros[k], onChange: (e: React.ChangeEvent<HTMLSelectElement>) => navegar({ [k]: e.target.value || null }),
    className: inputFiltro(filtros[k]), "data-filtro": k,
  });
  const valorCls = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "text-atrasado" : "text-ink");
  const valorTexto = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor);
  const saldoCls = (l: LinhaExtratoTela) => (l.realizada ? (l.saldo < 0 ? "text-atrasado" : "text-ink") : "text-ink-subtle");
  const tipoTexto = (l: LinhaExtratoTela) => (l.origem === "SALDO_INICIAL" ? "" : ROTULO_TIPO_EXTRATO[tipoDaLinha(l)]);
  const idTransferencia = (l: LinhaExtratoTela) => (l.origem === "TRANSFERENCIA" ? transferenciaDaLinha(l.id) : null);

  async function excluirTransferencia(id: string) {
    if (!(await confirmar({ mensagem: "Excluir esta transferência? Ela sai do saldo das duas contas.", perigo: true, confirmarTexto: "Excluir", cancelarTexto: "Voltar" }))) return;
    const res = await fetch(`/api/financeiro/transferencias/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir a transferência.", "erro"); return; }
    toast("Transferência excluída.");
    router.refresh();
  }
  // As ações da linha: por enquanto, só a transferência tem (as das receitas e despesas vêm com as ações em lote)
  const Acoes = ({ l }: { l: LinhaExtratoTela }) => {
    const id = idTransferencia(l);
    if (!id) return null;
    return (
      <MenuAcoes rotulo="Ações da transferência" largura="w-56">
        {(fechar) => (
          <>
            <ItemMenu id="editar-transferencia" icone={Pencil} onClick={() => { fechar(); setTransferencia(id); }}>Editar transferência</ItemMenu>
            <ItemMenu id="excluir-transferencia" icone={Trash2} perigo onClick={() => { fechar(); void excluirTransferencia(id); }}>Excluir transferência</ItemMenu>
          </>
        )}
      </MenuAcoes>
    );
  };

  const Situacao = ({ l }: { l: LinhaExtratoTela }) => {
    const s = selo(l);
    if (!s) return <span className="text-ink-subtle">{ROTULO_SITUACAO_EXTRATO.SALDO_INICIAL}</span>;
    return <span className={cn("inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", s.classe)} data-situacao={l.situacao}>{s.label}</span>;
  };
  const Resumo = ({ l }: { l: LinhaExtratoTela }) => (
    <ResumoLancamento descricao={l.descricao} parcela={l.parcela} conta={l} categorias={categorias} nome={l.nome}
      etiqueta={etiquetaDaLinha(l)} />
  );

  const comFiltro = !!(filtros.q || filtros.card || filtros.categoria || filtros.centro || filtros.pessoa || filtros.situacao || filtros.tipo);
  const Vazio = () => (
    <div className="flex flex-col items-center gap-2 py-10 text-center" data-lista-vazia>
      <p className="text-sm font-medium text-ink">{comFiltro ? "Nenhum lançamento com estes filtros" : "Nenhum lançamento no período"}</p>
    </div>
  );

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-3 flex-wrap", travada ? "justify-end" : "justify-between")}>
        {!travada && (
          <div className="flex items-center gap-3">
            <div className="p-2 bg-surface-alt rounded-lg"><Wallet className="w-5 h-5 text-ink-muted" /></div>
            <h1 className="page-title">Extrato</h1>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <MenuAcoes rotulo="Nova" largura="w-56" dadosGatilho={{ "data-nova": "menu" }}
            classeGatilho="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm"
            gatilho={<><Plus className="w-4 h-4" /> Nova <ChevronDown className="w-4 h-4" /></>}>
            {(fechar) => (
              <>
                {p.podeReceber && <ItemMenu id="nova-receita" icone={TrendingUp} href={hrefReceita}><span className="flex-1">Receita</span><kbd className="text-[11px] text-ink-subtle">Alt+R</kbd></ItemMenu>}
                <ItemMenu id="nova-despesa" icone={TrendingDown} href={hrefDespesa}><span className="flex-1">Despesa</span><kbd className="text-[11px] text-ink-subtle">Alt+D</kbd></ItemMenu>
                <ItemMenu id="nova-transferencia" icone={ArrowLeftRight} className="text-left" onClick={() => { fechar(); setTransferencia("nova"); }}><span className="flex-1">Transferência</span><kbd className="text-[11px] text-ink-subtle">Alt+T</kbd></ItemMenu>
              </>
            )}
          </MenuAcoes>
          <button type="button" onClick={exportar} className={botao} data-exportar-extrato><Download className="w-4 h-4" /> Exportar</button>
          <button type="button" onClick={imprimir} className={botao} data-imprimir-extrato><Printer className="w-4 h-4" /> Imprimir</button>
        </div>
      </div>

      <BarraFiltros
        periodo={travada ? undefined : <BarraPeriodo periodo={periodo} navegar={navegar} />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no extrato" carregando={pendente} />}
        campos={travada ? undefined : <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />}
        navegar={navegar}
        filtros={[
          { id: "categoria", label: "Categoria", params: ["categoria"], render: () => (
            <FiltroBusca param="categoria" rotulo="Categoria" vazio="Todas" valor={filtros.categoria} onChange={(v) => navegar({ categoria: v || null })}
              opcoes={categorias.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativa)` }))} />
          ) },
          { id: "centro", label: "Centro de custo", params: ["centro"], render: () => (
            <FiltroBusca param="centro" rotulo="Centro de custo" valor={filtros.centro} onChange={(v) => navegar({ centro: v || null })}
              opcoes={centros.map((x) => ({ value: x.id, label: x.ativo ? x.nome : `${x.nome} (inativo)` }))} />
          ) },
          { id: "pessoa", label: "Cliente/Fornecedor", params: ["pessoa"], render: () => (
            <FiltroBusca param="pessoa" rotulo="Cliente/Fornecedor" valor={filtros.pessoa} onChange={(v) => navegar({ pessoa: v || null })}
              opcoes={p.pessoas.map((x) => ({ value: x, label: x }))} />
          ) },
          { id: "situacao", label: "Situação", params: ["situacao"], render: () => (
            <select {...sel("situacao")} aria-label="Situação">
              <option value="">Todas</option>
              {SITUACOES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </select>
          ) },
          { id: "tipo", label: "Tipo", params: ["tipo"], render: () => (
            <select {...sel("tipo")} aria-label="Tipo">
              <option value="">Todos</option>
              {(Object.keys(ROTULO_TIPO_EXTRATO) as (keyof typeof ROTULO_TIPO_EXTRATO)[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_EXTRATO[t]}</option>)}
            </select>
          ) },
        ]}
      />

      <GradeCards colunas={5}>
        {CARDS.map((c) => {
          const t = c.key === "TOTAL" ? totais.total
            : { RECEITAS_ABERTO: totais.receitasEmAberto, RECEITAS_REALIZADAS: totais.receitasRealizadas, DESPESAS_ABERTO: totais.despesasEmAberto, DESPESAS_REALIZADAS: totais.despesasRealizadas }[c.key];
          return (
            <CardResumo key={c.key} id={c.key} rotulo={c.rotulo} icone={c.icone} cor={c.cor} v={t.v} q={t.q} unidade={["lançamento", "lançamentos"]}
              dica={c.key === "TOTAL" ? `Receitas menos despesas do período, de ${faixa}.` : undefined}
              ativo={card === c.key} onClick={c.key === "TOTAL" ? undefined : () => navegar({ card: card === c.key ? null : c.key })} />
          );
        })}
      </GradeCards>

      <div className="card overflow-hidden">
        {linhas.length === 0 ? <Vazio /> : (
          <TabelaPro
            tela="extrato"
            atributos={{ "data-tabela-extrato": true }}
            ordenacao={{ ativa: "data", dir: ordem, onOrdenar: () => navegar({ ordem: ordem === "asc" ? "desc" : null }) }}
            colunas={[
              // As 14 do Conta Azul, na ordem dele: as 5 primeiras marcadas; as outras no menu "Colunas" (as que o Frivo já tem)
              { id: "data", titulo: "Data", largura: 96, obrigatoria: true, ordenar: "data" },
              { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true, dica: "A descrição do lançamento, a categoria e o cliente ou fornecedor." },
              { id: "situacao", titulo: "Situação", largura: 132 },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
              { id: "saldo", titulo: "Saldo (R$)", alinhar: "direita", largura: 128, dica: "O saldo inicial das contas escolhidas mais o que entrou, menos o que saiu. Em cinza, com o que está em aberto. O que está em aberto e já venceu não entra." },
              { id: "descricao", titulo: "Descrição", largura: 200, classe: "truncate", oculta: true },
              { id: "pessoa", titulo: "Cliente/Fornecedor", largura: 180, classe: "truncate", oculta: true },
              { id: "categoria", titulo: "Categoria", largura: 150, classe: "truncate", oculta: true },
              { id: "centro", titulo: "Centro de custo", largura: 140, classe: "truncate", oculta: true },
              { id: "tipo", titulo: "Tipo", largura: 90, oculta: true },
              { id: "codigo", titulo: "Código de referência", largura: 120, classe: "truncate", oculta: true, dica: "O número da conta no Frivo." },
              { id: "acoes", titulo: "Ações", semTitulo: true, fixa: true, grudada: true, largura: 48, alinhar: "centro" },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-extrato>
                {linhas.map((l) => {
                  const href = hrefLinha(l);
                  const idT = idTransferencia(l);
                  const corpo = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-ink-muted tabular-nums">{formatarData(l.dia)}</span>
                        <Situacao l={l} />
                      </div>
                      <Resumo l={l} />
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className={cn("font-semibold tabular-nums", valorCls(l))} data-valor>{valorTexto(l)}</span>
                        <span className={cn("tabular-nums", saldoCls(l))} data-saldo>Saldo {valorSemMoeda(l.saldo)}</span>
                      </div>
                    </>
                  );
                  return (
                    <li key={l.id} data-cartao-linha={l.id}>
                      {href ? <Link href={href} className="block px-4 py-3 space-y-1">{corpo}</Link>
                        : idT ? (
                          <div className="flex items-start">
                            <button type="button" onClick={() => setTransferencia(idT)} className="flex-1 min-w-0 text-left pl-4 py-3 space-y-1">{corpo}</button>
                            <div className="px-1 py-2"><Acoes l={l} /></div>
                          </div>
                        )
                        : <div className="px-4 py-3 space-y-1">{corpo}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: hrefLinha(l),
              aoAbrir: idTransferencia(l) ? () => setTransferencia(idTransferencia(l)) : undefined,
              atributos: { "data-linha-extrato": l.id, "data-realizada": l.realizada ? "" : undefined },
              classe: l.situacao === "VENCIDO" ? "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70" : undefined,
              celulas: {
                data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(l.dia)}</span>,
                resumo: <Resumo l={l} />,
                situacao: <Situacao l={l} />,
                valor: <span className={cn(PLANILHA.numero, "font-semibold", valorCls(l))} data-valor>{valorTexto(l)}</span>,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(l))} data-saldo>{valorSemMoeda(l.saldo)}</span>,
                descricao: <span title={l.descricao}>{l.descricao}</span>,
                pessoa: <span className={PLANILHA.apagado} title={pessoaDaLinha(l)}>{pessoaDaLinha(l)}</span>,
                categoria: <span className={PLANILHA.apagado}>{categoriaDaConta(l, categorias)?.nome ?? ""}</span>,
                centro: <span className={PLANILHA.apagado}>{nomeCentro(l.centroCustoId)}</span>,
                tipo: <span className={PLANILHA.apagado}>{tipoTexto(l)}</span>,
                codigo: <span className={PLANILHA.codigo}>{l.numero}</span>,
                acoes: <Acoes l={l} />,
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
      </div>

      <TransferenciaGaveta aberto={!!transferencia} onFechar={() => setTransferencia(null)} editarId={transferencia === "nova" ? null : transferencia}
        contas={p.contasTransferencia} hoje={p.hoje} />
    </div>
  );
}
