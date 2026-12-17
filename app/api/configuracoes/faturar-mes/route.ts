import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";

/**
 * Faturar o mês (PR4): o dia de corte e a geração automática (desligada por padrão). Quem muda precisa de
 * Financeiro › Medições (a mesma permissão do "Gerar faturas"). Ligar grava quem ligou: as faturas automáticas
 * saem em nome dessa pessoa; desligar apaga. A empresa é sempre a da sessão.
 */
const DIA = z.number().int().min(1, "Escolha um dia de 1 a 28.").max(28, "Escolha um dia de 1 a 28.");
const corpoSchema = z.object({ corte: DIA, auto: z.boolean(), dia: DIA });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  const { corte, auto, dia } = parsed.data;
  const atual = await prisma.configuracao.findUnique({ where: { empresaId: user.empresaId }, select: { faturarMesAuto: true, faturarMesAutoPorId: true } });
  // Quem já ligou continua respondendo pelas faturas enquanto ficar ligado; ligar de novo passa para quem ligou agora
  const porId = !auto ? null : atual?.faturarMesAuto && atual.faturarMesAutoPorId ? atual.faturarMesAutoPorId : user.id;
  if (auto && !pode(user.permissoes as Permissoes, "financeiro", "medicoes", user.role)) {
    return NextResponse.json({ erro: "Sem permissão para faturar." }, { status: 403 });
  }
  const dados = { faturarMesCorte: corte, faturarMesAuto: auto, faturarMesDia: dia, faturarMesAutoPorId: porId };
  await prisma.configuracao.upsert({ where: { empresaId: user.empresaId }, create: { empresaId: user.empresaId, ...dados }, update: dados });
  return NextResponse.json({ corte, auto, dia });
}
