import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { acaoDoDono } from "@/lib/assinatura/servidor";
import { responderAssinatura } from "@/lib/assinatura/rotas";

/** O dono do Frivo isenta uma empresa, tira a isenção ou dá teste grátis (nada é apagado). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { empresaId } = await params;
  const corpo = (await req.json().catch(() => ({}))) as { acao?: unknown; planoId?: unknown };
  return responderAssinatura(() => acaoDoDono(empresaId, corpo.acao, corpo.planoId));
}
