import type { Metadata } from "next";
import Link from "next/link";
import { HardHat } from "lucide-react";
import { requirePortalSession } from "@/lib/portal-server";
import { obrasDoPortal } from "@/lib/projetos/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { BarraAvanco } from "@/components/projetos/barra-avanco";

export const metadata: Metadata = { title: "Portal — Obras" };
export const dynamic = "force-dynamic";

/** As obras do cliente no portal: a situação, o avanço e o prazo de cada uma */
export default async function PortalObras() {
  const sessao = await requirePortalSession();
  const obras = await obrasDoPortal(sessao.user);
  if (!obras) return <SemAcesso />;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink flex items-center gap-2"><HardHat className="w-6 h-6 text-primary-600" aria-hidden /> Obras</h1>
      {!obras.length ? (
        <div className="bg-white rounded-card border border-surface-border p-6 text-center text-ink-muted text-sm" data-obras-vazio>Nenhuma obra.</div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" data-obras-portal>
          {obras.map((o) => (
            <li key={o.id}>
              <Link href={`/portal/obras/${o.id}`} className="block bg-white rounded-card border border-surface-border p-4 hover:border-acento transition-colors space-y-2" data-obra-portal={o.id}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-ink min-w-0 break-words"><span className="text-ink-muted tabular-nums">{o.numero}</span> {o.titulo}</p>
                  <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-surface-alt text-ink shrink-0">{o.situacao}</span>
                </div>
                {o.local && <p className="text-xs text-ink-muted">{o.local}</p>}
                <BarraAvanco percentual={o.avanco} esperado={o.avancoEsperado} />
                <p className={o.atrasada ? "text-xs text-atrasado-texto" : "text-xs text-ink-muted"} data-prazo-obra>{o.prazo}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
