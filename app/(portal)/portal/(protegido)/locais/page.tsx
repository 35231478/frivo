import type { Metadata } from "next";
import { requirePortalSession } from "@/lib/portal-server";
import { resumoDosLocais } from "@/lib/portal/locais-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { LocaisPortal } from "@/components/portal/locais-portal";

export const metadata: Metadata = { title: "Portal · Locais" };
export const dynamic = "force-dynamic";

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 100) : "");

/**
 * O gestor de rede: cada local numa linha, com o que está parado, vencido, a agendar ou para aprovar. O Usuário de local
 * só vê os locais dele, e cada número só aparece com a permissão da tela dele (lib/portal/locais-server).
 */
export default async function PortalLocais(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePortalSession();
  const sp = (await props?.searchParams) ?? {};
  const locais = await resumoDosLocais(user);
  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Locais" dica="Primeiro os locais com equipamento parado ou laudo vencido. Cada pendência abre a lista já filtrada pelo local. Faturas e notas não são separadas por local." />
      <LocaisPortal locais={locais} inicial={{ q: texto(sp.q), f: texto(sp.f) }} />
    </div>
  );
}
