/**
 * Decisão D14 (auditoria 05/12, O7): a regra ÚNICA de "contrato ativo" e "contrato vencido", usada na lista de
 * contratos (linha, filtro e cards) e no painel inicial (bloco Comercial).
 *  - O fim da vigência no passado NÃO encerra o contrato: nenhuma rotina troca o status pela data. O status só
 *    muda pela ação "Mudar status" (PATCH /api/contratos/[id]/status), com histórico.
 *  - Ativo = status Ativo ou Em renovação (Suspenso, Aguardando assinatura, Encerrado e Cancelado fora).
 *  - Vencido = contrato ativo (acima) com o fim da vigência antes de hoje, no dia civil de Brasília (lib/fuso):
 *    o último dia da vigência ainda é vigente; vence na virada do dia seguinte.
 */
import { diaCivilPassou, hojeDiaCivil } from "@/lib/fuso";

/**
 * Proposta 5.4 (CT-07): os status que o contrato NOVO pode ter. "Aguardando assinatura" é a porta de entrada do
 * contrato que ainda não foi assinado: não gera cobrança nem comissão até ser ativado (o fechamento).
 */
export const STATUS_CONTRATO_NOVO = ["ATIVO", "AGUARDANDO_ASSINATURA", "SUSPENSO", "EM_RENOVACAO", "ENCERRADO", "CANCELADO"] as const;

/** Os status que contam como contrato ativo (contagem, valor dos cards e "Vencidos"). */
export const STATUS_CONTRATO_ATIVO = ["ATIVO", "EM_RENOVACAO"] as const;

export const contratoContaComoAtivo = (status: string | null | undefined): boolean =>
  !!status && (STATUS_CONTRATO_ATIVO as readonly string[]).includes(status);

/** Contrato vencido: ativo e com o fim da vigência num dia que já passou (Brasília). Sem fim: nunca vence. */
export function contratoVencido(c: { status: string; dataFim: Date | string | null | undefined }, agora: Date = new Date()): boolean {
  return contratoContaComoAtivo(c.status) && !!c.dataFim && diaCivilPassou(c.dataFim, agora);
}

/** A mesma regra como condição do Prisma (sem a empresa: quem chama junta o `empresaId`). */
export const condContratoAtivo = () => ({ status: { in: [...STATUS_CONTRATO_ATIVO] } });

export function condContratoVencido(agora: Date = new Date()) {
  return { ...condContratoAtivo(), dataFim: { lt: hojeDiaCivil(agora) } };
}

/**
 * Proposta 5.4 (CT-03): "vencendo" = contrato Ativo com o fim da vigência de hoje até `dias` à frente, os dias de aviso
 * da empresa (Configurações › contratoAvisoDias). A mesma regra na lista, no filtro, no painel inicial e em Pendências.
 */
export function condContratoVencendo(dias: number, agora: Date = new Date()) {
  return { status: "ATIVO" as const, dataFim: { gte: hojeDiaCivil(agora), lte: hojeDiaCivil(agora, dias) } };
}
