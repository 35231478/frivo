/**
 * PRAZOS DE AVISO da empresa (varredura operacional, GER-05; proposta 5.4 aprovada: "os prazos de aviso viram
 * configuração da empresa, com o padrão de hoje"). Regra pura: a tela, as rotas e os testes.
 *
 * - garantiaEquipamento: a garantia do equipamento é "vencendo" quando o fim está nos próximos N dias;
 * - foraDaFaixa: o painel inicial conta as medições fora da faixa dos últimos N dias;
 * - garantiaObra: a obra entregue mostra "Garantia a vencer" quando o fim da garantia está nos próximos N dias.
 *
 * Os outros prazos de aviso têm rota própria na área deles: contratos (lib/contratos/renovacao) e veículos.
 */
import { z } from "zod";

export type PrazosAviso = { garantiaEquipamento: number; foraDaFaixa: number; garantiaObra: number };

/** O padrão de fábrica: o de hoje, 30 dias em cada um */
export const PRAZOS_AVISO_PADRAO: Readonly<PrazosAviso> = { garantiaEquipamento: 30, foraDaFaixa: 30, garantiaObra: 30 };
export const PRAZO_AVISO_MAX = 365;

/** O mínimo de cada um: aviso de garantia com 0 = só no próprio dia; a janela do fora da faixa tem ao menos 1 dia */
const MINIMO: Readonly<PrazosAviso> = { garantiaEquipamento: 0, foraDaFaixa: 1, garantiaObra: 0 };

const dias = (min: number) => z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
  .min(min, min ? `No mínimo ${min} dia.` : "Os dias não podem ser negativos. Informe zero ou mais.").max(PRAZO_AVISO_MAX, `No máximo ${PRAZO_AVISO_MAX} dias.`);

/** O que a rota (/api/configuracoes/prazos-aviso) aceita: um ou mais dos três, nada além */
export const prazosAvisoSchema = z.object({
  garantiaEquipamento: dias(MINIMO.garantiaEquipamento).optional(),
  foraDaFaixa: dias(MINIMO.foraDaFaixa).optional(),
  garantiaObra: dias(MINIMO.garantiaObra).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, "Informe ao menos um prazo.");

/** Um prazo gravado (vazio ou fora da faixa = o padrão de fábrica) */
export function prazoAviso(chave: keyof PrazosAviso, v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= MINIMO[chave] && (v as number) <= PRAZO_AVISO_MAX ? (v as number) : PRAZOS_AVISO_PADRAO[chave];
}

/** As colunas da configuração (o nome no banco de cada prazo) */
export const COLUNA_PRAZO = {
  garantiaEquipamento: "garantiaEquipamentoAvisoDias", foraDaFaixa: "foraDaFaixaDias", garantiaObra: "garantiaObraAvisoDias",
} as const satisfies Record<keyof PrazosAviso, string>;

type LinhaConfig = Partial<Record<(typeof COLUNA_PRAZO)[keyof PrazosAviso], number | null>> | null | undefined;

/** Os três prazos da linha de configuração da empresa (sem linha = o padrão de fábrica) */
export function prazosDaConfig(c: LinhaConfig): PrazosAviso {
  return {
    garantiaEquipamento: prazoAviso("garantiaEquipamento", c?.garantiaEquipamentoAvisoDias),
    foraDaFaixa: prazoAviso("foraDaFaixa", c?.foraDaFaixaDias),
    garantiaObra: prazoAviso("garantiaObra", c?.garantiaObraAvisoDias),
  };
}
