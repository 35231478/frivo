import Link from "next/link";
import { FileText, Package } from "lucide-react";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ROTULO_ESTADO_TIPO, type EstadoTipoNota, type StatusTipoNota } from "@/lib/nfse/cidade";

const TOM: Record<EstadoTipoNota, TomStatus> = { PRONTA: "ok", INCOMPLETA: "atencao", NAO_CONFIGURADA: "previsto", ERRO: "atrasado", EM_BREVE: "acento" };

/**
 * Status por tipo de nota (22/12), no topo de Dados fiscais: NFS-e e NF-e de produto, cada uma configurada ou não, com o
 * que falta (abre ao clicar) e o atalho para onde se configura.
 */
export function StatusTiposNota({ tipos }: { tipos: StatusTipoNota[] }) {
  return (
    <section aria-label="Notas fiscais da empresa" className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-status-tipos-nota>
      {tipos.map((t) => (
        <div key={t.tipo} className="rounded-card border border-surface-border bg-white p-4 flex flex-col gap-2" data-tipo-nota={t.tipo} data-estado={t.estado}>
          <div className="flex items-start gap-2">
            <span className="p-1.5 rounded-md bg-surface-alt shrink-0">
              {t.tipo === "NFSE" ? <FileText className="w-4 h-4 text-acento" aria-hidden /> : <Package className="w-4 h-4 text-acento" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink">{t.titulo}</h3>
              <StatusPill tom={TOM[t.estado]} data-estado-tipo={t.estado}>{ROTULO_ESTADO_TIPO[t.estado]}</StatusPill>
            </div>
          </div>
          <p className="text-xs text-ink-muted" data-texto-tipo>{t.texto}</p>
          {t.faltas.length > 0 && (
            <details className="text-xs text-ink" data-faltas-tipo>
              <summary className="cursor-pointer font-medium text-primary-700 hover:underline">Ver o que falta</summary>
              <ul className="mt-1.5 list-disc pl-4 space-y-0.5 text-ink-muted">
                {t.faltas.map((f) => <li key={f} data-falta>{f}</li>)}
              </ul>
            </details>
          )}
          <Link href={t.href} className="mt-auto text-xs font-medium text-primary-700 hover:underline self-start" data-configurar-tipo={t.tipo}>
            {t.tipo === "NFSE" ? "Configurar abaixo" : "Abrir NF-e de produto"}
          </Link>
        </div>
      ))}
    </section>
  );
}
