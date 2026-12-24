import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalTrocarSenhaForm } from "@/components/portal/portal-trocar-senha-form";
import { getPortalSession } from "@/lib/auth-portal";
import { marcaDaEntrada } from "@/lib/portal/empresa-da-entrada";
import { ROTA_INICIO_PORTAL } from "@/lib/portal/senha-provisoria";

export const metadata: Metadata = { title: "Portal do cliente · Criar senha" };
export const dynamic = "force-dynamic";

/**
 * 1º acesso ao portal com a senha provisória: só esta tela abre até o contato criar a própria senha.
 * Sem sessão, o login; sem troca pendente, o portal (nunca volta para cá: sem ciclo).
 */
export default async function PortalTrocarSenhaPage() {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) redirect("/portal/login");
  if (!sessao.user.trocarSenha) redirect(ROTA_INICIO_PORTAL);
  return (
    <PortalEntrada marca={await marcaDaEntrada(sessao.user.empresaId)}>
      <PortalTrocarSenhaForm nome={sessao.user.name ?? ""} email={sessao.user.email ?? ""} />
    </PortalEntrada>
  );
}
