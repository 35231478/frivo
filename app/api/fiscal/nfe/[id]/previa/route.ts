import { responderPrevia } from "@/lib/nfe/previa-nfe-rota";
import { previaDaNota } from "@/lib/nfe/previa-nfe-server";

/** GET /api/fiscal/nfe/{id}/previa: a prévia do DANFE da nota que ainda não foi autorizada. Financeiro › Fiscal ou Emitir NF-e */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return responderPrevia((empresaId) => previaDaNota(empresaId, id));
}
