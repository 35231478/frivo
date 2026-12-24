"use client";

import { FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import {
  AJUDA_SITUACAO_CONTRATOS, ROTULO_SITUACAO_CONTRATO, ROTULO_STATUS_CONTRATO, SITUACOES_CONTRATO, SUB_SITUACAO_CONTRATOS, TITULO_SITUACAO_CONTRATOS,
  URL_SITUACAO_CONTRATOS, dataContrato, emAbertoDe, hrefSituacaoContratos, liquidoDe, rotuloContrato, vigenciaDoContrato,
  type LinhaSituacaoContrato, type SituacaoContrato, type SituacaoContratos, type ValoresContrato,
} from "@/lib/financeiro/situacao-contratos";
import type { PeriodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ExportarRelatorio } from "@/components/relatorios/exportar-relatorio";
import { CabecalhoRelatorio, CartaoResumo, paramsDoPeriodo, useNavegarRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { Dica } from "@/components/ui/dica";
import { useQuadroRelatorio } from "@/components/relatorios/quadro-relatorio";
import { SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

export interface SituacaoContratosViewProps {
  periodo: PeriodoTela;
  situacao: SituacaoContrato | null;
  linhas: LinhaSituacaoContrato[];
  total: ValoresContrato;
  porSituacao: SituacaoContratos["porSituacao"];
}

const valor = valorSemMoeda;
const celula = "px-3 py-2 text-right tabular-nums whitespace-nowrap border-l border-surface-border";
/** A pílula da situação (texto e ícone de cor, nunca só a cor: o rótulo vai escrito) */
const PILULA: Record<SituacaoContrato, string> = {
  vencido: "bg-atrasado-claro text-atrasado-texto",
  aberto: "bg-atencao-claro text-atencao-texto",
  perda: "bg-ink/10 text-ink",
  pago: "bg-ok-claro text-ok-texto",
};
const SUB_CARD: Record<SituacaoContrato, string> = { vencido: "vencido", aberto: "a receber", perda: "não recebido", pago: "recebido" };

/**
 * Situação dos contratos (lib/financeiro/situacao-contratos.ts): o período pelo vencimento das cobranças (padrão: o
 * ano), os cartões de cada situação (filtram) e uma linha por contrato.
 */
export function SituacaoContratosView(p: SituacaoContratosViewProps) {
  const quadro = useQuadroRelatorio({ titulo: TITULO_SITUACAO_CONTRATOS });
  const navegar = useNavegarRelatorio(URL_SITUACAO_CONTRATOS);
  const params = { situacao: p.situacao, ...paramsDoPeriodo(p.periodo) };
  const nada = SITUACOES_CONTRATO.every((s) => p.porSituacao[s].contratos === 0);

  return (
    <div className="space-y-3" data-relatorio-situacao-contratos>
      <CabecalhoRelatorio id="situacao-contratos" icone={<FileCheck2 className="w-5 h-5 text-ink-muted" />} titulo={TITULO_SITUACAO_CONTRATOS} sub={SUB_SITUACAO_CONTRATOS} />

      <div className="card px-4 py-3 flex flex-wrap items-end gap-3" data-barra-situacao-contratos>
        <BarraPeriodo atualizar periodo={p.periodo} navegar={navegar} permitirTodos rotulo="Vencimento" dica="Pela data de vencimento das cobranças." />
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Cobranças
          <select value={p.situacao ?? ""} onChange={(e) => navegar({ situacao: e.target.value || null })} data-filtro-situacao
            className="h-9 w-44 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
            <option value="">Todas</option>
            {SITUACOES_CONTRATO.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO_CONTRATO[s]}</option>)}
          </select>
        </label>
        <div className="sm:ml-auto"><ExportarRelatorio href={(f) => hrefSituacaoContratos(params, f)} /></div>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-5" data-resumo-situacao-contratos>
        {SITUACOES_CONTRATO.map((s) => {
          const n = p.porSituacao[s].contratos;
          return (
            <CartaoResumo key={s} rotulo={ROTULO_SITUACAO_CONTRATO[s]} valor={`${n} ${n === 1 ? "contrato" : "contratos"}`}
              sub={`${valorSemMoeda(p.porSituacao[s].valor)} ${SUB_CARD[s]}`} ativo={p.situacao === s}
              onClick={() => navegar({ situacao: p.situacao === s ? null : s })} data-cartao-situacao={s} />
          );
        })}
        <CartaoResumo rotulo="Recebido no período" valor={valor(p.total.recebido)} forte data-cartao-situacao="recebido" />
      </div>

      {p.linhas.length === 0 ? (
        <div className="card">
          {nada ? <SemResultado periodo frase="Nenhum contrato com cobrança no período." data-vazio /> : <SemResultado frase="Nenhum contrato nesta situação." data-vazio />}
        </div>
      ) : (
        <div {...quadro.cartao} data-tabela-situacao-contratos>
          <div className="px-3 py-2 border-b border-surface-border flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Contratos
              <Dica rotulo="Como cada valor é calculado" texto={AJUDA_SITUACAO_CONTRATOS} />
            </h2>
            <span className="text-xs text-ink-muted">{p.linhas.length} {p.linhas.length === 1 ? "contrato" : "contratos"}</span>
          </div>
          {quadro.barra}
          <div {...quadro.rolagem}>
            <table className="min-w-full text-sm">
              <thead className="bg-surface-alt/60 text-xs text-ink-muted">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-alt text-left font-semibold px-3 py-2 w-36 sm:min-w-[260px]">Número e cliente</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Contrato</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Cobranças</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Vendedor</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Recorrência</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Vigência</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Início</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Término</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Parcelas</th>
                  <th className="text-left font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Último pagamento</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Valor líquido</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">Em aberto</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">A faturar</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border whitespace-nowrap">A vencer</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Vencido</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Recebido</th>
                  <th className="text-right font-semibold px-3 py-2 border-l border-surface-border">Atraso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {p.linhas.map((l) => (
                  <tr key={l.id} className="hover:bg-surface-alt/40" data-contrato-situacao={l.id} data-situacao={l.situacao}>
                    <th scope="row" className="sticky left-0 z-10 bg-white text-left px-3 py-2 font-normal max-sm:text-xs">
                      <LinkSePode href={`/contratos/${l.id}`} className="font-medium text-ink hover:text-acento hover:underline" data-abrir-contrato>{rotuloContrato(l.numero)}</LinkSePode>
                      <span className="block text-xs text-ink-muted sm:truncate max-w-[16rem]">{l.cliente}</span>
                    </th>
                    <td className="px-3 py-2 text-ink-muted whitespace-nowrap">{ROTULO_STATUS_CONTRATO[l.status] ?? l.status}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", PILULA[l.situacao])}>{ROTULO_SITUACAO_CONTRATO[l.situacao]}</span>
                    </td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.vendedor ?? "Sem vendedor"}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{l.recorrencia || "–"}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{vigenciaDoContrato(l.inicio, l.termino) || "–"}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{dataContrato(l.inicio) || "–"}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{dataContrato(l.termino) || "–"}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.cobrancas}</td>
                    <td className="px-3 py-2 border-l border-surface-border whitespace-nowrap text-ink-muted">{dataContrato(l.ultimoPagamento) || "–"}</td>
                    <td className={cn(celula, "text-ink font-medium")}>{valor(liquidoDe(l))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(emAbertoDe(l))}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.aFaturar)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{valor(l.aVencer)}</td>
                    <td className={cn(celula, l.vencido ? "text-atrasado font-medium" : "text-ink-muted")}>{valor(l.vencido)}</td>
                    <td className={cn(celula, "text-ink")}>{valor(l.recebido)}</td>
                    <td className={cn(celula, "text-ink-muted")}>{l.maiorAtraso == null ? "–" : `${l.maiorAtraso} ${l.maiorAtraso === 1 ? "dia" : "dias"}`}</td>
                  </tr>
                ))}
                <tr className="bg-surface-alt/40 font-semibold" data-contrato-situacao="total">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-alt text-left px-3 py-2 text-ink max-sm:text-xs">Total</th>
                  <td className="px-3 py-2" colSpan={7} />
                  <td className={celula}>{p.total.cobrancas}</td>
                  <td className="px-3 py-2 border-l border-surface-border" />
                  <td className={celula}>{valor(liquidoDe(p.total))}</td>
                  <td className={celula}>{valor(emAbertoDe(p.total))}</td>
                  <td className={celula}>{valor(p.total.aFaturar)}</td>
                  <td className={celula}>{valor(p.total.aVencer)}</td>
                  <td className={celula}>{valor(p.total.vencido)}</td>
                  <td className={celula}>{valor(p.total.recebido)}</td>
                  <td className={celula} />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
