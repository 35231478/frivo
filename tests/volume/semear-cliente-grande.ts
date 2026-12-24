/**
 * Grava `empresa-cliente-grande.ts` na empresa de demonstração, só em banco local de teste (nome terminado em _qa).
 *   DATABASE_URL=postgresql://…@localhost/frivo_grande_qa npm run volume:cliente-grande   (depois do seed da demonstração)
 */
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "../robo/seguranca.mjs";
import { semearClienteGrande } from "./empresa-cliente-grande";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const u = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true } });
  if (!u?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const p = { empresaId: u.empresaId, usuarioId: u.id, hoje: chaveHojeBR() };
  await prisma.$transaction((tx) => semearClienteGrande(tx, p), { timeout: 600_000, maxWait: 10_000 });
}
main().catch((e) => { console.error(String(e).slice(-1500)); process.exitCode = 1; }).finally(() => prisma.$disconnect());
