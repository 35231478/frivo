/**
 * RENOVAÇÃO DO CONTRATO (varredura operacional, proposta 5.4 aprovada: CT-03, CT-07, CT-08).
 *
 * "Renovação nunca automática: o sistema avisa antes do fim da vigência e o usuário clica em Renovar, já com o
 * reajuste. Os prazos de aviso viram configuração da empresa, com o padrão de hoje."
 *
 * - Aviso: o contrato ativo com o fim da vigência nos próximos `contratoAvisoDias` dias (Configurações; padrão de
 *   fábrica 60, o do painel inicial) aparece como "vencendo" na lista, no filtro, no painel inicial, em Pendências e
 *   na faixa da ficha. Vencido continua a regra única de lib/contratos/vigencia.
 * - Renovar: a pessoa escolhe o fim novo (sugestão: 12 meses depois do fim atual); o contrato em "Em renovação" volta
 *   a "Ativo"; o histórico de status guarda a renovação; o reajuste pendente (aniversário já chegou) pode ir junto.
 *
 * Regra pura: a tela, a rota e os testes (o servidor está em lib/contratos/renovacao-server).
 */
import { z } from "zod";
import { STATUS_CONTRATO_ATIVO } from "@/lib/contratos/vigencia";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import type { SugestaoReajuste } from "@/lib/contratos/reajuste";

/** Padrão de fábrica dos dias de aviso do fim da vigência (Configurações › contratoAvisoDias) */
export const CONTRATO_AVISO_DIAS_PADRAO = 60;
export const CONTRATO_AVISO_DIAS_MAX = 365;
/** A sugestão do fim novo: 12 meses depois do fim atual */
export const MESES_RENOVACAO_PADRAO = 12;

/** O que a rota própria (/api/configuracoes/contratos) aceita: inteiro de 0 a 365 */
export const contratoAvisoDiasSchema = z.object({
  avisoDias: z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
    .min(0, "Os dias não podem ser negativos.").max(CONTRATO_AVISO_DIAS_MAX, `No máximo ${CONTRATO_AVISO_DIAS_MAX} dias.`),
}).strict();

/** Os dias de aviso da empresa (vazio ou fora da faixa = o padrão de fábrica) */
export function diasAvisoContrato(v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= CONTRATO_AVISO_DIAS_MAX ? (v as number) : CONTRATO_AVISO_DIAS_PADRAO;
}

const CHAVE = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-08-31" é um dia que existe? */
export function chaveValida(chave: string | null | undefined): chave is string {
  if (!chave || !CHAVE.test(chave)) return false;
  const [a, m, d] = chave.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** O mesmo dia N meses depois (31/01 + 1 mês = 28 ou 29/02: o último dia do mês, sem pular para março) */
export function maisMeses(chave: string, meses: number): string {
  const [a, m, d] = chave.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** "31/08/2027" */
export const dataDaChave = (chave: string) => `${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}`;

/** Só o contrato ativo (Ativo ou Em renovação) e com fim de vigência se renova; o de prazo indeterminado não vence */
export function podeRenovar(c: { status: string; dataFim: unknown }): boolean {
  return (STATUS_CONTRATO_ATIVO as readonly string[]).includes(c.status) && !!c.dataFim;
}

/** O fim novo sugerido: 12 meses depois do fim atual */
export const fimSugerido = (fimAtual: string) => maisMeses(fimAtual, MESES_RENOVACAO_PADRAO);

/** A situação da vigência para a faixa da ficha e a lista: vencido, vencendo (nos dias da empresa) ou nada */
export function situacaoDaVigencia(fim: string | null | undefined, dias: number, hoje: string): "vencido" | "vencendo" | null {
  if (!fim) return null;
  const dia = fim.slice(0, 10);
  if (dia < hoje) return "vencido";
  return dia <= maisDias(hoje, dias) ? "vencendo" : null;
}

function maisDias(chave: string, dias: number): string {
  const d = new Date(`${chave}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Meses COBRADOS na vigência (CO4, a mesma conta do formulário e da ficha): fim no aniversário do início conta até o
 * mês anterior (01/01 a 01/01 do ano seguinte = 12 meses); qualquer dia depois disso inclui o mês do fim.
 */
export function mesesDaVigencia(inicio: string, fim: string | null): number | null {
  if (!fim) return null;
  const [a, b] = [inicio, fim].map((k) => k.slice(0, 10).split("-").map(Number));
  if (fim.slice(0, 10) < inicio.slice(0, 10)) return null;
  const diff = (b[0] - a[0]) * 12 + (b[1] - a[1]);
  return b[2] < a[2] ? diff : b[2] === a[2] ? Math.max(diff, 1) : diff + 1;
}

/** O valor total da vigência (D1): o valor de cada cobrança x as cobranças entre o início e o fim */
export function valorTotalDaVigencia(valor: number | null, inicio: string, fim: string | null, periodicidade: string): number | null {
  const meses = mesesDaVigencia(inicio, fim);
  if (valor == null || meses == null) return null;
  return Math.round(valor * Math.ceil(meses / passoCobranca(periodicidade)) * 100) / 100;
}

/** O que a tela manda para renovar */
export const renovacaoSchema = z.object({
  fimNovo: z.string().refine(chaveValida, "Informe o novo fim da vigência."),
  /** O fim que a pessoa viu (outra aba ou outra pessoa pode ter renovado antes) */
  fimEsperado: z.string().refine(chaveValida, "Atualize a tela e tente de novo."),
  /** Aplicar junto o reajuste cujo aniversário já chegou (o ano e o valor que a pessoa viu) */
  reajuste: z.object({ ano: z.number().int(), valorEsperado: z.number() }).strict().nullable().optional(),
}).strict();
export type EntradaRenovacao = z.infer<typeof renovacaoSchema>;

/** O fim novo vale? (depois do fim atual; no máximo 10 anos à frente) */
export function erroDoFimNovo(fimAtual: string, fimNovo: string): string | null {
  if (!chaveValida(fimNovo)) return "Informe o novo fim da vigência.";
  if (fimNovo <= fimAtual) return `O novo fim precisa ser depois de ${dataDaChave(fimAtual)}.`;
  if (fimNovo > maisMeses(fimAtual, 120)) return "O novo fim pode ser de no máximo 10 anos depois do fim atual.";
  return null;
}

/** O motivo gravado no histórico de status (a renovação mora lá, como a troca de vendedor) */
export const motivoDaRenovacao = (fimAnterior: string, fimNovo: string, reajusteTexto?: string | null) =>
  `Renovação: vigência de ${dataDaChave(fimAnterior)} para ${dataDaChave(fimNovo)}${reajusteTexto ? `. ${reajusteTexto}` : ""}`;

/**
 * O reajuste que vai junto da renovação: o aniversário que já chegou (pendente ou adiado) pode ser aplicado ali; o que
 * ainda vem chegando fica para Contratos › Reajustes no mês dele (o reajuste nunca é antecipado nem automático).
 */
export function reajusteNaRenovacao(s: SugestaoReajuste | null): { aplicavel: boolean; sugestao: SugestaoReajuste } | null {
  if (!s) return null;
  return { aplicavel: s.situacao === "PENDENTE" || s.situacao === "ADIADO", sugestao: s };
}
