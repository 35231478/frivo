import Link from "next/link";
import { ChevronRight, FileBadge, Plus } from "lucide-react";
import { dataBR, dataISO, efeitoDoContrato, hojeISO, LABELS_STATUS_PMOC, situacaoPmoc } from "@/lib/pmoc";
import { planosQueTerminamAntes, type LocalDoContrato } from "@/lib/pmoc-do-contrato";
import { DICA_LOCAIS_FORA, fraseLocaisFora, planosForaDoContrato } from "@/lib/contratos/locais";
import { IncluirLocais } from "@/components/contratos/locais-fora";
import { PararPlanos, RenovarPlanos } from "@/components/pmoc/acoes-dos-planos";
import { PublicarEAssinar } from "@/components/pmoc/publicar-e-assinar";
import { Dica } from "@/components/ui/dica";
import { CriarPlanosDosLocais } from "@/components/pmoc/criar-planos-dos-locais";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export interface PlanoDoContrato { id: string; nome: string; status?: string; unidadeId?: string | null; dataInicio: Date | string; dataExpiracao: Date | string }

export const AVISO_PLANOS_PAUSADOS = "Contrato suspenso: os planos estão pausados e não geram OS. As OS futuras foram canceladas; reativando o contrato, os planos e as OS voltam.";
export const AVISO_PLANOS_ENCERRADOS = "Contrato cancelado ou encerrado: os planos foram encerrados junto, não geram mais OS e as OS futuras foram canceladas.";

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
 * `contratoFim` ("AAAA-MM-DD"): o plano (o último de cada local) que termina antes do contrato ganha o aviso — o caso
 * do contrato renovado com o plano da vigência anterior, que para de gerar OS no fim dele.
 * `contratoStatus` (D4): suspenso pausa os planos publicados, cancelado/encerrado os encerra; reativado, voltam.
 */
