import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { salvarConfig } from "@/lib/custos/servidor";
import { responderCustos } from "@/lib/custos/rotas";

/** O dono do Frivo grava a cotação do dólar e a parte da mensalidade que liga o aviso de custo (vazio = A definir). */
export async function PUT(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const corpo = await req.json().catch(() => ({}));
  return responderCustos(() => salvarConfig(corpo ?? {}, g.session.user.name ?? null));
}
