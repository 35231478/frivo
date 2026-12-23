import { NextRequest } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { salvarPreco } from "@/lib/custos/servidor";
import { responderCustos } from "@/lib/custos/rotas";

/** O dono do Frivo grava o preço de um item: valor (vazio = A definir), moeda e a fonte do preço. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ item: string }> }) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const { item } = await params;
  const corpo = await req.json().catch(() => ({}));
  return responderCustos(() => salvarPreco(item, corpo ?? {}, g.session.user.name ?? null));
}
