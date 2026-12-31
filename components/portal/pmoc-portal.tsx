import { numeroArt } from "@/lib/arts/rotulo";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, Download, FileText, Headset, ScrollText } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { LinhaLaudo } from "@/components/pmoc/laudos-qualidade-ar";
import { dataBR, hojeISO } from "@/lib/pmoc";
import { mesPadraoDoRelatorio, tituloDoMes } from "@/lib/contratos/relatorio-mensal";
import { registroCompletoRt } from "@/lib/rt/registro";
import { LABEL_SITUACAO_PORTAL, type LocalComLaudos, type PlanoPortal, type SituacaoPlanoPortal } from "@/lib/pmoc-portal-server";
import type { LaudoTela } from "@/lib/pmoc-laudos-server";
import { ASSUNTO_COLETA } from "@/lib/portal/assunto-chamado";
import { linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoPlanoPortal, TomStatus> = { VIGENTE: "ok", A_INICIAR: "previsto", ENCERRADO: "atrasado", PAUSADO: "atencao", CONTRATO_ENCERRADO: "previsto" };
const botao = "btn-secondary touch-target";

/**
 * PMOC PR C (C1) — os planos PMOC do cliente no portal (Documentos): um cartão por plano publicado, com a vigência, o
 * responsável técnico, a ART, o documento, as OS do plano (com "Ver OS") e o laudo da qualidade do ar do local.
 */
export function PmocDoPortal({ planos, locaisSemPlano = [], podePedir = false, local = null }: {
  planos: PlanoPortal[]; locaisSemPlano?: LocalComLaudos[];
  /** O contato abre chamados: o aviso do laudo vencido (ou que falta) leva ao pedido da coleta */
  podePedir?: boolean;
  /** O local escolhido no filtro da tela: o documento e o registro do mês saem só dele */
  local?: string | null;
}) {
  return (
    <section className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden" data-pmoc-portal>
      {/* O mesmo cabeçalho de seção das telas do portal (components/portal/portal-ui › PortalSecao) */}
      <div className="px-5 py-3.5 border-b border-surface-linha">
        <h2 className="text-sm font-semibold text-ink">PMOC</h2>
      </div>
      {planos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum plano de manutenção (PMOC) publicado para os locais deste acesso." data-pmoc-vazio />
      ) : (
        <div className="divide-y divide-surface-linha">{planos.map((p) => (planos.length > PLANOS_ABERTOS ? <PlanoRecolhido key={p.id} p={p} podePedir={podePedir} local={local} /> : <CartaoPlano key={p.id} p={p} podePedir={podePedir} local={local} />))}</div>
      )}
      {/* Decisão 4: o laudo do local aparece mesmo sem plano */}
      {locaisSemPlano.map((l) => (
        <div key={l.unidadeId} className="px-5 py-4 border-t border-surface-linha" data-laudos-local-portal={l.unidadeId}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-0.5">Laudos da qualidade do ar · {l.unidadeNome}</h3>
          <ul className="divide-y divide-surface-border">
            {l.laudos.map((x) => <LinhaLaudo key={x.id} l={x} urlArquivo={`/api/portal/laudos/${encodeURIComponent(x.id)}/arquivo?inline=1`} />)}
          </ul>
          {atualVencido(l.laudos) && <LaudoVencido unidadeId={l.unidadeId} podePedir={podePedir} />}
        </div>
      ))}
    </section>
  );
}

const atualVencido = (laudos: LaudoTela[]) => laudos.find((l) => l.atual)?.situacao === "VENCIDO";

/** "Pedir coleta": o chamado já abre com o local e a descrição da coleta do laudo */
function PedirColeta({ unidadeId }: { unidadeId: string }) {
  return (
    <Link href={`/portal/chamados/novo?local=${encodeURIComponent(unidadeId)}&assunto=${ASSUNTO_COLETA}`} className={`${botao} mt-2`} data-pedir-coleta={unidadeId}>
      <Headset className="w-4 h-4" aria-hidden /> Pedir coleta
    </Link>
  );
}

function LaudoVencido({ unidadeId, podePedir }: { unidadeId: string; podePedir: boolean }) {
  return (
    <div className="mt-1">
      <p className="text-sm text-atencao-texto inline-flex items-start gap-1.5" data-laudo-vencido-aviso><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> O laudo atual venceu.{!podePedir && " Peça nova coleta à empresa responsável."}</p>
      {podePedir && <div><PedirColeta unidadeId={unidadeId} /></div>}
    </div>
  );
}

/** Até aqui, cada plano aparece inteiro; acima (rede de lojas), a lista mostra uma linha por plano, que abre no toque */
const PLANOS_ABERTOS = 3;