export function PlanosManutencaoDoContrato({ planos, novoHref, recorrenciaAntiga = false, locaisSemPlano = null, contratoFim = null, contratoStatus = null, publicar = null, locaisIds = [], locaisFora = [], incluirEm = null }: {
  planos: PlanoDoContrato[]; novoHref: string | null; recorrenciaAntiga?: boolean;
  locaisSemPlano?: { contratoId: string; nomes: string[] } | null;
  contratoFim?: string | null;
  contratoStatus?: string | null;
  /** Os locais do contrato hoje: o plano em dia de um local que saiu ganha o aviso (ele não para sozinho) */
  locaisIds?: string[];
  /** Os locais com plano ativo que o contrato não cobre (a mesma conferência de Pendências, lib/contratos/locais-fora-server) */
  locaisFora?: { id: string; nome: string }[];
  /** Na ficha: o contrato em que o "Incluir os locais" inclui. Na edição, os locais se marcam no próprio formulário */
  incluirEm?: string | null;
  /** PMOC › Editar: publicar todos os rascunhos e pedir a assinatura do cliente (o mesmo bloco da proposta) */
  publicar?: { contratoId: string; clienteId: string; locais: LocalDoContrato[] } | null;
}) {
  const contrato = contratoStatus ? { status: contratoStatus } : null;
  const efeito = planos.length ? efeitoDoContrato(contrato) : null;
  const comDatas = planos.map((p) => ({ id: p.id, unidadeId: p.unidadeId ?? null, dataExpiracao: dataISO(p.dataExpiracao) ?? "" }));
  // Contrato encerrado ou suspenso já para os planos: o aviso do local não se aplica
  const fora = new Set(efeito ? [] : planosForaDoContrato(comDatas, locaisIds, hojeISO()).map((p) => p.id));
  const nFora = Math.max(locaisFora.length, new Set(comDatas.filter((p) => fora.has(p.id)).map((p) => p.unidadeId)).size);
  // Do local que saiu não se pede a renovação
  const antes = new Set(planosQueTerminamAntes(comDatas.filter((p) => !locaisIds.length || !p.unidadeId || locaisIds.includes(p.unidadeId)), contratoFim).map((p) => p.id));
  // Só o publicado se renova; o rascunho curto se corrige nele mesmo. Contrato suspenso ou encerrado: nada a renovar
  const renovaveis = efeito ? [] : planos.filter((p) => antes.has(p.id) && p.status === "PUBLICADO").map((p) => p.id);
  return (
    <div className="space-y-3" data-planos-do-contrato>
      {recorrenciaAntiga && (
        <p className="flex items-center gap-1.5 text-sm rounded-lg border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" data-recorrencia-antiga>
          A recorrência de OS deste contrato não gera mais OS.
          <Dica rotulo="Recorrência de OS" texto="A OS periódica vem do plano de manutenção ligado ao contrato. As OS que a recorrência já gerou continuam na agenda." />
        </p>
      )}
      {efeito && (
        <p className="text-sm rounded-lg border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" data-planos-pelo-contrato={efeito}>
          {efeito === "PAUSADO" ? AVISO_PLANOS_PAUSADOS : AVISO_PLANOS_ENCERRADOS}
        </p>
      )}
      {nFora > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm rounded-lg border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" data-planos-fora-do-contrato={nFora}>
          <p className="flex items-center gap-1.5 min-w-0">
            <span className="min-w-0">{fraseLocaisFora(nFora)}.</span>
            <Dica rotulo="Local fora do contrato" texto={`${DICA_LOCAIS_FORA} Se o local saiu mesmo, inative o plano: as OS que não começaram saem da agenda.`} />
          </p>
          {incluirEm && locaisFora.length > 0 && <IncluirLocais contratoId={incluirEm} unidadeIds={locaisFora.map((l) => l.id)} />}
          {fora.size > 0 && <PararPlanos planos={planos.filter((p) => fora.has(p.id)).map((p) => ({ id: p.id, nome: p.nome }))} />}
        </div>
      )}
      {antes.size > 0 && contratoFim && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm rounded-lg border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" data-planos-terminam-antes={antes.size}>
          <p className="flex items-center gap-1.5 min-w-0">
            <span className="min-w-0">{antes.size === 1 ? "1 plano termina" : `${antes.size} planos terminam`} antes do fim do contrato ({dataBR(contratoFim)}).</span>
            <Dica rotulo="Plano termina antes do contrato" texto="As OS do plano param no fim da vigência dele. Renovar cria o plano da próxima vigência em rascunho: confira e publique." />
          </p>
          {renovaveis.length > 0 && <RenovarPlanos ids={renovaveis} />}
        </div>
      )}
      {planos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum plano de manutenção ligado a este contrato." data-sem-planos />
      ) : (
        <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
          {planos.map((p) => {
            const s = p.status ? LABELS_STATUS_PMOC[situacaoPmoc({ status: p.status, dataInicio: p.dataInicio, dataExpiracao: p.dataExpiracao, contrato }).status] : null;
            return (
              <li key={p.id}>
                <Link href={`/pmoc/${p.id}`} className="flex items-center gap-3 px-3 py-2.5 min-h-11 text-sm hover:bg-surface-alt focus-visible:bg-surface-alt" data-pmoc-ligado={p.id}>
                  <span className="min-w-0 flex-1 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="font-medium text-ink min-w-0 break-words sm:truncate">{p.nome}</span>
                    <span className="text-xs text-ink-muted sm:shrink-0 tabular-nums">
                      {dataBR(p.dataInicio)} – {dataBR(p.dataExpiracao)}{s ? ` · ${s}` : ""}
                      {fora.has(p.id) && <span className="text-atencao-texto font-medium" data-local-fora> · local fora do contrato</span>}
                      {antes.has(p.id) && <span className="text-atencao-texto font-medium" data-termina-antes> · termina antes do contrato</span>}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {publicar && <PublicarEAssinar {...publicar} />}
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
