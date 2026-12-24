import { prisma } from "@/lib/prisma";
import { inicioMesBR } from "@/lib/fuso";
import { z } from "zod";

/**
 * O limite de gasto da empresa com a IA no mês (Configurações › Frivo IA), em dólar, como a Anthropic cobra. Vale para
 * tudo que chama a IA a pedido de alguém: chat, orçamento, leitura de documento e textos. O gasto é o de ia_uso.
 */
export const LIMITE_MENSAL_PADRAO_USD = Number(process.env.IA_LIMITE_MENSAL_USD) || 50;
export const LIMITE_MENSAL_MIN_USD = 1;
export const LIMITE_MENSAL_MAX_USD = 5000;

const MSG_FAIXA = `Informe um limite de ${LIMITE_MENSAL_MIN_USD} a ${LIMITE_MENSAL_MAX_USD.toLocaleString("pt-BR")} dólares.`;
/** `limite` null = volta a seguir o padrão */
export const limiteMensalSchema = z.object({
  limite: z.number({ message: MSG_FAIXA }).min(LIMITE_MENSAL_MIN_USD, MSG_FAIXA).max(LIMITE_MENSAL_MAX_USD, MSG_FAIXA).nullable(),
}).strict();

export const msgLimiteMes = (limite: number) =>
  `A empresa chegou ao limite de gasto deste mês (US$ ${limite.toFixed(2).replace(".", ",")}). Fale com o administrador.`;

/** O gasto da empresa com a IA no mês corrente (Brasília), somado em ia_uso (o chat do topo e o orçamento) */
export async function gastoDoMes(empresaId: string, agora: Date = new Date()): Promise<number> {
  const r = await prisma.iaUso.aggregate({
    where: { empresaId, criadoEm: { gte: inicioMesBR(agora), lt: inicioMesBR(agora, 1) } }, _sum: { custoUsd: true },
  });
  return Number(r._sum.custoUsd ?? 0);
}

/** O teto da empresa (Configurações) ou o padrão */
export async function limiteMensal(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { iaLimiteMensalUsd: true } });
  const v = c?.iaLimiteMensalUsd == null ? null : Number(c.iaLimiteMensalUsd);
  return v != null && v >= 0 ? v : LIMITE_MENSAL_PADRAO_USD;
}

/** O mês já chegou ao limite? null = pode seguir; senão o aviso para a tela */
export async function bloqueioDoMes(empresaId: string): Promise<string | null> {
  const [gasto, limite] = await Promise.all([gastoDoMes(empresaId), limiteMensal(empresaId)]);
  return gasto >= limite ? msgLimiteMes(limite) : null;
}

export async function salvarLimiteMensal(empresaId: string, limite: number | null): Promise<number> {
  const iaLimiteMensalUsd = limite === LIMITE_MENSAL_PADRAO_USD ? null : limite;
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, iaLimiteMensalUsd }, update: { iaLimiteMensalUsd } });
  return iaLimiteMensalUsd ?? LIMITE_MENSAL_PADRAO_USD;
}
