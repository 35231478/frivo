import Link from "next/link";
import { FileBadge, Plus } from "lucide-react";
import { dataBR, LABELS_STATUS_PMOC, situacaoPmoc } from "@/lib/pmoc";
import { Dica } from "@/components/ui/dica";
import { CriarPlanosDosLocais } from "@/components/pmoc/criar-planos-dos-locais";

export interface PlanoDoContrato { id: string; nome: string; status?: string; dataInicio: Date | string; dataExpiracao: Date | string }

/** PMOC B-1: o(s) plano(s) PMOC ligado(s) ao contrato, numa linha (o vínculo é feito no plano) */
export function PlanosDoContrato({ planos }: { planos: PlanoDoContrato[] }) {
  if (!planos.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted" data-pmoc-do-contrato>
      <FileBadge className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span>PMOC:</span>
      {planos.map((p) => (
        <Link key={p.id} href={`/pmoc/${p.id}`} className="font-medium text-primary-600 hover:underline" data-pmoc-ligado={p.id}>
          {p.nome} <span className="text-ink-muted font-normal">({dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)})</span>
        </Link>
      ))}
    </span>
  );
}

/**
 * Anotação do dono (30/11): a OS periódica nasce num lugar só — o plano de manutenção (PMOC). A aba "Planos de
 * manutenção" do contrato substitui a antiga "Recorrência de OS": mostra os planos ligados a este contrato (o vínculo
 * é feito no plano) e o atalho para criar um, já com o cliente, o local e o contrato preenchidos.
 *
 * `novoHref` só vem para quem pode criar plano (PMOC › Criar). `recorrenciaAntiga`: o contrato tinha a recorrência
 * de OS configurada — o aviso explica que ela não gera mais OS (as já geradas continuam na agenda).
 * `locaisSemPlano` (item 3, 12/2026; só para quem cria plano): os locais do contrato ainda sem plano ligado a ele — o
 * "Criar planos para os locais sem plano" faz um rascunho por local, de uma vez.
 */
export function PlanosManutencaoDoContrato({ planos, novoHref, recorrenciaAntiga = false, locaisSemPlano = null }: {
  planos: PlanoDoContrato[]; novoHref: string | null; recorrenciaAntiga?: boolean;
  locaisSemPlano?: { contratoId: string; nomes: string[] } | null;
}) {
  return (
    <div className="space-y-3" data-planos-do-contrato>
      {recorrenciaAntiga && (
        <p className="flex items-center gap-1.5 text-sm rounded-lg border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" data-recorrencia-antiga>
          A recorrência de OS deste contrato não gera mais OS.
          <Dica rotulo="Recorrência de OS" texto="A OS periódica vem do plano de manutenção ligado ao contrato. As OS que a recorrência já gerou continuam na agenda." />
        </p>
      )}
      {planos.length === 0 ? (
        <p className="text-sm text-ink-muted" data-sem-planos>Nenhum plano de manutenção ligado a este contrato.</p>
      ) : (
        <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
          {planos.map((p) => {
            const s = p.status ? LABELS_STATUS_PMOC[situacaoPmoc({ status: p.status, dataInicio: p.dataInicio, dataExpiracao: p.dataExpiracao }).status] : null;
            return (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <Link href={`/pmoc/${p.id}`} className="font-medium text-primary-600 hover:underline min-w-0 truncate" data-pmoc-ligado={p.id}>{p.nome}</Link>
                <span className="text-xs text-ink-muted shrink-0 tabular-nums">
                  {dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)}{s ? ` · ${s}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {locaisSemPlano && locaisSemPlano.nomes.length > 0 && <CriarPlanosDosLocais contratoId={locaisSemPlano.contratoId} nomes={locaisSemPlano.nomes} />}
      {novoHref && (
        <Link href={novoHref} data-novo-plano
          className="inline-flex items-center gap-1.5 text-sm font-medium bg-white border border-surface-border px-3 py-1.5 rounded-lg hover:bg-surface-alt">
          <Plus className="w-3.5 h-3.5" aria-hidden /> Novo plano de manutenção
        </Link>
      )}
    </div>
  );
}

/** O endereço do "Novo plano" a partir do contrato: o cliente, o contrato e, quando o contrato cobre um local só, o local */
export function hrefNovoPlanoDoContrato(c: { id: string; clienteId: string; unidadeIds: string[] }) {
  const q = new URLSearchParams({ clienteId: c.clienteId, contratoId: c.id });
  if (c.unidadeIds.length === 1) q.set("unidadeId", c.unidadeIds[0]);
  return `/pmoc/novo?${q.toString()}`;
}
