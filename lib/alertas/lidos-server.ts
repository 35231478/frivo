/**
 * O lido do sino no banco (preferencias_usuario). Quem muda lê e grava dentro da mesma trava: dois toques seguidos (ou
 * dois aparelhos) liam o mesmo guardado e o segundo apagava o primeiro, que voltava a contar no sino.
 */
import { prisma } from "@/lib/prisma";
import { CHAVE_SINO_LIDOS, lerLidos, type LidosDoSino } from "@/lib/alertas/lidos";

/** `fn` recebe o guardado de hoje e devolve o novo (null = nada a gravar) */
export async function mudarLidos(usuarioId: string, hoje: string, fn: (lidos: LidosDoSino) => LidosDoSino | null): Promise<void> {
  const onde = { usuarioId_chave: { usuarioId, chave: CHAVE_SINO_LIDOS } };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${CHAVE_SINO_LIDOS}:${usuarioId}`}))`;
    const atual = await tx.preferenciaUsuario.findUnique({ where: onde, select: { valor: true } });
    const valor = fn(lerLidos(atual?.valor, hoje));
    if (valor) await tx.preferenciaUsuario.upsert({ where: onde, create: { usuarioId, chave: CHAVE_SINO_LIDOS, valor }, update: { valor } });
  });
}
