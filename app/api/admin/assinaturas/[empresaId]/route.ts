import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { acaoDoDono } from "@/lib/assinatura/servidor";
import { responderAssinatura } from "@/lib/assinatura/rotas";

/**
 * O dono do Frivo, numa empresa: isentar, tirar a isenção, dar teste grátis, prorrogar o teste ({ dias }), trocar o plano
 * ({ planoId }) e aplicar um cupom ({ cupom }), marcar um reajuste ({ valor, data }) e cancelá-lo. Cada ação entra no histórico com o nome de quem fez. Nada é apagado.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { empresaId } = await params;
  const corpo = (await req.json().catch(() => ({}))) as { acao?: unknown; planoId?: unknown; dias?: unknown; cupom?: unknown; valor?: unknown; data?: unknown };
  return responderAssinatura(() => acaoDoDono(empresaId, corpo ?? {}, new Date(), g.session.user?.name ?? null));
}
