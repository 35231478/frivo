/**
 * Ficha da OS, parte 4: quantas mensagens a pessoa do escritório ainda não leu nas duas conversas da OS, para o
 * número do botão "Conversa e histórico" e das abas da gaveta. Só CONTA: não marca nada como lido (quem marca é
 * abrir a conversa, como sempre).
 *  - tecnico: a conversa com o técnico (canal principal), a mesma contagem da tela Conversas;
 *  - equipes: a conversa entre as equipes (A26); desligada na empresa, zero.
 * O escopo ("Ver só os próprios") fica na rota, antes daqui; a empresa se confere aqui.
 */
import { prisma } from "@/lib/prisma";
import { resumosDasConversas } from "@/lib/chat/servidor";
import { configConversaOs, naoLidasConversasOs } from "@/lib/chat/conversa-os-servidor";

export interface NaoLidasDaOs { tecnico: number; equipes: number; equipesAtiva: boolean }

export async function naoLidasDaOs(empresaId: string, usuarioId: string, osId: string): Promise<NaoLidasDaOs | null> {
  const existe = await prisma.ordemServico.count({ where: { id: osId, empresaId } });
  if (!existe) return null;
  const [resumos, cfg] = await Promise.all([resumosDasConversas(empresaId, usuarioId, [osId]), configConversaOs(empresaId)]);
  const equipes = cfg.ativa ? (await naoLidasConversasOs(empresaId, usuarioId, [osId])).get(osId) ?? 0 : 0;
  return { tecnico: resumos[0]?.naoLidas ?? 0, equipes, equipesAtiva: cfg.ativa };
}
