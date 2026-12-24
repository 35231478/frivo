import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { COLUNA_PRAZO, prazosAvisoSchema, type PrazosAviso } from "@/lib/prazos-aviso";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";

/**
 * PRAZOS DE AVISO da empresa da sessão (GER-05): garantia do equipamento, fora da faixa e garantia da obra, em dias.
 * GET e PUT: Configurações (visualizar e gerenciar). O PUT grava só o que vier (um ou mais dos três).
 * O campo na tela de Configurações é pedido à sessão Configurações; esta rota já grava e valida
 * (a tela geral de Configurações não sobrescreve estes campos).
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await prazosAvisoDaEmpresa(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const parsed = prazosAvisoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = Object.fromEntries(
    (Object.entries(parsed.data) as [keyof PrazosAviso, number][]).map(([k, v]) => [COLUNA_PRAZO[k], v]),
  );
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json(await prazosAvisoDaEmpresa(empresaId));
}
