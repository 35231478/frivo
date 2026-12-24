import type { Metadata } from "next";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalEsqueciSenhaForm } from "@/components/portal/portal-esqueci-senha-form";
import { marcaDaEntrada } from "@/lib/portal/empresa-da-entrada";

export const metadata: Metadata = { title: "Portal do cliente — Esqueci minha senha" };
export const dynamic = "force-dynamic";

/** UX-5 (Y13): cliente travado fora do horário comercial pede uma nova senha sozinho. */
export default async function PortalEsqueciSenhaPage() {
  return (
    <PortalEntrada marca={await marcaDaEntrada()}>
      <PortalEsqueciSenhaForm />
    </PortalEntrada>
  );
}
