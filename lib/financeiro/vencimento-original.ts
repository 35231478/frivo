/**
 * Vencimento original (decisão do Edione de 12/12; igual ao Conta Azul): o vencimento de antes da PRIMEIRA troca de
 * vencimento da conta (receber e pagar). Fica gravado em `vencimentoOriginal`; vazio = nunca mudou, e o original é o
 * próprio vencimento. Cada lugar que troca o vencimento (Editar, lápis, lote, boleto) espalha este pedaço no `data`
 * do update.
 */

import { chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";

/** Compara pelo dia civil (o vencimento antigo pode não estar à meia-noite UTC) */
function dia(d: Date | null | undefined): string | null {
  return d ? chaveDiaCivil(d) : null;
}

/**
 * O pedaço do `data` que grava o vencimento original: só na primeira troca (sem original gravado), quando a conta
 * tinha vencimento e o dia muda. `novo` undefined = o vencimento não está sendo mexido.
 */
export function vencimentoOriginalAoTrocar(
  atual: { dataVencimento: Date | null; vencimentoOriginal?: Date | null },
  novo: Date | null | undefined,
): { vencimentoOriginal: Date } | Record<string, never> {
  if (novo === undefined || atual.vencimentoOriginal || !atual.dataVencimento) return {};
  if (dia(atual.dataVencimento) === dia(novo)) return {};
  return { vencimentoOriginal: diaCivilDeChave(dia(atual.dataVencimento))! };
}

/** O vencimento original para mostrar e filtrar: o gravado, ou o próprio vencimento (nunca mudou) */
export function vencimentoOriginalDa(c: { dataVencimento: Date | null; vencimentoOriginal?: Date | null }): Date | null {
  return c.vencimentoOriginal ?? c.dataVencimento;
}
