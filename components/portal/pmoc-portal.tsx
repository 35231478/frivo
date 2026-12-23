import { numeroArt } from "@/lib/arts/rotulo";
import { CalendarClock, CheckCircle2, Download, FileText, ScrollText } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { LinhaLaudo } from "@/components/pmoc/laudos-qualidade-ar";
import { dataBR } from "@/lib/pmoc";
import { registroCompletoRt } from "@/lib/rt/registro";
import { LABEL_SITUACAO_PORTAL, type LocalComLaudos, type PlanoPortal, type SituacaoPlanoPortal } from "@/lib/pmoc-portal-server";
import { linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoPlanoPortal, TomStatus> = { VIGENTE: "ok", A_INICIAR: "previsto", ENCERRADO: "atrasado", PAUSADO: "atencao", CONTRATO_ENCERRADO: "previsto" };
const botao = "btn-secondary touch-target";

/**
 * PMOC PR C (C1) — os planos PMOC do cliente no portal (Documentos): um cartão por plano publicado, com a vigência, o
 * responsável técnico, a ART, o documento, as OS do plano (com "Ver OS") e o laudo da qualidade do ar do local.
 */
export function PmocDoPortal({ planos, locaisSemPlano = [] }: { planos: PlanoPortal[]; locaisSemPlano?: LocalComLaudos[] }) {
  return (
    <section className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden" data-pmoc-portal>
      {/* O mesmo cabeçalho de seção das telas do portal (components/portal/portal-ui › PortalSecao) */}
      <div className="px-5 py-3.5 border-b border-surface-linha">
        <h2 className="text-sm font-semibold text-ink">PMOC</h2>
      </div>
      {planos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum plano de manutenção (PMOC) publicado para os seus locais." data-pmoc-vazio />
      ) : (
        <div className="divide-y divide-surface-linha">{planos.map((p) => <CartaoPlano key={p.id} p={p} />)}</div>
      )}
      {/* Decisão 4: o laudo do local aparece mesmo sem plano */}
      {locaisSemPlano.map((l) => (
        <div key={l.unidadeId} className="px-5 py-4 border-t border-surface-linha" data-laudos-local-portal={l.unidadeId}>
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
  const registro = registroCompletoRt({ crea: p.rtCrea, registroUf: p.rtRegistroUf, rnp: p.rtRnp });
  return (
    <article className="px-5 py-5 space-y-4" data-plano-portal={p.id}>
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink break-words">{p.nome}</h2>
            <StatusPill tom={TOM[p.situacao]} tamanho="sm" data-situacao-plano={p.situacao}>{LABEL_SITUACAO_PORTAL[p.situacao]}</StatusPill>
          </div>
          <p className="text-sm text-ink-muted">{p.unidadeNome} · vigência de {dataBR(p.dataInicio)} a {dataBR(p.dataExpiracao)}</p>
          {/* D-21: plano gravado em outro local que cobre equipamentos deste: só o documento */}
          {p.soDocumento && <p className="text-sm text-ink-muted" data-plano-so-documento>Plano de outro local que cobre equipamentos deste.</p>}
          {(p.situacao === "PAUSADO" || p.situacao === "CONTRATO_ENCERRADO") && (
            <p className="text-sm text-atencao-texto" data-plano-pelo-contrato={p.situacao}>
              {p.situacao === "PAUSADO" ? "As manutenções estão pausadas enquanto o contrato estiver suspenso." : "O plano foi encerrado junto com o contrato."}
            </p>
          )}
          <p className="text-sm text-ink" data-rt-plano>
            {p.rtNome ? <>Responsável técnico: <strong className="font-semibold">{p.rtNome}</strong>{registro && <> · {registro}</>}</> : "Responsável técnico não informado"}
            {p.artNumero && <> · ART {numeroArt(p.artNumero)}</>}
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
            {p.feitas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma manutenção feita." /> : (
              <ul className="space-y-1">
                {p.feitas.map((o) => (
                  <li key={o.id} className="text-sm text-ink flex flex-wrap items-center gap-x-2" data-os-feita={o.numero}>
                    <span>{o.numero}{o.data && <> · {dataBR(o.data)}</>}</span>
                    {o.relatorio && <a href={linkDoRelatorioNoPortal(o.relatorio)} target="_blank" rel="noopener noreferrer" className="text-acento font-medium hover:underline inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" aria-hidden /> Relatório</a>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div data-os-proximas>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5 inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Próximas manutenções</h3>
            {p.proximas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma manutenção prevista." /> : (
              <ul className="space-y-1">
                {p.proximas.map((o) => <li key={`${o.data}-${o.numero ?? ""}`} className="text-sm text-ink" data-proxima={o.data}>{dataBR(o.data)} · {o.numero ?? "a agendar"}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      <div data-laudos-portal>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-0.5">Laudos da qualidade do ar · {p.unidadeNome}</h3>
        {p.laudos.length === 0 ? <PrimeiraVez compacto frase="Nenhum laudo registrado." /> : (
          <ul className="divide-y divide-surface-border">
            {p.laudos.map((l) => <LinhaLaudo key={l.id} l={l} urlArquivo={`/api/portal/laudos/${encodeURIComponent(l.id)}/arquivo?inline=1`} />)}
          </ul>
        )}
      </div>
    </article>
  );
}
