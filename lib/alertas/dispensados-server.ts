/** Os alertas dispensados no banco (preferencias_usuario). Lê e grava na mesma trava: dois toques seguidos não se apagam. */
import { prisma } from "@/lib/prisma";
import { CHAVE_DISPENSADOS, lerDispensados, mudarDispensado, type IdDispensavel } from "@/lib/alertas/dispensados";

const onde = (usuarioId: string) => ({ usuarioId_chave: { usuarioId, chave: CHAVE_DISPENSADOS } });

/** Uma falha aqui mostra todos os alertas: nunca esconde nem derruba a tela */
export async function dispensadosDoUsuario(usuarioId: string): Promise<IdDispensavel[]> {
  const p = await prisma.preferenciaUsuario.findUnique({ where: onde(usuarioId), select: { valor: true } })
    .catch((erro) => { console.error("[sino] dispensados", (erro as Error)?.name); return null; });
  return lerDispensados(p?.valor);
}

export async function gravarDispensado(usuarioId: string, id: IdDispensavel, dispensar: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${CHAVE_DISPENSADOS}:${usuarioId}`}))`;
    const atual = await tx.preferenciaUsuario.findUnique({ where: onde(usuarioId), select: { valor: true } });
    const valor = mudarDispensado(lerDispensados(atual?.valor), id, dispensar);
    await tx.preferenciaUsuario.upsert({ where: onde(usuarioId), create: { usuarioId, chave: CHAVE_DISPENSADOS, valor }, update: { valor } });
  });
}
