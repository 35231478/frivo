import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revogarEndereco } from "@/lib/push/revogados";

/** DELETE /api/push/aparelhos/[id] — revoga um aparelho (só os do próprio usuário; o de outro é 404). */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const { id } = await params;
  const userId = session.user!.id;
  const aparelho = await prisma.pushSubscription.findFirst({ where: { id, userId }, select: { endpoint: true } });
  if (!aparelho) return NextResponse.json({ erro: "Aparelho não encontrado. Atualize a página." }, { status: 404 });
  // Antes de apagar: sem isto o próprio aparelho se inscrevia de novo na próxima vez que abrisse o Frivo
  await revogarEndereco(userId, aparelho.endpoint);
  await prisma.pushSubscription.deleteMany({ where: { id, userId } });
  return NextResponse.json({ ok: true });
}
