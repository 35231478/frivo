import { CalendarClock, CheckCircle2, Download, FileBadge, FileText, ScrollText } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { LinhaLaudo } from "@/components/pmoc/laudos-qualidade-ar";
import { dataBR } from "@/lib/pmoc";
import { registroRt } from "@/lib/pmoc-rt-relatorio";
import { LABEL_SITUACAO_PORTAL, type LocalComLaudos, type PlanoPortal, type SituacaoPlanoPortal } from "@/lib/pmoc-portal-server";

const TOM: Record<SituacaoPlanoPortal, TomStatus> = { VIGENTE: "ok", A_INICIAR: "previsto", ENCERRADO: "atrasado" };
const botao = "inline-flex items-center gap-1.5 rounded-lg border border-surface-border px-3 py-2 text-sm font-medium text-primary-700 hover:bg-surface-alt touch-target";

/**
 * PMOC PR C (C1) — os planos PMOC do cliente no portal (Documentos): um cartão por plano publicado, com a vigência, o
 * responsável técnico, a ART, o documento, as OS do plano (com "Ver OS") e o laudo da qualidade do ar do local.
 */
export function PmocDoPortal({ planos, locaisSemPlano = [] }: { planos: PlanoPortal[]; locaisSemPlano?: LocalComLaudos[] }) {
  return (
    <section className="bg-white rounded-card border border-surface-border overflow-hidden" data-pmoc-portal>
      <div className="px-4 py-3 border-b border-surface-border flex items-center gap-2">
        <FileBadge className="w-4 h-4 text-primary-600" aria-hidden /> <span className="text-sm font-bold text-ink">PMOC</span>
      </div>
      {planos.length === 0 ? (
        <p className="px-4 py-6 text-sm text-ink-muted text-center" data-pmoc-vazio>Nenhum plano de manutenção (PMOC) publicado para os seus locais.</p>
      ) : (
        <div className="divide-y divide-surface-border">{planos.map((p) => <CartaoPlano key={p.id} p={p} />)}</div>
      )}
      {/* Decisão 4: o laudo do local aparece mesmo sem plano */}
      {locaisSemPlano.map((l) => (
        <div key={l.unidadeId} className="px-4 py-4 border-t border-surface-border" data-laudos-local-portal={l.unidadeId}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-0.5">Laudos da qualidade do ar · {l.unidadeNome}</h3>
          <ul className="divide-y divide-surface-border">
            {l.laudos.map((x) => <LinhaLaudo key={x.id} l={x} urlArquivo={`/api/portal/laudos/${encodeURIComponent(x.id)}/arquivo?inline=1`} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}

function CartaoPlano({ p }: { p: PlanoPortal }) {
  const registro = registroRt(p.rtCrea);
  return (
    <article className="px-4 py-4 space-y-4" data-plano-portal={p.id}>
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink break-words">{p.nome}</h2>
            <StatusPill tom={TOM[p.situacao]} tamanho="sm" data-situacao-plano={p.situacao}>{LABEL_SITUACAO_PORTAL[p.situacao]}</StatusPill>
          </div>
          <p className="text-sm text-ink-muted">{p.unidadeNome} · vigência de {dataBR(p.dataInicio)} a {dataBR(p.dataExpiracao)}</p>
          <p className="text-sm text-ink" data-rt-plano>
            {p.rtNome ? <>Responsável técnico: <strong className="font-semibold">{p.rtNome}</strong>{registro && <> · {registro}</>}</> : "Responsável técnico não informado"}
            {p.artNumero && <> · ART {p.artNumero}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <a href={`/api/portal/pmocs/${encodeURIComponent(p.id)}/documento?inline=1`} target="_blank" rel="noopener noreferrer" className={botao} data-documento-plano>
            <Download className="w-4 h-4" aria-hidden /> Documento do plano
          </a>
          {p.temArt && (
            <a href={`/api/portal/pmocs/${encodeURIComponent(p.id)}/art?inline=1`} target="_blank" rel="noopener noreferrer" className={botao} data-art-plano>
              <ScrollText className="w-4 h-4" aria-hidden /> ART
            </a>
          )}
        </div>
      </header>

      {p.feitas && p.proximas && (
        <div className="grid gap-4 md:grid-cols-2">
          <div data-os-feitas>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Manutenções feitas</h3>
            {p.feitas.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma ainda.</p> : (
              <ul className="space-y-1">
                {p.feitas.map((o) => (
                  <li key={o.id} className="text-sm text-ink flex flex-wrap items-center gap-x-2" data-os-feita={o.numero}>
                    <span>{o.numero}{o.data && <> · {dataBR(o.data)}</>}</span>
                    {o.relatorio && <a href={`/relatorio/os/${o.relatorio}`} target="_blank" rel="noopener noreferrer" className="text-primary-700 font-medium hover:underline inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" aria-hidden /> Relatório</a>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div data-os-proximas>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5 inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Próximas manutenções</h3>
            {p.proximas.length === 0 ? <p className="text-sm text-ink-muted">Nenhuma prevista.</p> : (
              <ul className="space-y-1">
                {p.proximas.map((o) => <li key={`${o.data}-${o.numero ?? ""}`} className="text-sm text-ink" data-proxima={o.data}>{dataBR(o.data)} · {o.numero ?? "a agendar"}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      <div data-laudos-portal>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-0.5">Laudos da qualidade do ar · {p.unidadeNome}</h3>
        {p.laudos.length === 0 ? <p className="text-sm text-ink-muted">Nenhum laudo registrado.</p> : (
          <ul className="divide-y divide-surface-border">
            {p.laudos.map((l) => <LinhaLaudo key={l.id} l={l} urlArquivo={`/api/portal/laudos/${encodeURIComponent(l.id)}/arquivo?inline=1`} />)}
          </ul>
        )}
      </div>
    </article>
  );
}
