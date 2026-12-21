import { prisma } from "@/lib/prisma";
import { ENCARGOS_POR_MEIO_FABRICA, type EncargosPorMeio } from "@/lib/financeiro/cobranca-encargos";

/**
 * A multa e os juros padrão de cada meio da empresa (Configurar cobranças). Sem configuração: o padrão de fábrica.
 * O boleto vem das colunas que a emissão do banco já lê; aqui só se lê e grava a configuração, nunca se emite.
 */
export async function encargosPorMeio(empresaId: string): Promise<EncargosPorMeio> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: { boletoMultaPercentual: true, boletoJurosMesPercentual: true, pixMultaPercentual: true, pixJurosMesPercentual: true },
  });
  if (!c) return structuredClone(ENCARGOS_POR_MEIO_FABRICA);
  return {
    BOLETO: { multaPercentual: Number(c.boletoMultaPercentual), jurosPercentualMes: Number(c.boletoJurosMesPercentual) },
    PIX: { multaPercentual: Number(c.pixMultaPercentual), jurosPercentualMes: Number(c.pixJurosMesPercentual) },
  };
}

/** Grava os quatro valores da empresa (quem chama já validou a faixa e a permissão) */
export async function salvarEncargosPorMeio(empresaId: string, e: EncargosPorMeio): Promise<EncargosPorMeio> {
  const dados = {
    boletoMultaPercentual: e.BOLETO.multaPercentual, boletoJurosMesPercentual: e.BOLETO.jurosPercentualMes,
    pixMultaPercentual: e.PIX.multaPercentual, pixJurosMesPercentual: e.PIX.jurosPercentualMes,
  };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return encargosPorMeio(empresaId);
}
