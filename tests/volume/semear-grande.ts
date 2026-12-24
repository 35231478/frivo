/**
 * Grava a empresa grande de `empresa-grande.ts` (3 anos) na empresa de demonstração, só em banco local de teste (nome terminado em _qa).
 *   DATABASE_URL=postgresql://…@localhost/frivo_volume_qa npx vite-node --config vitest.config.ts tests/volume/semear-grande.ts   (depois do seed da demonstração)
 */
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "../robo/seguranca.mjs";
import { semearGrande } from "./empresa-grande";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const u = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!u?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  await semearGrande(prisma, { empresaId: u.empresaId, usuarioId: u.id, hoje: chaveHojeBR() });
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
