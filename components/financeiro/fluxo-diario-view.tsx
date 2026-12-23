"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, ChevronDown, Download, FileSpreadsheet, FileText, PieChart, TrendingUp } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { rotuloMes, type PeriodoTela } from "@/lib/periodo";
import { hrefDiaNoExtrato, hrefFluxoDiario, type DiaFluxo, type TotaisFluxo } from "@/lib/financeiro/fluxo-diario";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { SeletorContas } from "@/components/financeiro/seletor-contas";
import { GraficoFluxoDiario } from "@/components/financeiro/grafico-fluxo-diario";
import { MenuNovoLancamento } from "@/components/financeiro/menu-novo-lancamento";
import { TransferenciaGaveta, type ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { AlternarVisaoFluxo } from "@/components/financeiro/alternar-visao-fluxo";
import { hrefFluxoMensal } from "@/lib/financeiro/fluxo-mensal";
import { hrefAnalise } from "@/lib/financeiro/analise-categorias";

export interface FluxoDiarioViewProps {
  /** "AAAA-MM" */
  mes: string;
  periodo: PeriodoTela;
  dias: DiaFluxo[];
  totais: TotaisFluxo;
  saldoAnterior: number;
  saldoFinal: number;
  vazio: boolean;
  /** As contas ativas (o seletor) e as escolhidas (ids e "branco") */
  contas: { id: string; nome: string }[];
  escolhidas: string[];
  /** O `contas` da URL (vazio = todas) */
  contasParam: string;
  podeReceber: boolean;
  contasTransferencia: ContaTransferencia[];
  hoje: string;
  /** Quanto do previsto do mês vem de Pedidos de compra em aberto */
  comprasPrevistas?: number;
}

/** As quatro colunas de valor, na ordem do Conta Azul */
const COLUNAS: { id: keyof TotaisFluxo; titulo: string; saida?: boolean }[] = [
  { id: "recebimentos", titulo: "Recebimentos (R$)" },
  { id: "pagamentos", titulo: "Pagamentos (R$)", saida: true },
  { id: "transferenciasEntrada", titulo: "Transferências (entrada) (R$)" },
  { id: "transferenciasSaida", titulo: "Transferências (saída) (R$)", saida: true },
];

/** Dias seguidos sem movimento (no celular, viram uma linha só) */
type Bloco = { tipo: "dia"; d: DiaFluxo } | { tipo: "vazios"; de: DiaFluxo; ate: DiaFluxo };
function blocos(dias: DiaFluxo[]): Bloco[] {
  const lista: Bloco[] = [];
  for (const d of dias) {
    const ultimo = lista[lista.length - 1];
    if (d.movimentos > 0 || d.ehHoje) lista.push({ tipo: "dia", d });
    else if (ultimo?.tipo === "vazios") ultimo.ate = d;
    else lista.push({ tipo: "vazios", de: d, ate: d });
  }
  return lista;
}

/**
 * Fluxo de caixa diário (docs/fluxo-extrato/proposta.md, Parte 4.1), como o do Conta Azul: o mês, o filtro de conta,
 * o gráfico e a tabela com um dia por linha. Até hoje, o realizado; de hoje em diante, também o previsto (em cinza).
 * Clicar num dia abre o extrato daquele dia com o mesmo filtro de conta.
 */
export function FluxoDiarioView(p: FluxoDiarioViewProps) {
  const router = useRouter();
  const [transferencia, setTransferencia] = useState(false);
  const novaTransferencia = useCallback(() => setTransferencia(true), []);
  const navegar = (m: Record<string, string | null>) => {
    const mes = m.mes !== undefined ? m.mes ?? p.mes : p.mes;
    const contas = m.contas !== undefined ? m.contas : p.contasParam || null;
    router.push(hrefFluxoDiario(mes, contas));
  };
  const query = () => `?mes=${p.mes}${p.contasParam ? `&contas=${encodeURIComponent(p.contasParam)}` : ""}`;
  const numero = (v: number, saida?: boolean) => (v ? (saida ? "-" : "") + valorSemMoeda(v) : "");
  const corDia = (d: DiaFluxo) => (d.ehHoje ? "font-semibold text-ink" : d.futuro ? "text-ink-subtle" : "text-ink");
  const corSaldo = (d: DiaFluxo) => (d.futuro ? "text-ink-subtle" : d.saldoFinal < 0 ? "text-atrasado" : "text-ink");
  const nomeMes = rotuloMes(p.mes).toLowerCase();
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><TrendingUp className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Fluxo de caixa diário</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <MenuAcoes rotulo="Acessar relatório avançado" largura="min-w-56" dadosGatilho={{ "data-relatorio-avancado": "menu" }} classeGatilho={botao}
          gatilho={<><BarChart3 className="w-4 h-4" /> Acessar relatório avançado <ChevronDown className="w-4 h-4" /></>}>
          {() => <ItemMenu id="analise-categorias" icone={PieChart} href={hrefAnalise({ mes: p.mes, contas: p.contasParam || null })}>Análise por categorias</ItemMenu>}
        </MenuAcoes>
        <MenuAcoes rotulo="Exportar" largura="min-w-48" dadosGatilho={{ "data-exportar": "menu" }} classeGatilho={botao}
          gatilho={<><Download className="w-4 h-4" /> Exportar <ChevronDown className="w-4 h-4" /></>}>
          {(fechar) => (
            <>
              <ItemMenu id="exportar-planilha" icone={FileSpreadsheet} href={`/api/financeiro/fluxo-caixa/exportar${query()}`} download>Planilha</ItemMenu>
              <ItemMenu id="exportar-pdf" icone={FileText} onClick={() => { fechar(); window.open(`/financeiro/fluxo-caixa/imprimir${query()}`, "_blank", "noopener"); }}>PDF</ItemMenu>
            </>
          )}
        </MenuAcoes>
        </div>
      </div>

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-fluxo>
        {/* A ordem do Conta Azul: o mês, Diário|Mensal e a conta (docs/financeiro/auditoria-padrao-ca.md) */}
        <BarraPeriodo rotulo="Mês" periodo={p.periodo} navegar={navegar} somenteMes />
        <AlternarVisaoFluxo visao="diario" hrefDiario={hrefFluxoDiario(p.mes, p.contasParam || null)} hrefMensal={hrefFluxoMensal(Number(p.mes.slice(0, 4)), p.contasParam || null)} />
        <SeletorContas contas={p.contas} escolhidas={p.escolhidas} navegar={navegar} />
      </div>

      {p.vazio ? (
        <div className="card flex flex-col items-center gap-3 py-12 text-center" data-fluxo-vazio>
          <p className="text-sm font-medium text-ink">Nenhuma movimentação em {nomeMes}.</p>
          <MenuNovoLancamento podeReceber={p.podeReceber} onTransferencia={novaTransferencia} />
        </div>
      ) : (
        <>
          <div className="card-padded">
            <GraficoFluxoDiario dias={p.dias} contasParam={p.contasParam} />
            {!!p.comprasPrevistas && (
              <p className="mt-2 text-xs text-ink-muted" data-compras-previstas>
                Inclui {formatarMoeda(p.comprasPrevistas)} de <Link href="/compras/pedidos" className="text-ink underline underline-offset-2">pedidos de compra</Link> em aberto.
              </p>
            )}
          </div>

          <div className="card overflow-hidden">
            <TabelaPro
              tela="fluxo-diario"
              atributos={{ "data-tabela-fluxo": true }}
              colunas={[
                { id: "data", titulo: "Data", largura: 110, obrigatoria: true },
                ...COLUNAS.map((c) => ({ id: c.id, titulo: c.titulo, alinhar: "direita" as const, largura: 150, obrigatoria: true })),
                { id: "saldo", titulo: "Saldo final (R$)", alinhar: "direita", largura: 150, obrigatoria: true,
                  dica: "O saldo das contas escolhidas no fim do dia. Depois de hoje, com o que está em aberto. O que está em aberto e já venceu não entra." },
              ]}
              linhas={p.dias.map((d) => ({
                id: d.dia,
                href: hrefDiaNoExtrato(d.dia, p.contasParam),
                atributos: { "data-dia-fluxo": d.dia, "data-hoje": d.ehHoje ? "" : undefined, "data-futuro": d.futuro ? "" : undefined },
                celulas: {
                  data: <span className={cn(PLANILHA.data, corDia(d))}>{formatarData(d.dia)}</span>,
                  ...Object.fromEntries(COLUNAS.map((c) => [c.id,
                    <span key={c.id} className={cn(PLANILHA.numero, d.futuro ? "text-ink-subtle" : c.saida ? "text-atrasado" : "text-ink", d.ehHoje && "font-semibold")} data-coluna={c.id}>{numero(d[c.id], c.saida)}</span>])),
                  saldo: <span className={cn(PLANILHA.numero, "font-semibold", corSaldo(d))} data-saldo-dia>{valorSemMoeda(d.saldoFinal)}</span>,
                },
              }))}
              cartoes={(
                <ul className="divide-y divide-surface-border" data-cartoes-fluxo>
                  {blocos(p.dias).map((b) => b.tipo === "vazios" ? (
                    <li key={b.de.dia} className="px-4 py-2 flex items-center justify-between gap-2 text-xs text-ink-muted" data-dias-sem-movimento>
                      <span>{b.de.dia === b.ate.dia ? formatarData(b.de.dia) : `${formatarData(b.de.dia)} a ${formatarData(b.ate.dia)}`} · sem movimento</span>
                      <span className={cn("tabular-nums", corSaldo(b.ate))}>{valorSemMoeda(b.ate.saldoFinal)}</span>
                    </li>
                  ) : (
                    <li key={b.d.dia} data-cartao-dia={b.d.dia}>
                      <Link prefetch={false} href={hrefDiaNoExtrato(b.d.dia, p.contasParam)} className="block px-4 py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn("text-sm tabular-nums", corDia(b.d))}>{formatarData(b.d.dia)}{b.d.ehHoje && " · hoje"}</span>
                          <span className={cn("text-base font-bold tabular-nums", corSaldo(b.d))}>{formatarMoeda(b.d.saldoFinal)}</span>
                        </div>
                        {/* Uma linha por valor, com o rótulo inteiro; a coluna sem valor não aparece (na tabela, fica em branco) */}
                        <dl className="space-y-0.5 text-xs">
                          {COLUNAS.filter((c) => b.d[c.id]).map((c) => (
                            <div key={c.id} className="flex items-center justify-between gap-2">
                              <dt className="text-ink-muted">{c.titulo.replace(" (R$)", "")}</dt>
                              <dd className={cn("tabular-nums", b.d.futuro ? "text-ink-subtle" : c.saida && b.d[c.id] ? "text-atrasado" : "text-ink")}>{numero(b.d[c.id], c.saida) || "0,00"}</dd>
                            </div>
                          ))}
                        </dl>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            />
            <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 grid grid-cols-2 md:grid-cols-6 gap-3 text-sm" data-totais-fluxo>
              <p><span className="block text-xs text-ink-muted">Saldo do mês anterior</span><strong className="tabular-nums text-ink" data-saldo-anterior>{formatarMoeda(p.saldoAnterior)}</strong></p>
              {COLUNAS.map((c) => (
                <p key={c.id}><span className="block text-xs text-ink-muted">{c.titulo.replace(" (R$)", "")}</span>
                  <strong className={cn("tabular-nums", c.saida && p.totais[c.id] ? "text-atrasado" : "text-ink")} data-total={c.id}>{formatarMoeda(c.saida ? -p.totais[c.id] : p.totais[c.id])}</strong></p>
              ))}
              <p><span className="block text-xs text-ink-muted">Saldo final</span><strong className={cn("tabular-nums", p.saldoFinal < 0 ? "text-atrasado" : "text-ink")} data-saldo-final>{formatarMoeda(p.saldoFinal)}</strong></p>
            </div>
          </div>
        </>
      )}

      <TransferenciaGaveta aberto={transferencia} onFechar={() => setTransferencia(false)} editarId={null} contas={p.contasTransferencia} hoje={p.hoje} />
    </div>
  );
}
