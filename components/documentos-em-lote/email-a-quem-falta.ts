import { EMAILS_POR_VEZ } from "@/lib/documentos/lote";
import { lerResposta } from "@/components/assinatura/documento-para-assinar";
import { plural } from "@/lib/texto/plural";
import type { EmailDoLote } from "@/lib/documentos/lote-server";

/** Manda o link por e-mail, uns poucos por chamada, contando o andamento. Para no primeiro erro que vale para todos. */
export async function enviarEmails(loteId: string, ids: readonly string[], aoAndar: (feitos: number) => void): Promise<{ enviados: number; falhas: number; erro: string | null }> {
  let enviados = 0, falhas = 0;
  for (let i = 0; i < ids.length; i += EMAILS_POR_VEZ) {
    const grupo = ids.slice(i, i + EMAILS_POR_VEZ);
    const r = await lerResposta<{ envios: EmailDoLote[] }>(fetch(`/api/documentos-em-lote/${loteId}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: grupo }) }));
    if (!r.ok) return { enviados, falhas, erro: r.erro };
    for (const e of r.dados.envios) if (e.ok) enviados++; else falhas++;
    aoAndar(Math.min(i + grupo.length, ids.length));
  }
  return { enviados, falhas, erro: null };
}

export const textoDosEmails = ({ enviados, falhas }: { enviados: number; falhas: number }) =>
  `${plural(enviados, "e-mail enviado", "e-mails enviados")}${falhas ? `, ${plural(falhas, "não enviado", "não enviados")}` : ""}.`;
