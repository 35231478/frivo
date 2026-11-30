import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { requirePortalSession } from "@/lib/portal-server";
import { obraDoPortal } from "@/lib/projetos/portal-server";
import { reais } from "@/lib/projetos/planilha";
import { RelatorioObraCorpo } from "@/components/projetos/relatorio-obra";

export const metadata: Metadata = { title: "Portal — Obra" };
export const dynamic = "force-dynamic";

const dataBR = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const tamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * A obra no portal: a situação, o avanço, as etapas, as próximas OS e todas as OS (o número abre o relatório da OS),
 * os documentos marcados como visíveis ao cliente, as medições com o boletim e a aprovação, e o relatório da obra.
 */
export default async function PortalObra({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePortalSession();
  const { id } = await params;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origem = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : null;
  const o = await obraDoPortal(sessao.user, id, origem);
  if (!o) notFound();
  const secoes = (
    <>
      {o.proximas.length > 0 && (
        <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-proximas-os>
          <h2 className="text-base font-semibold text-ink">Próximas ordens de serviço</h2>
          <ul className="text-sm divide-y divide-surface-border/60">
            {o.proximas.map((x) => (
              <li key={x.numero} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0"><span className="font-medium">{x.numero}</span>{x.etapa && <span className="text-ink-muted"> · {x.etapa}</span>}</span>
                <span className="text-ink-muted tabular-nums">{dataBR(x.data)} · {x.situacao}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {o.medicoes && o.medicoes.length > 0 && (
        <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-medicoes-portal>
          <h2 className="text-base font-semibold text-ink">Medições</h2>
          <ul className="text-sm divide-y divide-surface-border/60">
            {o.medicoes.map((m) => (
              <li key={m.titulo} className="py-2 flex flex-wrap items-center justify-between gap-2" data-medicao-portal>
                <span className="min-w-0">
                  <a href={m.href} target="_blank" rel="noopener noreferrer" className="font-medium text-acento hover:underline">{m.titulo}</a>
                  <span className="text-ink-muted"> · {m.periodo}</span>
                </span>
                <span className="flex items-center gap-2">
                  {m.valor !== null && <span className="tabular-nums text-ink" data-valor-medicao>{reais(m.valor)}</span>}
                  {m.aprovar
                    ? <a href={m.href} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold rounded-full px-2.5 py-0.5 bg-atencao-claro text-atencao-texto" data-aprovar-medicao>Aguardando sua aprovação</a>
                    : <span className="text-xs text-ink-muted">{m.situacao}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {o.documentos && o.documentos.length > 0 && (
        <section className="bg-white rounded-card shadow-card p-4 md:p-6 space-y-3" data-documentos-portal>
          <h2 className="text-base font-semibold text-ink">Documentos</h2>
          <ul className="text-sm divide-y divide-surface-border/60">
            {o.documentos.map((d) => (
              <li key={d.id} className="py-2 flex items-center justify-between gap-2">
                <span className="min-w-0 flex items-start gap-2">
                  <FileText className="w-4 h-4 mt-0.5 text-ink-muted shrink-0" aria-hidden />
                  <span className="min-w-0"><span className="text-ink break-words">{d.nome}</span><span className="block text-xs text-ink-muted">{d.tipo} · {tamanho(d.tamanho)} · {dataBR(d.data)}</span></span>
                </span>
                <a href={d.href} className="p-2 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt shrink-0" aria-label={`Baixar ${d.arquivo}`} data-baixar-documento-portal><Download className="w-4 h-4" aria-hidden /></a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Link href="/portal/obras" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Obras</Link>
        <a href={o.relatorioPdf} target="_blank" rel="noopener noreferrer" data-relatorio-portal
          className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium">
          <Download className="w-4 h-4" aria-hidden /> Relatório da obra
        </a>
      </div>
      <RelatorioObraCorpo r={o.relatorio} depoisDoResumo={secoes} />
    </div>
  );
}

