/**
 * O limite de vídeos do portal no SERVIDOR. Cada envio abre uma vaga (portal_video_envios) antes da primeira parte, e a
 * parte seguinte só entra com a vaga aberta: contam os vídeos prontos e também o envio que começa e nunca termina.
 */
import { prisma } from "@/lib/prisma";
import { inicioHojeBR } from "@/lib/fuso";
import { ENVIO_ABERTO_MS, ENVIO_VALE_MS, msgLimiteDoChamado, msgLimiteDoDia, VIDEOS_POR_CHAMADO_PADRAO, VIDEOS_POR_DIA_PADRAO } from "@/lib/portal/limite-video";

interface Envio { empresaId: string; clienteId: string; contatoId: string; ordemServicoId: string; clientId: string; partes: number }

/** Abre a vaga do envio, ou diz qual limite acabou. Recomeçar o mesmo envio usa a mesma vaga. */
export async function abrirEnvio(e: Envio, agora = new Date()): Promise<{ ok: true } | { ok: false; erro: string }> {
  return prisma.$transaction(async (tx) => {
    // Dois envios do mesmo cliente ao mesmo tempo contam um de cada vez
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`portal-video:${e.clienteId}`}))`;
    const meu = await tx.portalVideoEnvio.findUnique({ where: { clientId: e.clientId }, select: { id: true, criadoEm: true } });
    if (meu && meu.criadoEm.getTime() > agora.getTime() - ENVIO_VALE_MS) {
      await tx.portalVideoEnvio.update({ where: { id: meu.id }, data: { partes: e.partes, concluidoEm: null } });
      return { ok: true as const };
    }
    const c = await tx.configuracao.findUnique({ where: { empresaId: e.empresaId }, select: { portalVideosPorChamado: true, portalVideosPorDia: true } });
    const porChamado = c?.portalVideosPorChamado ?? VIDEOS_POR_CHAMADO_PADRAO, porDia = c?.portalVideosPorDia ?? VIDEOS_POR_DIA_PADRAO;
    const [prontos, abertos, noDia] = await Promise.all([
      // Pelos anexos, e não pelos envios: conta também o vídeo de antes desta regra
      tx.osAnexo.count({ where: { ordemServicoId: e.ordemServicoId, clientId: { startsWith: "portal-video:" } } }),
      tx.portalVideoEnvio.count({ where: { ordemServicoId: e.ordemServicoId, concluidoEm: null, criadoEm: { gt: new Date(agora.getTime() - ENVIO_ABERTO_MS) } } }),
      tx.portalVideoEnvio.count({ where: { empresaId: e.empresaId, clienteId: e.clienteId, criadoEm: { gte: inicioHojeBR(agora) } } }),
    ]);
    if (prontos + abertos >= porChamado) return { ok: false as const, erro: msgLimiteDoChamado(porChamado) };
    if (noDia >= porDia) return { ok: false as const, erro: msgLimiteDoDia(porDia) };
    const dados = { empresaId: e.empresaId, clienteId: e.clienteId, contatoClienteId: e.contatoId, ordemServicoId: e.ordemServicoId, partes: e.partes, criadoEm: agora, concluidoEm: null };
    await tx.portalVideoEnvio.upsert({ where: { clientId: e.clientId }, create: { clientId: e.clientId, ...dados }, update: dados });
    return { ok: true as const };
  });
}

/** A parte é de um envio aberto, com o mesmo total de partes? */
export const envioAberto = async (clientId: string, partes: number, agora = new Date()) =>
  !!(await prisma.portalVideoEnvio.findFirst({ where: { clientId, partes, concluidoEm: null, criadoEm: { gt: new Date(agora.getTime() - ENVIO_VALE_MS) } }, select: { id: true } }));
