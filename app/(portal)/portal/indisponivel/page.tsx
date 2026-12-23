import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { getPortalSession } from "@/lib/auth-portal";
import { modulosDoPortal } from "@/lib/portal/modulos-server";
import { ROTA_INICIO_PORTAL } from "@/lib/portal/senha-provisoria";
import { portalLogout } from "@/app/(portal)/portal/actions";

export const metadata: Metadata = { title: "Portal do cliente" };
export const dynamic = "force-dynamic";

/**
 * Caçada do portal P4-3: o portal desligado pela empresa (Loja de Módulos). Toda página do portal manda para cá
 * (requirePortalSession); antes só o layout conferia, e quem já estava com o portal aberto seguia navegando pelo menu
 * (o layout não roda de novo na navegação) e via faturas, chamados e documentos. Religado, volta ao Início.
 */
export default async function PortalIndisponivelPage() {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) redirect("/portal/login");
  if ((await modulosDoPortal(sessao.user.empresaId)).portal) redirect(ROTA_INICIO_PORTAL);
  return (
    <PortalEntrada>
      <PortalDesligado />
      <form action={portalLogout} className="mt-4 text-center">
        <button type="submit" className="text-sm text-acento hover:underline" data-portal-sair>Sair</button>
      </form>
    </PortalEntrada>
  );
}
