/**
 * O MODO TV do Desempenho diante da Loja de Módulos. A TV é pública e fica pendurada na parede da empresa:
 * com o módulo desligado ela não some nem dá erro — PAUSA, sem ranking, sem prêmio, sem dado nenhum, e volta
 * sozinha na próxima atualização quando a empresa religar.
 *
 * Mora fora de `servidor.ts` de propósito: a regra do módulo não é regra do Desempenho (escore, fechamento e
 * premiação continuam intocados). A empresa vem do PRÓPRIO REGISTRO (o link da TV), nunca de sessão.
 */
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { imagemDaTv, painelDaTv } from "./servidor";
import { competenciaAtual } from "./regras";
import type { PainelTv } from "./painel";

export type PainelTvNaTela = PainelTv & { pausado?: boolean };

/** A empresa dona do link, e se ela tem o módulo. null = link inexistente (404, como sempre). */
async function donoDoLink(token: string) {
  if (!token || token.length < 20) return null;
  const config = await prisma.desempenhoConfig.findUnique({
    where: { tvToken: token }, select: { empresaId: true, empresa: { select: { nome: true, nomeFantasia: true } } },
  });
  if (!config) return null;
  return { empresa: config.empresa.nomeFantasia?.trim() || config.empresa.nome, ligado: await temModulo(config.empresaId, "desempenho") };
}

export async function painelDaTvComModulo(token: string, agora: Date = new Date()): Promise<PainelTvNaTela | null> {
  const dono = await donoDoLink(token);
  if (!dono) return null;
  if (!dono.ligado) {
    return { empresa: dono.empresa, competencia: competenciaAtual(agora), grupos: [], premiacoes: [], atualizadoEm: agora.toISOString(), pausado: true };
  }
  return painelDaTv(token, agora);
}

/** A imagem do prêmio na TV: com o módulo desligado não há prêmio em disputa (404). */
export async function imagemDaTvComModulo(token: string, premiacaoId: string): Promise<string | null> {
  const dono = await donoDoLink(token);
  if (!dono?.ligado) return null;
  return imagemDaTv(token, premiacaoId);
}
