import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { diasAvisoVeiculo, veiculoAvisoDiasSchema } from "@/lib/veiculos/despesas";

/**
 * VEÍCULOS da empresa da sessão (PR 6 da varredura, VE-18): quantos dias antes os documentos e as revisões avisam.
 * GET: quem vê a frota ou Configurações. PUT: Configurações › gerenciar.
 * O campo na tela de Configurações é pedido à sessão Configurações; esta rota já grava e valida
 * (a tela geral de Configurações não sobrescreve este campo).
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["veiculos", "visualizar"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const c = await prisma.configuracao.findUnique({ where: { empresaId: guard.session.user!.empresaId }, select: { veiculoAvisoDias: true } });
  return NextResponse.json({ avisoDias: diasAvisoVeiculo(c?.veiculoAvisoDias) });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "veiculos");
  if (desligado) return desligado;
  const empresaId = guard.session.user!.empresaId;
  const parsed = veiculoAvisoDiasSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = { veiculoAvisoDias: parsed.data.avisoDias };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json({ avisoDias: parsed.data.avisoDias });
}