/** Os locais do plano, com os laudos de cada um */
const locaisDoCartao = (p: PlanoPortal) => (p.locais?.length ? p.locais : [{ unidadeId: p.unidadeId, unidadeNome: p.unidadeNome, laudos: p.laudos }]);
const nomesDosLocais = (p: PlanoPortal) => locaisDoCartao(p).map((l) => l.unidadeNome).join(", ");

/** O que pede atenção no plano, à vista mesmo com ele fechado */
function avisosDoPlano(p: PlanoPortal): string[] {
  const avisos: string[] = [];
  if (p.artNumero && !p.temArt && !p.artNoDocumento) avisos.push("Sem arquivo da ART");
  const locais = locaisDoCartao(p);
  if (locais.some((l) => !l.laudos.length)) avisos.push("Sem laudo do ar");
  if (locais.some((l) => l.laudos.find((x) => x.atual)?.situacao === "VENCIDO")) avisos.push("Laudo do ar vencido");
  return avisos;
}

function PlanoRecolhido({ p, podePedir, local }: { p: PlanoPortal; podePedir: boolean; local: string | null }) {
  const avisos = avisosDoPlano(p);
  const proxima = p.proximas?.find((o) => !o.aReagendar)?.data;
  return (
    <details className="group" data-plano-recolhido={p.id}>
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer px-5 py-3.5 min-h-[56px] flex items-center gap-3 hover:bg-surface-page">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink break-words">{nomesDosLocais(p)}</span>
            <StatusPill tom={TOM[p.situacao]} tamanho="sm">{LABEL_SITUACAO_PORTAL[p.situacao]}</StatusPill>
          </span>
          <span className="block text-xs text-ink-muted">
            Vigência até {dataBR(p.dataExpiracao)}{proxima && <> · Próxima manutenção {dataBR(proxima)}</>}
          </span>
          {avisos.length > 0 && (
            <span className="flex items-start gap-1 text-xs text-atencao-texto" data-avisos-plano><AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden /> {avisos.join(" · ")}</span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 text-ink-subtle shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <CartaoPlano p={p} podePedir={podePedir} local={local} />
    </details>
  );
}

function CartaoPlano({ p, podePedir, local }: { p: PlanoPortal; podePedir: boolean; local: string | null }) {
  // O plano de vários locais: o contato de um local (D-21) e quem filtrou a tela abrem o documento só daquele local
  const locais = locaisDoCartao(p).filter((l) => l.temDocumento), escolhido = local ?? (p.parcial && locais.length === 1 ? locais[0].unidadeId : null);
  const umLocal = locais.some((l) => l.unidadeId === escolhido) ? escolhido : null;
  const documento = (id: string | null) => `/api/portal/pmocs/${encodeURIComponent(p.id)}/documento?${id ? `local=${encodeURIComponent(id)}&` : ""}inline=1`;
  const registro = registroCompletoRt({ crea: p.rtCrea, registroUf: p.rtRegistroUf, rnp: p.rtRnp });
  return (
    <article className="px-5 py-5 space-y-4" data-plano-portal={p.id}>
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 text-base font-semibold text-ink break-words">{p.nome}</h2>
            <StatusPill tom={TOM[p.situacao]} tamanho="sm" data-situacao-plano={p.situacao}>{LABEL_SITUACAO_PORTAL[p.situacao]}</StatusPill>
          </div>
          <p className="text-sm text-ink-muted" data-locais-plano>{nomesDosLocais(p)} · vigência de {dataBR(p.dataInicio)} a {dataBR(p.dataExpiracao)}</p>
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
          {p.rtContato && <p className="text-sm text-ink-muted" data-rt-contato>Contato do RT: {p.rtContato}</p>}
          {p.artNoDocumento && <p className="text-sm text-ink-muted" data-art-no-documento>Arquivo da ART no fim do documento.</p>}
          {p.artNumero && !p.temArt && !p.artNoDocumento && (
            <p className="text-sm text-atencao-texto inline-flex items-start gap-1.5" data-art-sem-arquivo><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> Arquivo da ART não anexado ao plano. Peça a cópia à empresa responsável.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {/* O contato de um local que o plano não cobre não tem documento: a rota responde que não encontrou */}
          {(!p.parcial || locais.length > 0) && (
            <a href={documento(umLocal)} target="_blank" rel="noopener noreferrer" className={botao} data-documento-plano>
              <Download className="w-4 h-4" aria-hidden /> {umLocal ? "Documento do local" : "Documento do plano"}
            </a>
          )}
          {p.temArt && (
            <a href={`/api/portal/pmocs/${encodeURIComponent(p.id)}/art?inline=1`} target="_blank" rel="noopener noreferrer" className={botao} data-art-plano>
              <ScrollText className="w-4 h-4" aria-hidden /> ART
            </a>
          )}
        </div>
      </header>

      {!umLocal && locais.length > 1 && (
        <div data-documento-por-local>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5">Documento por local</h3>
          <div className="flex flex-wrap gap-2">
            {locais.map((l) => <a key={l.unidadeId} href={documento(l.unidadeId)} target="_blank" rel="noopener noreferrer" className={botao} data-documento-local={l.unidadeId}><FileText className="w-4 h-4" aria-hidden /> {l.unidadeNome}</a>)}
          </div>
        </div>
      )}

      {/* Fiscalização: o registro de cada mês (manutenções por equipamento, ocorrências e assinaturas), em PDF */}
      {!!p.meses?.length && (
        <form
          action={`/api/portal/pmocs/${encodeURIComponent(p.id)}/relatorio-mensal`} method="get" target="_blank"
          className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3" data-relatorio-mensal-plano={p.id}
        >
          <input type="hidden" name="inline" value="1" />
          {umLocal && <input type="hidden" name="local" value={umLocal} />}
          <label htmlFor={`mes-pmoc-${p.id}`} className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Registro do mês</label>
          <div className="flex items-center gap-2">
            <select
              id={`mes-pmoc-${p.id}`} name="mes" defaultValue={mesPadraoDoRelatorio(p.meses, hojeISO())} data-mes-pmoc
              className="bg-white border border-surface-border rounded-lg px-2.5 h-10 text-sm text-ink focus:outline-none focus:border-primary-500 min-w-0 flex-1 sm:flex-none sm:w-48"
            >
              {p.meses.map((m) => <option key={m} value={m}>{tituloDoMes(m)}</option>)}
            </select>
            <button type="submit" className={`${botao} shrink-0`} data-abrir-relatorio-mensal>
              <FileText className="w-4 h-4" aria-hidden /> Abrir
            </button>
          </div>
        </form>
      )}

      {p.feitas && p.proximas && (
        <div className="grid gap-4 md:grid-cols-2">
          <div data-os-feitas>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Manutenções feitas</h3>
            {p.feitas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma manutenção feita." /> : (
              <ul className="space-y-1">
                {p.feitas.map((o) => (
                  <li key={o.id} className="text-sm text-ink flex flex-wrap items-center gap-x-2" data-os-feita={o.numero}>
                    <span>{o.numero}{o.data && <> · {dataBR(o.data)}</>}{o.local && <span className="text-ink-muted"> · {o.local}</span>}</span>
                    {o.relatorio && <a href={linkDoRelatorioNoPortal(o.relatorio)} target="_blank" rel="noopener noreferrer" className="text-acento font-medium hover:underline inline-flex items-center gap-1 max-md:min-h-[44px] max-md:px-2"><FileText className="w-3.5 h-3.5" aria-hidden /> Relatório</a>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div data-os-proximas>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5 inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Próximas manutenções</h3>
            {p.proximas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma manutenção prevista." /> : (
              <ul className="space-y-1">
                {p.proximas.map((o) => (
                  <li key={`${o.data}-${o.numero ?? ""}`} className="text-sm text-ink flex flex-wrap items-center gap-x-2" data-proxima={o.data}>
                    <span>{dataBR(o.data)} · {o.numero ?? "a agendar"}{o.local && <span className="text-ink-muted"> · {o.local}</span>}</span>
                    {o.aReagendar && <StatusPill tom="atencao" tamanho="sm" data-a-reagendar>A reagendar</StatusPill>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="space-y-4" data-laudos-portal>
        {locaisDoCartao(p).map((l) => (
          <div key={l.unidadeId} data-laudos-do-local={l.unidadeId}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-0.5">Laudos da qualidade do ar · {l.unidadeNome}</h3>
            {/* Fiscalização: a falta do laudo e o laudo vencido ficam visíveis, com a ação */}
            {l.laudos.length === 0 ? (
              <>
                <p className="text-sm text-atencao-texto inline-flex items-start gap-1.5" data-laudo-falta><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> Sem laudo da qualidade do ar neste local.{!podePedir && " Peça a coleta à empresa responsável."}</p>
                {podePedir && <div><PedirColeta unidadeId={l.unidadeId} /></div>}
              </>
            ) : (
              <ul className="divide-y divide-surface-border">
                {l.laudos.map((x) => <LinhaLaudo key={x.id} l={x} urlArquivo={`/api/portal/laudos/${encodeURIComponent(x.id)}/arquivo?inline=1`} />)}
              </ul>
            )}
            {atualVencido(l.laudos) && <LaudoVencido unidadeId={l.unidadeId} podePedir={podePedir} />}
          </div>
        ))}
      </div>
    </article>
  );
}
