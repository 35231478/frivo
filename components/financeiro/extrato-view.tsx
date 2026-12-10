"use client";

import { useEffect, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownCircle, ArrowUpCircle, ChevronDown, Download, Plus, Printer, Sigma, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { statusVisualPagar, statusVisualReceber } from "@/lib/financeiro-status";
import { ROTULO_SITUACAO_EXTRATO, type CardExtrato, type LinhaExtrato, type SituacaoExtrato, type TotaisExtrato } from "@/lib/financeiro/extrato";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, CardResumo, GradeCards, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros, FiltroBusca, inputFiltro } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { ResumoLancamento } from "@/components/financeiro/resumo-lancamento";

/** Uma linha do extrato já pronta para a tela (sem o que a tela não usa) */
export type LinhaExtratoTela = Pick<LinhaExtrato,
  "id" | "origem" | "tipo" | "dia" | "valor" | "saldo" | "realizada" | "situacao" | "status" | "numero" | "descricao" | "nome"
  | "href" | "categoriaId" | "categoria" | "centroCustoId" | "contaBancariaId" | "parcial">;

export interface FiltrosExtratoTela { q: string; card: string; categoria: string; centro: string; situacao: string; tipo: string }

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
  total: number; pagina: number; porPagina: number;
  ordem: "asc" | "desc";
  saldoAnterior: number;
  saldoFinal: number;
  /** Nova receita (Contas a receber) e abrir a receita na lista dela */
  podeReceber: boolean;
  /** Abrir a despesa (Contas a pagar) */
  podeVerPagar: boolean;
}

/** Selo e cor da situação (os mesmos das listas de receber e pagar) */
function selo(l: Pick<LinhaExtratoTela, "situacao" | "status" | "dia" | "tipo">) {
  if (l.situacao === "SALDO_INICIAL") return null;
  if (l.situacao === "RECEBIDO") return statusVisualReceber("RECEBIDO", null);
  if (l.situacao === "PAGO") return statusVisualPagar("PAGO_TOTAL", null);
  return l.tipo === "ENTRADA" ? statusVisualReceber(l.status ?? "A_RECEBER", l.dia) : statusVisualPagar("PENDENTE", l.dia);
}

/** As situações do filtro (sem o saldo inicial, que não é lançamento) */
const SITUACOES = (Object.keys(ROTULO_SITUACAO_EXTRATO) as SituacaoExtrato[]).filter((v) => v !== "SALDO_INICIAL").map((v) => ({ v, l: ROTULO_SITUACAO_EXTRATO[v] }));

const CARDS: { key: CardExtrato | "TOTAL"; rotulo: string; icone: ComponentType<{ className?: string }>; cor: string; dica: string }[] = [
  { key: "RECEITAS_ABERTO", rotulo: "Receitas em aberto", icone: ArrowDownCircle, cor: "text-primary-600", dica: "O que falta receber das contas a receber com data no período. A vencida em aberto entra no período de hoje." },
  { key: "RECEITAS_REALIZADAS", rotulo: "Receitas realizadas", icone: TrendingUp, cor: "text-success-600", dica: "O dinheiro que entrou no período, pela data de cada recebimento." },
  { key: "DESPESAS_ABERTO", rotulo: "Despesas em aberto", icone: ArrowUpCircle, cor: "text-atencao-texto", dica: "O que falta pagar das contas a pagar com data no período. A vencida em aberto entra no período de hoje." },
  { key: "DESPESAS_REALIZADAS", rotulo: "Despesas realizadas", icone: TrendingDown, cor: "text-atrasado", dica: "O dinheiro que saiu no período, pela data de cada pagamento." },
  { key: "TOTAL", rotulo: "Total do período", icone: Sigma, cor: "text-ink", dica: "Receitas menos despesas do período, em aberto e realizadas." },
];

