import Link from "next/link";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { ROTULO_ESTADO_LINHA, type AlertaNota, type BlocoNota, type EstadoLinha } from "@/lib/nfse/cidade";

const TOM: Record<EstadoLinha, TomStatus> = {
  CONFIGURADO: "ok", DESCONFIGURADO: "previsto", RECUSADO: "atrasado", VENCIDO: "atrasado", VENCENDO: "atencao", EM_TESTE: "acento",
};

/**
 * Notas fiscais da empresa (22/12), no topo de Dados fiscais: os alertas (certificado vencido ou vencendo, emissor
 * recusou) e um bloco por tipo de nota, uma linha por função, com o status e o botão que leva a corrigir.
 */
export function BlocosNotas({ alertas, blocos }: { alertas: AlertaNota[]; blocos: BlocoNota[] }) {
  return (
    <section aria-label="Notas fiscais da empresa" className="space-y-3" data-status-tipos-nota>
      {alertas.map((a) => (
        <div key={a.id} role="alert" data-alerta-nota={a.id}
          className={cn("flex flex-wrap items-start gap-3 rounded-card p-3", a.tom === "erro" ? "bg-atrasado-claro" : "bg-atencao-claro")}>
          {a.tom === "erro"
            ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-atrasado-texto" aria-hidden />
            : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao-texto" aria-hidden />}
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-sm font-semibold text-ink">{a.titulo}</p>
            <p className="text-xs text-ink-muted">{a.texto}</p>
          </div>
          <Link href={a.href} className="shrink-0 text-xs font-medium text-primary-700 hover:underline" data-acao-alerta={a.id}>{a.acao}</Link>
        </div>
      ))}
      <div className="grid grid-cols-1 gap-3">
        {blocos.map((b) => (
          <div key={b.tipo} className="rounded-card border border-surface-border bg-white" data-tipo-nota={b.tipo}>
            <h3 className="px-4 pt-3 pb-2 text-sm font-semibold text-ink border-b border-surface-border">{b.titulo}</h3>
            <ul className="divide-y divide-surface-border">
              {b.linhas.map((l) => (
                <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:flex" data-linha-nota={l.id} data-estado={l.estado}>
                  <div className="min-w-0 row-span-2 sm:flex-1">
                    <p className="text-sm text-ink">{l.titulo}</p>
                    {l.detalhe && <p className="text-xs text-ink-muted" data-detalhe-linha>{l.detalhe}</p>}
                  </div>
                  <StatusPill tom={TOM[l.estado]} className="justify-self-end shrink-0" data-estado-linha={l.estado}>{ROTULO_ESTADO_LINHA[l.estado]}</StatusPill>
                  {l.acao
                    ? <Link href={l.href} className="justify-self-end text-right text-xs font-medium text-primary-700 hover:underline sm:w-36 sm:shrink-0" data-acao-linha={l.id}>{l.acao}</Link>
                    : <span className="hidden sm:block sm:w-36 sm:shrink-0" aria-hidden />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
