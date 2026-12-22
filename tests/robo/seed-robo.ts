/**
 * ROBÔ DE VARREDURA — os perfis que faltam na empresa de demonstração (docs/varredura/robo/README.md).
 *
 * Roda DEPOIS do seed da demonstração (scripts/vendas/seed-demo.ts), no mesmo banco local, e só acrescenta:
 *  - um usuário do perfil Financeiro (permissões do preset FINANCEIRO);
 *  - um gestor só do operacional (preset SUPERVISOR) e um usuário com o mínimo (só ver o painel), para o app do gestor;
 *  - no primeiro cliente, o portal ligado e dois contatos: o Administrador do portal (todos os locais) e um
 *    Usuário de local (só o primeiro local do cliente);
 *  - o guia de primeiro acesso do app do técnico DESLIGADO: os passos dele gravam (o robô bloqueia toda escrita na
 *    exploração), então o guia nunca sairia da frente e o resto do app ficaria sem varredura.
 *
 * Todos entram com a senha de demonstração (SENHA_DEMO, a mesma da administradora do seed): nenhuma senha real.
 * Pode rodar de novo: o que já existe é atualizado, não duplicado. Recusa qualquer banco que não seja local.
 *
 *   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa npx vite-node --config vitest.config.ts tests/robo/seed-robo.ts
 */
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CORES_PERFIL, PRESETS, montarPermissoes } from "@/lib/permissoes";
import { REGRAS_PRIMEIRO_ACESSO_PADRAO } from "@/lib/tecnico/primeiro-acesso";
import { PERMISSOES_PORTAL } from "@/lib/utils";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";
import { LOGIN_GESTORA, SENHA_DEMO } from "@/scripts/vendas/demo-dados";
import { ROBO_FINANCEIRO, ROBO_GESTOR, ROBO_MINIMO, ROBO_PORTAL_ADMIN, ROBO_PORTAL_LOCAL, exigirBancoDeTeste } from "./seguranca.mjs";

async function main() {
  exigirBancoLocal();
  exigirBancoDeTeste(process.env.DATABASE_URL);

  const gestora = await prisma.usuario.findFirst({ where: { email: LOGIN_GESTORA.email }, select: { empresaId: true } });
  if (!gestora?.empresaId) throw new Error(`A demonstração não está no banco (falta ${LOGIN_GESTORA.email}). Rode antes scripts/vendas/seed-demo.ts.`);
  const empresaId = gestora.empresaId;
  const senha = await bcrypt.hash(SENHA_DEMO, 10);

  // Financeiro: perfil de acesso com o preset, usuário OPERADOR (as permissões vêm do perfil)
  const perfil =
    (await prisma.perfilAcesso.findFirst({ where: { empresaId, tipo: "FINANCEIRO" }, select: { id: true } })) ??
    (await prisma.perfilAcesso.create({
      data: { empresaId, nome: "Financeiro", tipo: "FINANCEIRO", permissoes: PRESETS.FINANCEIRO as unknown as Prisma.InputJsonValue, cor: CORES_PERFIL.FINANCEIRO, padraoSistema: true },
      select: { id: true },
    }));
  await prisma.usuario.upsert({
    where: { email_empresaId: { email: ROBO_FINANCEIRO.email, empresaId } },
    update: { senha, ativo: true, perfilAcessoId: perfil.id, role: "OPERADOR" },
    create: { empresaId, nome: ROBO_FINANCEIRO.nome, email: ROBO_FINANCEIRO.email, senha, role: "OPERADOR", perfilAcessoId: perfil.id },
  });

  // Gestor do operacional e usuário mínimo: perfis próprios do robô (o mínimo só vê o painel)
  for (const [def, nomePerfil, tipo, permissoes] of [
    [ROBO_GESTOR, "Supervisor (robô)", "SUPERVISOR", PRESETS.SUPERVISOR],
    [ROBO_MINIMO, "Mínimo (robô)", "PERSONALIZADO", montarPermissoes({ dashboard: ["visualizar"] })],
  ] as const) {
    const p =
      (await prisma.perfilAcesso.findFirst({ where: { empresaId, nome: nomePerfil }, select: { id: true } })) ??
      (await prisma.perfilAcesso.create({
        data: { empresaId, nome: nomePerfil, tipo, permissoes: permissoes as unknown as Prisma.InputJsonValue, cor: CORES_PERFIL[tipo] ?? CORES_PERFIL.PERSONALIZADO },
        select: { id: true },
      }));
    await prisma.perfilAcesso.update({ where: { id: p.id }, data: { permissoes: permissoes as unknown as Prisma.InputJsonValue } });
    await prisma.usuario.upsert({
      where: { email_empresaId: { email: def.email, empresaId } },
      update: { senha, ativo: true, perfilAcessoId: p.id, role: "OPERADOR" },
      create: { empresaId, nome: def.nome, email: def.email, senha, role: "OPERADOR", perfilAcessoId: p.id },
    });
  }

  // Portal: o primeiro cliente com local (unidade) ganha o portal e os dois contatos
  const cliente = await prisma.cliente.findFirst({
    where: { empresaId, ativo: true, unidades: { some: {} } },
    orderBy: { criadoEm: "asc" },
    select: { id: true, unidades: { select: { id: true }, orderBy: { criadoEm: "asc" }, take: 1 } },
  });
  if (!cliente) throw new Error("A demonstração não tem cliente com local.");
  await prisma.cliente.update({ where: { id: cliente.id }, data: { portalAtivo: true } });
  const todas = Object.fromEntries(PERMISSOES_PORTAL.map((p) => [p.chave, true]));

  for (const [def, papel] of [[ROBO_PORTAL_ADMIN, "ADMINISTRADOR"], [ROBO_PORTAL_LOCAL, "LOCAL"]] as const) {
    const dados = {
      nome: def.nome, email: def.email, senha, ativo: true, trocarSenha: false, papelPortal: papel,
      permissoes: todas as Prisma.InputJsonValue, acessoConcedidoEm: new Date(), acessoBloqueadoEm: null,
    };
    const existente = await prisma.contatoCliente.findFirst({ where: { empresaId, email: def.email }, select: { id: true } });
    const contato = existente
      ? await prisma.contatoCliente.update({ where: { id: existente.id }, data: { ...dados, clienteId: cliente.id }, select: { id: true } })
      : await prisma.contatoCliente.create({ data: { ...dados, empresaId, clienteId: cliente.id }, select: { id: true } });
    await prisma.contatoClienteLocal.deleteMany({ where: { contatoId: contato.id } });
    if (papel === "LOCAL") {
      await prisma.contatoClienteLocal.create({ data: { empresaId, contatoId: contato.id, unidadeId: cliente.unidades[0].id, padrao: true } });
    }
  }
  // App do técnico: o guia de primeiro acesso desligado (ver o cabeçalho)
  await prisma.configuracao.updateMany({
    where: { empresaId },
    data: { appPrimeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: false } as unknown as Prisma.InputJsonValue },
  });

  console.log(`Robô: financeiro ${ROBO_FINANCEIRO.email}; gestor ${ROBO_GESTOR.email}; mínimo ${ROBO_MINIMO.email}; portal ${ROBO_PORTAL_ADMIN.email} (administrador) e ${ROBO_PORTAL_LOCAL.email} (um local).`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
