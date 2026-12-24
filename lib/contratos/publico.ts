/**
 * O CONTRATO COM ÓRGÃO PÚBLICO OU SISTEMA S: o que só ele tem (número e processo no órgão, valor global, limite de
 * acréscimo, fiscal e gestor). Arquivo puro (tela, servidor e testes). O contrato particular não vê nada disto.
 */
import { z } from "zod";
import { PRAZO_PADRAO_DIAS } from "@/lib/financeiro/contrato-previsao";
import { LIMITE_ACRESCIMO } from "@/lib/contratos/acrescimos";

/** A pessoa marcou? Vale o que ela marcou. Senão, segue o cadastro: cliente órgão público ou contrato de licitação */
export const contratoEhPublico = (marcado: boolean | null | undefined, peloCadastro: boolean): boolean => marcado ?? peloCadastro;

const texto = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres`).nullable().transform((v) => v || null);
const id = z.string().max(60).nullable().transform((v) => v || null);
const VALOR_MAX = 999_999_999_999;

/** O bloco "Contrato público" do formulário. Vai à parte no corpo (`publico`); sem ele, nada muda no gravado */
export const contratoPublicoSchema = z.object({
  contratoPublico: z.boolean().nullable(),
  numeroOrgao: texto(60),
  processoOrgao: texto(60),
  valorGlobal: z.number().positive("Informe um valor maior que zero").max(VALOR_MAX, "Valor muito alto").nullable(),
  limiteAcrescimo: z.number().positive("Informe um percentual maior que zero").max(100, "Informe um percentual até 100").nullable(),
  fiscalContatoId: id,
  gestorContatoId: id,
  reajusteDataBase: z.string().nullable().refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Data inválida. Confira o dia, o mês e o ano.").transform((v) => v || null),
  vencimentoDoAteste: z.boolean(),
});
export type ContratoPublicoEntrada = z.infer<typeof contratoPublicoSchema>;

type Gravado = { [K in keyof ContratoPublicoEntrada]?: unknown };
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

/** O gravado (ou o contrato copiado) como o formulário abre. O número, o processo, o valor global e a data-base são só do original */
export function publicoParaOFormulario(c: Gravado | null | undefined, copia = false): ContratoPublicoEntrada {
  return {
    contratoPublico: (c?.contratoPublico as boolean | null | undefined) ?? null,
    numeroOrgao: copia ? null : (c?.numeroOrgao as string) ?? null,
    processoOrgao: copia ? null : (c?.processoOrgao as string) ?? null,
    valorGlobal: copia ? null : num(c?.valorGlobal),
    limiteAcrescimo: num(c?.limiteAcrescimo),
    fiscalContatoId: (c?.fiscalContatoId as string) ?? null,
    gestorContatoId: (c?.gestorContatoId as string) ?? null,
    reajusteDataBase: copia || !c?.reajusteDataBase ? null : new Date(c.reajusteDataBase as string | Date).toISOString().slice(0, 10),
    vencimentoDoAteste: !!c?.vencimentoDoAteste,
  };
}

/** Os campos que entram no Histórico do contrato com o antes e o depois (lib/auditoria/trilha › diferencas) */
export const CAMPOS_PUBLICO = [
  { key: "contratoPublico", label: "Contrato público", formato: "simnao" }, { key: "numeroOrgao", label: "Nº do contrato no órgão" },
  { key: "processoOrgao", label: "Processo" }, { key: "valorGlobal", label: "Valor global", formato: "moeda" },
  { key: "limiteAcrescimo", label: "Limite de acréscimo", formato: "percentual" },
  { key: "reajusteDataBase", label: "Data-base do reajuste", formato: "data" }, { key: "vencimentoDoAteste", label: "Prazo contado do ateste", formato: "simnao" },
] as const;

/** O que o fiscal confere na fatura e na nota: de qual contrato e processo do órgão ela é */
export interface OrgaoNoDocumento { numero: string | null; processo: string | null; fiscal: string | null }

/** "Contrato do órgão nº 12/2027, processo 23080.001". null = nada preenchido ou contrato que não é mais público */
export function referenciaDoOrgao(c: { contratoPublico?: boolean | null; numeroOrgao?: string | null; processoOrgao?: string | null } | null | undefined): string | null {
  if (!c || c.contratoPublico === false) return null;
  const numero = c.numeroOrgao?.trim(), processo = c.processoOrgao?.trim();
  if (numero) return `Contrato do órgão nº ${numero}${processo ? `, processo ${processo}` : ""}`;
  return processo ? `Processo ${processo}` : null;
}

export const SELECT_REFERENCIA_ORGAO = { contratoPublico: true, numeroOrgao: true, processoOrgao: true } as const;

/** O que fica à direita do bloco recolhido no formulário */
export function resumoDoPublico(p: ContratoPublicoEntrada, fiscal?: string | null): string {
  return [p.numeroOrgao ? `Nº ${p.numeroOrgao}` : null, p.processoOrgao ? `processo ${p.processoOrgao}` : null, fiscal ? `fiscal ${fiscal}` : null].filter(Boolean).join(" · ")
    || "Número, processo, valor global, fiscal e gestor";
}

/** Quantos dias depois do ateste a fatura vence: os "Dias após a geração" do contrato; sem eles, 30 */
export const diasDoAteste = (dias: unknown): number => Number(dias) || PRAZO_PADRAO_DIAS;

export const limiteDoContrato = (v: unknown): number => num(v) ?? LIMITE_ACRESCIMO;
