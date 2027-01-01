/**
 * Grava `empresa-operacao.ts` na empresa de demonstração, só em banco local de teste (nome terminado em _qa).
 *   OPERACAO_DIA=2027-01-05 DATABASE_URL=postgresql://…@localhost/frivo_operacao_qa npm run volume:operacao   (depois do seed da demonstração)
 * Cria o acesso do app `operacao.1@volume.exemplo`, com a mesma senha da gestora da demonstração.
 */
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA } from "@/scripts/vendas/demo-dados";
import { exigirBancoDeTeste } from "../robo/seguranca.mjs";
import { semearOperacao } from "./empresa-operacao";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const u = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { id: true, empresaId: true, senha: true } });
  if (!u?.empresaId) throw new Error("A demonstração não está no banco. Rode antes scripts/vendas/seed-demo.ts.");
  const empresaId = u.empresaId;
  // As pessoas da demonstração saem de cena: ficam os 40 colaboradores daqui
  await prisma.tecnico.updateMany({ where: { empresaId }, data: { ativo: false } });
  await prisma.equipe.updateMany({ where: { empresaId }, data: { status: "INATIVA" } });
  await prisma.$transaction((tx) => semearOperacao(tx, { empresaId, usuarioId: u.id, hoje: process.env.OPERACAO_DIA ?? chaveHojeBR() }), { timeout: 600_000, maxWait: 10_000 });
  const perfil = await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo: "TECNICO" }, select: { id: true } });
  await prisma.usuario.create({ data: { empresaId, nome: "Técnico da operação", email: "operacao.1@volume.exemplo", senha: u.senha, role: "TECNICO", perfilAcessoId: perfil?.id } });
}
main().catch((e) => { console.error(String(e).slice(-1500)); process.exitCode = 1; }).finally(() => prisma.$disconnect());
