/**
 * Caçada do portal P4-1: o link da fatura e o da medição de obra aprovam só com o token (é o link que o escritório manda
 * por e-mail). O portal entrega o token também a quem NÃO aprova (a versão de impressão da fatura, o PDF do boletim da
 * obra): tirando "/imprimir" ou "/pdf" do endereço, o contato sem "Aprovar faturas" aprovava (e a medição virava conta
 * a receber) ou recusava. Agora, com a sessão do portal do MESMO cliente aberta no navegador, a aprovação e a recusa pelo
 * link seguem a permissão do contato. Sem sessão do portal (o link do e-mail), continua como sempre.
 */
import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";

export const MSG_SEM_APROVAR_NO_PORTAL = "Sem permissão para aprovar faturas. Fale com a empresa.";

/** 403 quando o contato do portal deste cliente não aprova; null = pode seguir */
export async function recusaPeloPortal(empresaId: string, clienteId: string): Promise<Response | null> {
  const s = await getPortalSession().catch(() => null);
  const u = s?.user;
  if (!u || u.empresaId !== empresaId || u.clienteId !== clienteId) return null;
  return u.permissoes?.aprovarMedicoes ? null : NextResponse.json({ erro: MSG_SEM_APROVAR_NO_PORTAL }, { status: 403 });
}
