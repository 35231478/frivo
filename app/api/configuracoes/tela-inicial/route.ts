import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { configTelaInicialSchema } from "@/lib/inicio/tela-inicial";
import { telaInicialDaEmpresa } from "@/lib/inicio/servidor";

/**
 * TELA INICIAL da empresa da sessão (lib/inicio): o que abre primeiro no escritório e no app de campo, para quem
 * não escolheu outra no próprio perfil. GET: Configurações › visualizar. PUT: Configurações › gerenciar.
 * Só telas do catálogo; quem não pode ver a escolhida cai na tela de sempre (a regra mora em lib/inicio).
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await telaInicialDaEmpresa(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const parsed = configTelaInicialSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = { telaInicialEscritorio: parsed.data.escritorio, telaInicialCampo: parsed.data.campo };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json(parsed.data);
}
