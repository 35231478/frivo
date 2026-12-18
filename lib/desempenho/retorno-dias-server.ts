/**
 * CF-10 (decisão do Edione, 17/12): o prazo do retorno no mesmo equipamento é UM valor só, o do Desempenho
 * (`desempenho_config.retorno_dias`). Comissões (a comissão do técnico em revisão) e Desempenho (a lista "A revisar")
 * leem e gravam o mesmo número, como já faziam com os tipos de OS que contam como retorno. A coluna antiga das
 * Comissões (`configuracoes.comissao_retorno_dias`) acompanha cada gravação e só vale enquanto a empresa ainda não
 * abriu o Desempenho (é dela que o Desempenho nasce).
 */
import { prisma } from "@/lib/prisma";

export const RETORNO_DIAS_PADRAO = 30;

type Db = Pick<typeof prisma, "desempenhoConfig" | "configuracao">;

/** O prazo do retorno da empresa (dias) */
export async function retornoDiasDaEmpresa(empresaId: string, db: Db = prisma): Promise<number> {
  const d = await db.desempenhoConfig.findUnique({ where: { empresaId }, select: { retornoDias: true } });
  if (d) return d.retornoDias;
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { comissaoRetornoDias: true } });
  return c?.comissaoRetornoDias ?? RETORNO_DIAS_PADRAO;
}

/** Grava o prazo nos dois lugares (o do Desempenho, se já existe, e o antigo das Comissões) */
export async function gravarRetornoDias(empresaId: string, dias: number, db: Db = prisma): Promise<void> {
  await db.desempenhoConfig.updateMany({ where: { empresaId }, data: { retornoDias: dias } });
  await db.configuracao.updateMany({ where: { empresaId }, data: { comissaoRetornoDias: dias } });
}

/** O prazo com que o Desempenho nasce: o que a empresa já tinha nas Comissões (0, o "desligado" antigo, vira o padrão) */
export async function retornoDiasInicial(empresaId: string, db: Db = prisma): Promise<number> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { comissaoRetornoDias: true } });
  return c && c.comissaoRetornoDias >= 1 ? c.comissaoRetornoDias : RETORNO_DIAS_PADRAO;
}
