import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, HardHat } from "lucide-react";
import { PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { StatusPill } from "@/components/ui/status-pill";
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
      <PortalTitulo titulo="Obras" descricao="Situação, avanço e prazo de cada obra." />
      {!obras.length ? (
        <div className="bg-white rounded-card border border-surface-border shadow-card" data-obras-vazio>
          <PortalVazio icone={HardHat} titulo="Nenhuma obra" texto="As obras em andamento e as entregues aparecem aqui." />
        </div>
      ) : (
        <PortalSecao titulo="Obras" apoio={obras.length} corpo="lista">
          <ul className="divide-y divide-surface-linha" data-obras-portal>
            {obras.map((o) => (
              <li key={o.id}>
                <Link href={`/portal/obras/${o.id}`} className="grid gap-3 px-5 py-4 hover:bg-surface-page transition-colors md:grid-cols-[minmax(0,1fr)_240px_auto] md:items-center" data-obra-portal={o.id}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink break-words"><span className="font-mono text-xs text-ink-muted mr-1.5">{o.numero}</span>{o.titulo}</p>
                    <p className={o.atrasada ? "text-xs text-atrasado-texto mt-0.5" : "text-xs text-ink-muted mt-0.5"} data-prazo-obra>{[o.local, o.prazo].filter(Boolean).join(" · ")}</p>
                  </div>
                  <BarraAvanco percentual={o.avanco} esperado={o.avancoEsperado} />
                  <span className="flex items-center gap-2 md:justify-end">
                    <StatusPill tom={o.atrasada ? "atrasado" : "previsto"} tamanho="sm">{o.situacao}</StatusPill>
                    <ChevronRight className="hidden md:block w-4 h-4 text-ink-subtle" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </PortalSecao>
      )}
    </div>
  );
}
