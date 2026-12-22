import { getEmailsCobranca } from "@/lib/email";
import { normalizarEmails } from "@/lib/nfse/emails";

/**
 * EDITOR DA NOTA (Frente F, item 3b): os e-mails sugeridos para receber a NFS-e (o envio: envio-email-server.ts).
 */

export type ClienteEmails = { id: string; email?: string | null; emailsFaturamento?: string[] | null; emailsCopia?: string[] | null };

/** Os e-mails sugeridos na emissão: os de cobrança do cliente e, depois, os de cópia */
export async function emailsSugeridos(cliente: ClienteEmails): Promise<string[]> {
  return normalizarEmails([...(await getEmailsCobranca(cliente)), ...(cliente.emailsCopia ?? [])]);
}
