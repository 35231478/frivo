import { prisma } from "@/lib/prisma";
import { lerReembolsoConfig } from "@/lib/reembolso/config";

/**
 * Cadastros guardados DENTRO de um JSON (o rateio da repetição, a política de reembolso, a divisão da comissão por
 * cargo): nenhuma chave do banco aponta para eles, então a varredura do schema (vinculos.ts, excluir-sem-uso.ts) não vê.
 */

type LinhaDoRateio = { centros?: { centroCustoId?: string }[] };
const temCentro = (rateio: unknown, id: string) =>
  Array.isArray(rateio) && (rateio as LinhaDoRateio[]).some((l) => l?.centros?.some((c) => c?.centroCustoId === id));

/** Texto do aviso do centro usado nos reembolsos (Configurações › Despesas e reembolso) */
export const AVISO_CENTRO_DO_REEMBOLSO = "É o centro de custo dos reembolsos";

/**
 * As repetições com o centro numa linha do rateio (a que já o tem como centro principal é contada pela chave) e a
 * configuração de reembolsos. `soAtivas`: deixa de fora a despesa repetida já encerrada.
 */
export async function centroSemChave(empresaId: string, id: string, o: { soAtivas?: boolean } = {}): Promise<{ repeticoes: number; reembolso: boolean }> {
  const select = { rateio: true, centroCustoId: true } as const;
  const [pagar, receber, cfg] = await Promise.all([
    prisma.contaPagarRecorrencia.findMany({ where: { empresaId, ...(o.soAtivas && { encerradaEm: null }) }, select }),
    prisma.contaReceberRecorrencia.findMany({ where: { empresaId }, select }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { reembolsoConfig: true } }),
  ]);
  return {
    repeticoes: [...pagar, ...receber].filter((r) => r.centroCustoId !== id && temCentro(r.rateio, id)).length,
    reembolso: lerReembolsoConfig(cfg?.reembolsoConfig).centroCustoId === id,
  };
}

/** Quantas regras de comissão dividem a parte de quem executa por este cargo */
export async function comissoesComCargo(empresaId: string, cargoId: string): Promise<number> {
  const regras = await prisma.comissaoRegra.findMany({ where: { empresaId, divisao: "POR_CARGO" }, select: { divisaoCargos: true } });
  return regras.filter((r) => !!r.divisaoCargos && typeof r.divisaoCargos === "object" && cargoId in r.divisaoCargos).length;
}
