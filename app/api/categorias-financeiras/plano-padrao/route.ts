import { prisma } from "@/lib/prisma";
import { criarPlanoPadrao } from "@/lib/financeiro/plano-categorias-server";
import { json, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

/** "Criar o plano padrão": acrescenta os grupos e categorias que faltam (idempotente; nada existente muda) */
export async function POST() {
  const s = await sessaoPlano("criar");
  if ("resposta" in s) return s.resposta;
  const r = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`plano-categorias:${s.empresaId}`}))`;
    return criarPlanoPadrao(tx, s.empresaId);
  }, { timeout: 60_000 });
  return json(r);
}
