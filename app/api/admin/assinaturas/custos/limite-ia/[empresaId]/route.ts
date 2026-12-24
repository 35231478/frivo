import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { salvarLimiteIa } from "@/lib/custos/servidor";
import { responderCustos } from "@/lib/custos/rotas";

/** O dono do Frivo define o limite de gasto da Frivo IA de uma empresa (US$ por mês; vazio = o padrão). */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ empresaId: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { empresaId } = await params;
  const corpo = await req.json().catch(() => ({}));
  return responderCustos(() => salvarLimiteIa(empresaId, corpo ?? {}, g.session.user.name ?? null));
}
