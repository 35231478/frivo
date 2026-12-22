/**
 * ROBÔ DE VARREDURA — as empresas dos cenários difíceis (tests/robo/cenarios.mjs; docs/varredura/robo/todo-clique.md).
 *
 * Cria, só no banco LOCAL de QA, duas empresas além da demonstração, cada uma com os quatro perfis do escritório e do
 * campo (administrador, financeiro, supervisor e técnico), todos com a senha de demonstração (nenhuma senha real):
 *  - "Robô Empresa Vazia": nenhum cliente, OS, conta ou cadastro. Só o técnico tem a ficha (o app liga pelo e-mail);
 *  - "Robô Sem Módulos": a mesma coisa, com todos os módulos opcionais desligados, menos o app do colaborador (sem ele,
 *    o técnico não entraria e o perfil ficaria sem varredura).
 * O guia de primeiro acesso do app fica desligado nas duas (os passos gravam e o robô bloqueia escrita).
 * Pode rodar de novo: o que existe é atualizado, não duplicado. Recusa qualquer banco que não seja local.
 *
 *   DATABASE_URL=postgresql://…/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-cenarios.ts
 */
import bcrypt from "bcryptjs";
import { Prisma, type Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CORES_PERFIL, PRESETS } from "@/lib/permissoes";
import { MODULOS_OPCIONAIS } from "@/lib/modulos/catalogo";
import { REGRAS_PRIMEIRO_ACESSO_PADRAO } from "@/lib/tecnico/primeiro-acesso";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { SENHA_DEMO, cnpjFicticio, cpfFicticio } from "@/scripts/vendas/demo-dados";
import { CENARIOS_EMPRESA, exigirBancoDeTeste } from "./seguranca.mjs";

/** O app do colaborador fica ligado na empresa sem módulos (ver o cabeçalho) */
const FICA_LIGADO = new Set(["app-tecnico"]);

async function empresaDoCenario(c: (typeof CENARIOS_EMPRESA)[keyof typeof CENARIOS_EMPRESA], raizCnpj: string) {
  const existente = await prisma.empresa.findFirst({ where: { email: c.emailEmpresa }, select: { id: true } });
  const empresa = existente ?? (await prisma.empresa.create({
    data: { nome: c.nome, nomeFantasia: c.nome, cnpj: cnpjFicticio(raizCnpj), email: c.emailEmpresa, cidade: "Goiânia", estado: "GO", plano: "PROFISSIONAL" },
    select: { id: true },
  }));
  const empresaId = empresa.id;
  await prisma.configuracao.upsert({
    where: { empresaId },
    update: { appPrimeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: false } as unknown as Prisma.InputJsonValue },
    create: { empresaId, appPrimeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: false } as unknown as Prisma.InputJsonValue },
  });
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  const perfil = async (tipo: "FINANCEIRO" | "SUPERVISOR" | "TECNICO", permissoes: unknown) =>
    (await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo }, select: { id: true } })) ??
    (await prisma.perfilAcesso.create({
      data: { empresaId, nome: tipo.charAt(0) + tipo.slice(1).toLowerCase(), tipo, permissoes: permissoes as Prisma.InputJsonValue, cor: CORES_PERFIL[tipo], padraoSistema: true },
      select: { id: true },
    }));
  const pessoas: { email: string; nome: string; role: Role; perfilAcessoId: string | null }[] = [
    { email: c.usuarios.admin, nome: "Ana Administradora (robô)", role: "ADMIN", perfilAcessoId: null },
    { email: c.usuarios.financeiro, nome: "Fábio Financeiro (robô)", role: "OPERADOR", perfilAcessoId: (await perfil("FINANCEIRO", PRESETS.FINANCEIRO)).id },
    { email: c.usuarios.supervisor, nome: "Sara Supervisora (robô)", role: "OPERADOR", perfilAcessoId: (await perfil("SUPERVISOR", PRESETS.SUPERVISOR)).id },
    { email: c.usuarios.tecnico, nome: "Tiago Técnico (robô)", role: "TECNICO", perfilAcessoId: (await perfil("TECNICO", PRESETS.TECNICO)).id },
  ];
  for (const p of pessoas) {
    await prisma.usuario.upsert({
      where: { email_empresaId: { email: p.email, empresaId } },
      update: { senha, ativo: true, role: p.role, perfilAcessoId: p.perfilAcessoId },
      create: { empresaId, nome: p.nome, email: p.email, senha, role: p.role, perfilAcessoId: p.perfilAcessoId },
    });
  }
  // A ficha do técnico (o modo técnico liga pelo e-mail do cadastro)
  if (!(await prisma.tecnico.findFirst({ where: { empresaId, email: c.usuarios.tecnico }, select: { id: true } }))) {
    await prisma.tecnico.create({
      data: { empresaId, nome: "Tiago Técnico (robô)", cpf: cpfFicticio(raizCnpj.slice(0, 9).padEnd(9, "7")), email: c.usuarios.tecnico, telefone: "62900000000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" },
    });
  }
  return empresaId;
}

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);
  const vazia = await empresaDoCenario(CENARIOS_EMPRESA.vazia, "61720394");
  const semModulos = await empresaDoCenario(CENARIOS_EMPRESA.modulos, "61720395");
  const quando = new Date();
  for (const modulo of MODULOS_OPCIONAIS) {
    const ativo = FICA_LIGADO.has(modulo);
    await prisma.empresaModulo.upsert({
      where: { empresaId_modulo: { empresaId: semModulos, modulo } },
      create: { empresaId: semModulos, modulo, ativo, alteradoEm: quando },
      update: { ativo, alteradoEm: quando },
    });
  }
  console.log(`Robô, cenários: empresa vazia ${vazia}; sem módulos ${semModulos} (${MODULOS_OPCIONAIS.length - FICA_LIGADO.size} módulos desligados).`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
