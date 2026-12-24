import Link from "next/link";
import { User } from "lucide-react";
import { COR_STATUS_CONTRATO, LABELS_INDICE_REAJUSTE, LABELS_STATUS_CONTRATO, cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { partesBR } from "@/lib/fuso";
import { percentualDe, proximoAniversario, sugestaoReajuste, textoCompetencia, textoIndice, valorNovoDe } from "@/lib/contratos/reajuste";
import type { DescontoContrato, ItemContrato } from "@/lib/contratos/itens";
import type { HistoricoStatusItem } from "@/components/contratos/status-contrato";
import { DesfazerReajuste } from "@/components/contratos/desfazer-reajuste";
import { tituloDoHistoricoSemTroca } from "@/lib/contratos/valor-contrato";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export type ReajusteItem = {
  id: string; data: string | Date; indice: string; percentual: unknown; valorAnterior: unknown; valorNovo: unknown;
  anoReferencia?: number | null; situacao?: string; motivo?: string | null; usuario?: { nome: string } | null;
  /** CO-06: o reajuste aplicado que foi desfeito (o aniversário fica em `anoDesfeito`) */
  desfeitoEm?: string | Date | null; desfeitoPorNome?: string | null; anoDesfeito?: number | null;
};

/** A coluna Decisão: aplicado (com o índice), dispensado (com o motivo) ou aplicado e desfeito (quando e por quem) */
function textoDecisao(r: ReajusteItem): string {
  if (r.situacao === "DISPENSADO") return `Dispensado${r.motivo ? ` · ${r.motivo}` : ""}${r.desfeitoEm ? ` · desfeito em ${formatarData(r.desfeitoEm)}${r.desfeitoPorNome ? ` por ${r.desfeitoPorNome}` : ""}` : ""}`;
  const aplicado = `Aplicado${r.indice && r.indice !== "PERCENTUAL_FIXO" ? ` · ${LABELS_INDICE_REAJUSTE[r.indice] ?? r.indice}` : ""}`;
  if (!r.desfeitoEm) return aplicado;
  return `${aplicado} · desfeito em ${formatarData(r.desfeitoEm)}${r.desfeitoPorNome ? ` por ${r.desfeitoPorNome}` : ""}`;
}

/**
 * Os históricos do contrato, iguais na visualização e na aba Gestão da edição (um jeito só):
 *  - reajustes: cada aniversário decidido (aplicado ou dispensado), com o de-para do valor e quem decidiu; o último
 *    aplicado tem o Desfazer (CO-06) enquanto nenhuma cobrança saiu com o valor novo (`desfazer`, calculado no servidor);
 *  - status: cada mudança (de → para), com o motivo e quem mudou; a troca de vendedor (COM-1.2), a renovação e a mudança
 *    de valor (D2) ficam aqui com o status igual antes e depois, com o título pelo motivo.
 */
export function HistoricoReajustes({ reajustes, desfazer = null, dispensaDe = null }: {
  reajustes: ReajusteItem[];
  /** O reajuste que ainda se desfaz (Contratos › Editar e nenhuma cobrança com o valor novo); null = nenhum */
  desfazer?: { contratoId: string; id: string; ano: number | null } | null;
  /** CE-11: o contrato em que a última dispensa se desfaz (Contratos › Editar); null = não */
  dispensaDe?: string | null;
}) {
  if (!reajustes.length) return null;
  const ultimoAno = Math.max(...reajustes.map((r) => r.anoReferencia ?? 0));
  const acoes = !!desfazer || (!!dispensaDe && reajustes.some((r) => r.situacao === "DISPENSADO" && r.anoReferencia === ultimoAno));
  return (
    <div className="overflow-x-auto" data-historico-reajustes>
      <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Histórico de reajustes</p>
      <table className={PLANILHA.tabela}>
        <thead>
          <tr className={PLANILHA.cabecalho}>
            <th className={cn(PLANILHA.th, "text-left")}>Data</th>
            <th className={cn(PLANILHA.th, "text-left")}>Aniversário</th>
            <th className={cn(PLANILHA.th, "text-left")}>Decisão</th>
            <th className={cn(PLANILHA.th, "text-right")}>%</th>
            <th className={cn(PLANILHA.th, "text-right")}>De (R$)</th>
            <th className={cn(PLANILHA.th, "text-right")}>Para (R$)</th>
            <th className={cn(PLANILHA.th, "text-left")}>Por</th>
            {acoes && <th className={PLANILHA.th}><span className="sr-only">Ações</span></th>}
          </tr>
        </thead>
        <tbody>
          {reajustes.map((r) => (
            <tr key={r.id} className={PLANILHA.linha} data-reajuste-historico={r.desfeitoEm ? "DESFEITO" : r.situacao ?? "APLICADO"}>
              <td className={PLANILHA.td}>{formatarData(r.data)}</td>
              <td className={PLANILHA.td}>{r.anoReferencia ?? r.anoDesfeito ?? "Avulso"}</td>
              <td className={PLANILHA.td} title={r.motivo ?? undefined}>{textoDecisao(r)}</td>
              <td className={cn(PLANILHA.td, PLANILHA.numero)}>{Number(r.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%</td>
              <td className={cn(PLANILHA.td, PLANILHA.numero, "text-ink-muted")}>{valorSemMoeda(Number(r.valorAnterior))}</td>
              <td className={cn(PLANILHA.td, PLANILHA.numero, "font-medium text-ink")}>{valorSemMoeda(Number(r.valorNovo))}</td>
              <td className={PLANILHA.td}>{r.usuario?.nome ?? "—"}</td>
              {acoes && (
                <td className={cn(PLANILHA.td, "text-right")}>
                  {dispensaDe && r.situacao === "DISPENSADO" && !r.desfeitoEm && r.anoReferencia === ultimoAno && (
                    <DesfazerReajuste contratoId={dispensaDe} ano={ultimoAno} valorAnterior={Number(r.valorAnterior)} dispensado />
                  )}
                  {desfazer && r.id === desfazer.id && (
                    <DesfazerReajuste contratoId={desfazer.contratoId} ano={desfazer.ano} valorAnterior={Number(r.valorAnterior)} />
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HistoricoStatusContrato({ historico }: { historico: HistoricoStatusItem[] }) {
  if (historico.length === 0) return <PrimeiraVez compacto frase="Nenhuma mudança de situação registrada." data-historico-status-vazio />;
  return (
    <div className="space-y-2" data-historico-status>
      {historico.map((h) => (
        <div key={h.id} className="border border-surface-border rounded-lg p-3">
          <div className="flex items-center gap-2 flex-wrap text-sm">
            {h.statusAnterior === h.statusNovo ? (
              // Status igual antes e depois: a troca de vendedor (COM-1.2), a renovação de um contrato Ativo e a mudança de
              // valor (D2). O título vem do motivo (antes, tudo aparecia como "Vendedor trocado")
              <span className="text-xs font-semibold text-ink" data-historico-sem-troca={tituloDoHistoricoSemTroca(h.motivo)}>{tituloDoHistoricoSemTroca(h.motivo)}</span>
            ) : (<>
              <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS_CONTRATO[h.statusAnterior] ?? "bg-surface-linha text-ink-muted")}>
                {LABELS_STATUS_CONTRATO[h.statusAnterior] ?? h.statusAnterior}
              </span>
              <span className="text-ink-subtle">→</span>
              <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS_CONTRATO[h.statusNovo] ?? "bg-surface-linha text-ink-muted")}>
                {LABELS_STATUS_CONTRATO[h.statusNovo] ?? h.statusNovo}
              </span>
            </>)}
            <span className="ml-auto text-xs text-ink-muted">{formatarDataHora(h.createdAt)}</span>
          </div>
          {h.motivo && <p className="text-sm text-ink mt-1.5">{h.motivo}</p>}
          <p className="text-xs text-ink-subtle mt-1 flex items-center gap-1"><User className="w-3 h-3" /> {h.usuario?.nome ?? "—"}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * PR4 (D8): o próximo reajuste (ou o que está esperando decisão), pelas mesmas regras da lista "Reajustes".
 * O aniversário vencido e não decidido aparece como pendente, também no contrato novo com início no passado. O contrato
 * que acabou (Encerrado, Cancelado) não tem próximo reajuste.
 * `podeDecidir`: Contratos › Editar, o que a tela Reajustes exige; sem ela (ou antes de salvar), o caminho fica em texto, sem link.
 */
export function ProximoReajuste({ c, decididos, podeDecidir }: {
  c: { status: string | null | undefined; dataInicio: Date | string | null | undefined; valorMensal: number | null; reajusteIndice: string | null | undefined; reajustePercentual: unknown; reajusteMesAniversario: number | null | undefined; reajusteDataBase?: Date | string | null; reajusteAdiadoAte?: Date | string | null; itens?: readonly ItemContrato[]; desconto?: DescontoContrato };
  decididos: number[];
  podeDecidir: boolean;
}) {
  // O índice (IPCA, IGP-M, INPC) não tem percentual no cadastro: mostra o mês; o valor novo sai em Contratos › Reajustes
  const pct = percentualDe({ reajusteIndice: c.reajusteIndice ?? null, reajustePercentual: c.reajustePercentual });
  if (c.status === "ENCERRADO" || c.status === "CANCELADO") return null;
  if (!c.dataInicio || !c.valorMensal || !c.reajusteIndice || (c.reajusteIndice === "PERCENTUAL_FIXO" && pct == null)) return null;
  const p = partesBR();
  const hoje = { ano: p.ano, mes: p.mes + 1, dia: p.dia };
  const base = {
    status: c.status ?? "ATIVO", dataInicio: c.dataInicio, valorMensal: c.valorMensal, reajusteAtivo: true, reajusteIndice: c.reajusteIndice,
    reajustePercentual: pct, reajusteMesAniversario: c.reajusteMesAniversario ? Number(c.reajusteMesAniversario) : null, reajusteDataBase: c.reajusteDataBase ?? null, reajusteAdiadoAte: c.reajusteAdiadoAte ?? null, itens: c.itens, desconto: c.desconto,
  };
  const s = sugestaoReajuste(base, decididos, hoje);
  if (s && s.situacao !== "EM_BREVE") {
    return (
      <p className="text-sm text-atencao-texto" data-proximo-reajuste="pendente">
        Aniversário de {textoCompetencia(s.aniversario)}{pct == null ? ` (${textoIndice(c.reajusteIndice)})` : `: ${formatarMoeda(s.valorAtual)} → ${formatarMoeda(s.valorNovo)}`}.{" "}
        {podeDecidir
          ? <Link href="/contratos/reajustes" className="font-medium text-acento hover:underline" data-link-reajustes>Decidir em Contratos › Reajustes</Link>
          : <span className="font-medium">Decidir em Contratos › Reajustes</span>}
      </p>
    );
  }
  const prox = proximoAniversario(base, hoje); // sempre depois de hoje: nunca um ano já decidido
  return (
    <p className="text-sm text-ink-muted" data-proximo-reajuste="futuro">
      Próximo reajuste: {textoCompetencia(prox)} · {pct == null ? textoIndice(c.reajusteIndice) : `${formatarMoeda(c.valorMensal)} → ${formatarMoeda(valorNovoDe({ ...c, valorMensal: c.valorMensal }, pct))}`}
    </p>
  );
}
