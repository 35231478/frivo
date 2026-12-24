/**
 * D-22 (22/12): ao entregar ou cancelar a obra, a caixa marcada cancela as OS futuras não iniciadas, com o motivo da
 * mudança. É um segundo passo: a obra já mudou; se o cancelamento falhar, o aviso diz e as OS ficam.
 */
export const urlFuturasDaObra = (projetoId: string) => `/api/projetos/${projetoId}/os/cancelar`;

export async function cancelarFuturasDaObra(projetoId: string, motivo: string): Promise<{ ok: boolean; texto: string }> {
  try {
    const r = await fetch(urlFuturasDaObra(projetoId), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: true, motivo, etapaId: null }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) return { ok: false, texto: `As OS futuras não foram canceladas: ${String(d?.erro ?? "sem resposta do sistema").replace(/\.$/, "")}. Use Cancelar OS futuras na aba OS.` };
    const n = d?.feito?.canceladas?.length ?? 0;
    const ficaram = d?.feito?.travadas?.length ?? 0;
    return { ok: true, texto: `${n === 1 ? "1 OS futura cancelada" : `${n} OS futuras canceladas`}.${ficaram ? ` ${ficaram === 1 ? "1 ficou" : `${ficaram} ficaram`}: ${d.feito.travadas[0].motivo}.` : ""}` };
  } catch {
    return { ok: false, texto: "As OS futuras não foram canceladas: sem conexão. Use Cancelar OS futuras na aba OS." };
  }
}
