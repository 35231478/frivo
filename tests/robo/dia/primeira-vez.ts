/**
 * ROBÔ — PRIMEIRA VEZ NO APP (docs/app-tecnico/primeira-vez.md): depois do seed-dia, deixa a Ana e o Bruno como quem
 * acabou de receber o acesso: senha para trocar no primeiro login, guia do primeiro acesso ligado e checklist do veículo
 * obrigatório antes da primeira OS. Só na base local.
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts tests/robo/dia/primeira-vez.ts dia.json
 */
import { readFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { exigirBancoDeTeste } from "../seguranca.mjs";

const NOVATOS = ["Ana", "Bruno"];
const MODELO = "Robô Dia: checklist do veículo";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const dia = JSON.parse(readFileSync(process.argv.at(-1)!, "utf8")) as { dia: string; empresaId: string; pessoas: Record<string, { usuarioId: string; tecnicoId: string }> };
  const { empresaId } = dia;
  const quem = NOVATOS.map((p) => dia.pessoas[p]);
  await prisma.usuario.updateMany({ where: { id: { in: quem.map((x) => x.usuarioId) } }, data: { trocarSenha: true } });
  await prisma.appPrimeiroAcessoRegistro.deleteMany({ where: { empresaId, usuarioId: { in: quem.map((x) => x.usuarioId) } } });
  const modelo = (await prisma.checklistTemplate.findFirst({ where: { empresaId, nome: MODELO }, select: { id: true } }))
    ?? await prisma.checklistTemplate.create({
      data: {
        empresaId, nome: MODELO, frequencia: "DIARIO",
        itens: { create: [["Pneus", "Pneus calibrados e sem desgaste"], ["Motor", "Nível do óleo"], ["Segurança", "Extintor dentro da validade"], ["Segurança", "Escada presa no rack"]].map(([categoria, descricao], ordem) => ({ categoria, descricao, ordem })) },
      }, select: { id: true },
    });
  await prisma.configuracao.update({
    where: { empresaId },
    data: {
      appPrimeiroAcesso: { ativo: true },
      checklistDiarioAtivo: true, checklistDiarioTemplateId: modelo.id, checklistDiarioTodos: false, checklistDiarioTecnicos: quem.map((x) => x.tecnicoId),
      checklistDiarioDias: [0, 1, 2, 3, 4, 5, 6], checklistDiarioDesde: new Date(`${dia.dia}T00:00:00Z`),
    },
  });
  console.log("Robô (primeira vez): Ana e Bruno com senha para trocar, guia ligado e checklist do veículo obrigatório.");
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