export function ExtratoView(p: ExtratoViewProps) {
  const { linhas, totais, periodo, filtros, categorias, centros, total, pagina, porPagina, ordem } = p;
  const router = useRouter();
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "extrato", qAtual: filtros.q });
  const card = filtros.card;
  const hrefReceita = "/financeiro/contas-receber/nova";
  const hrefDespesa = "/financeiro/contas-pagar/nova";

  // Atalhos do Nova (como no Conta Azul): Alt+R receita, Alt+D despesa
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "r" && p.podeReceber) { e.preventDefault(); router.push(hrefReceita); }
      if (k === "d") { e.preventDefault(); router.push(hrefDespesa); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, p.podeReceber]);

  const query = () => (typeof window === "undefined" ? "" : window.location.search);
  const exportar = () => { window.location.href = `/api/financeiro/extrato/exportar${query()}`; };
  const imprimir = () => { window.open(`/financeiro/extrato/imprimir${query()}`, "_blank", "noopener"); };

  const nomeCentro = (id: string | null) => (id ? centros.find((c) => c.id === id)?.nome ?? null : null);
  const nomeConta = (id: string | null) => (id ? p.contas.find((c) => c.id === id)?.nome ?? "" : "(Em branco)");
  const hrefLinha = (l: LinhaExtratoTela) =>
    !l.href ? undefined : l.tipo === "ENTRADA" ? (p.podeReceber ? l.href : undefined) : (p.podeVerPagar ? l.href : undefined);
  const sel = (k: keyof FiltrosExtratoTela) => ({
    value: filtros[k], onChange: (e: React.ChangeEvent<HTMLSelectElement>) => navegar({ [k]: e.target.value || null }),
    className: inputFiltro(filtros[k]), "data-filtro": k,
  });
  const valorCls = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "text-atrasado" : "text-ink");
  const valorTexto = (l: LinhaExtratoTela) => (l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor);
  const saldoCls = (l: LinhaExtratoTela) => (l.realizada ? (l.saldo < 0 ? "text-atrasado" : "text-ink") : "text-ink-subtle");

  const Situacao = ({ l }: { l: LinhaExtratoTela }) => {
    const s = selo(l);
    if (!s) return <span className="text-ink-subtle">{ROTULO_SITUACAO_EXTRATO.SALDO_INICIAL}</span>;
    return <span className={cn("inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", s.classe)} data-situacao={l.situacao}>{s.label}</span>;
  };
  const Resumo = ({ l }: { l: LinhaExtratoTela }) => (
    <ResumoLancamento numero={l.numero} descricao={l.descricao} conta={l} categorias={categorias} centro={nomeCentro(l.centroCustoId)} nome={l.nome} />
  );

  const comFiltro = !!(filtros.q || filtros.card || filtros.categoria || filtros.centro || filtros.situacao || filtros.tipo);
  const Vazio = () => (
    <div className="flex flex-col items-center gap-2 py-10 text-center" data-lista-vazia>
      <p className="text-sm font-medium text-ink">{comFiltro ? "Nenhum lançamento com estes filtros" : "Nenhum lançamento no período"}</p>
    </div>
  );

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><Wallet className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Extrato</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <MenuAcoes rotulo="Nova" largura="w-56" dadosGatilho={{ "data-nova": "menu" }}
            classeGatilho="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm"
            gatilho={<><Plus className="w-4 h-4" /> Nova <ChevronDown className="w-4 h-4" /></>}>
            {() => (
              <>
                {p.podeReceber && <ItemMenu id="nova-receita" icone={TrendingUp} href={hrefReceita}><span className="flex-1">Receita</span><kbd className="text-[11px] text-ink-subtle">Alt+R</kbd></ItemMenu>}
                <ItemMenu id="nova-despesa" icone={TrendingDown} href={hrefDespesa}><span className="flex-1">Despesa</span><kbd className="text-[11px] text-ink-subtle">Alt+D</kbd></ItemMenu>
              </>
            )}
          </MenuAcoes>
          <button type="button" onClick={exportar} className={botao} data-exportar-extrato><Download className="w-4 h-4" /> Exportar</button>
          <button type="button" onClick={imprimir} className={botao} data-imprimir-extrato><Printer className="w-4 h-4" /> Imprimir</button>
        </div>
      </div>

      <BarraFiltros
        periodo={<BarraPeriodo periodo={periodo} navegar={navegar} dica="Pela data do movimento: a do dinheiro, e a do vencimento no que está em aberto (a vencida em aberto entra hoje)." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no extrato" carregando={pendente} />}
        campos={<SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />}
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
          { id: "situacao", label: "Situação", params: ["situacao"], render: () => (
            <select {...sel("situacao")} aria-label="Situação">
              <option value="">Todas</option>
              {SITUACOES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </select>
          ) },
          { id: "tipo", label: "Tipo", params: ["tipo"], render: () => (
            <select {...sel("tipo")} aria-label="Tipo">
              <option value="">Todos</option>
              <option value="RECEITA">Receita</option>
              <option value="DESPESA">Despesa</option>
            </select>
          ) },
        ]}
      />

      <GradeCards colunas={5}>
        {CARDS.map((c) => {
          const t = c.key === "TOTAL" ? totais.total
            : { RECEITAS_ABERTO: totais.receitasEmAberto, RECEITAS_REALIZADAS: totais.receitasRealizadas, DESPESAS_ABERTO: totais.despesasEmAberto, DESPESAS_REALIZADAS: totais.despesasRealizadas }[c.key];
          return (
            <CardResumo key={c.key} id={c.key} rotulo={c.rotulo} icone={c.icone} cor={c.cor} dica={c.dica} v={t.v} q={t.q} unidade={["lançamento", "lançamentos"]}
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
              { id: "data", titulo: "Data", largura: 96, obrigatoria: true, ordenar: "data" },
              { id: "resumo", titulo: "Resumo do lançamento", obrigatoria: true },
              { id: "conta", titulo: "Conta", largura: 150, classe: "truncate" },
              { id: "situacao", titulo: "Situação", largura: 132 },
              { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
              { id: "saldo", titulo: "Saldo (R$)", alinhar: "direita", largura: 128, dica: "O saldo das contas escolhidas depois do lançamento. Em cinza, o saldo projetado com o que está em aberto." },
            ]}
            cartoes={(
              <ul className="divide-y divide-surface-border" data-cartoes-extrato>
                {linhas.map((l) => {
                  const href = hrefLinha(l);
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
                      {href ? <Link href={href} className="block px-4 py-3 space-y-1">{corpo}</Link> : <div className="px-4 py-3 space-y-1">{corpo}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={linhas.map((l) => ({
              id: l.id,
              href: hrefLinha(l),
              atributos: { "data-linha-extrato": l.id, "data-realizada": l.realizada ? "" : undefined },
              classe: l.situacao === "VENCIDO" ? "even:bg-atrasado-claro bg-atrasado-claro hover:bg-atrasado-claro/70" : undefined,
              celulas: {
                data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(l.dia)}</span>,
                resumo: <Resumo l={l} />,
                conta: <span className={PLANILHA.apagado} title={nomeConta(l.contaBancariaId)} data-conta={l.contaBancariaId ?? "branco"}>{nomeConta(l.contaBancariaId)}</span>,
                situacao: <Situacao l={l} />,
                valor: <span className={cn(PLANILHA.numero, "font-semibold", valorCls(l))} data-valor>{valorTexto(l)}</span>,
                saldo: <span className={cn(PLANILHA.numero, saldoCls(l))} data-saldo>{valorSemMoeda(l.saldo)}</span>,
              },
            }))}
          />
        )}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 space-y-2">
          <p className="text-sm text-ink-muted" data-saldos-periodo>
            Saldo anterior: <strong className="text-ink tabular-nums" data-saldo-anterior>{formatarMoeda(p.saldoAnterior)}</strong>
            <span className="mx-2 text-ink-subtle">·</span>
            Saldo no fim do período: <strong className="text-ink tabular-nums" data-saldo-final>{formatarMoeda(p.saldoFinal)}</strong>
          </p>
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo="lançamentos" />
        </div>
      </div>
    </div>
  );
}
