/**
 * RETORNO PROGRAMADO: a configuração da empresa (os dias de aviso e o texto da mensagem pronta). Sem linha gravada ou
 * com o texto vazio, vale o padrão de fábrica (lib/retornos/regras).
 */
import { prisma } from "@/lib/prisma";
import { MENSAGEM_RETORNO_PADRAO, diasAvisoRetorno } from "@/lib/retornos/regras";

export interface ConfigRetorno {
  avisoDias: number;
  /** O texto gravado pela empresa (null = o de fábrica) */
  mensagem: string | null;
  /** O texto que vale de fato (o gravado ou o de fábrica) */
  mensagemEfetiva: string;
}

export async function configDoRetorno(empresaId: string): Promise<ConfigRetorno> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { retornoAvisoDias: true, retornoMensagem: true } });
  const mensagem = c?.retornoMensagem?.trim() || null;
  return { avisoDias: diasAvisoRetorno(c?.retornoAvisoDias), mensagem, mensagemEfetiva: mensagem ?? MENSAGEM_RETORNO_PADRAO };
}

export async function salvarConfigRetorno(empresaId: string, e: { avisoDias?: number; mensagem?: string | null }): Promise<ConfigRetorno> {
  const dados: { retornoAvisoDias?: number; retornoMensagem?: string | null } = {};
  if (e.avisoDias !== undefined) dados.retornoAvisoDias = e.avisoDias;
  if (e.mensagem !== undefined) dados.retornoMensagem = e.mensagem?.trim() || null;
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return configDoRetorno(empresaId);
}
