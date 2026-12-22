/**
 * DESPESAS DO VEÍCULO COM VENCIMENTO (varredura operacional, PR 6, anotação do Edione): seguro, IPVA e licenciamento.
 *
 * O documento do veículo desses tipos pode ter um valor. Com valor e vencimento, ele gera a conta a pagar (pela numeração
 * e pelo recálculo do Financeiro, lib/veiculos/despesas-server). O documento e a despesa avisam em Pendências e no sino
 * `veiculoAvisoDias` antes do vencimento (Configurações; padrão de fábrica 30, o prazo fixo de antes).
 *
 * Regra pura: a tela, a rota e os testes.
 */
import { z } from "zod";

/** Os tipos de documento que são despesa (CRLV = o licenciamento anual) */
export const TIPOS_DOC_COM_DESPESA = ["SEGURO", "IPVA", "CRLV"] as const;
export type TipoDocComDespesa = (typeof TIPOS_DOC_COM_DESPESA)[number];

/** O nome da despesa na conta a pagar */
export const ROTULO_DESPESA_VEICULO: Record<TipoDocComDespesa, string> = { SEGURO: "Seguro", IPVA: "IPVA", CRLV: "Licenciamento" };

/** Padrão de fábrica dos dias de aviso (Configurações › veiculoAvisoDias) */
export const VEICULO_AVISO_DIAS_PADRAO = 30;
export const VEICULO_AVISO_DIAS_MAX = 365;

/** O que a rota própria (/api/configuracoes/veiculos) aceita: inteiro de 0 a 365 */
export const veiculoAvisoDiasSchema = z.object({
  avisoDias: z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
    .min(0, "Os dias não podem ser negativos.").max(VEICULO_AVISO_DIAS_MAX, `No máximo ${VEICULO_AVISO_DIAS_MAX} dias.`),
}).strict();

export const tipoTemDespesa =(tipo: string | null | undefined): tipo is TipoDocComDespesa =>
  (TIPOS_DOC_COM_DESPESA as readonly string[]).includes(tipo ?? "");

/** Os dias de aviso da empresa (vazio ou fora da faixa = o padrão de fábrica) */
export function diasAvisoVeiculo(v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= VEICULO_AVISO_DIAS_MAX ? (v as number) : VEICULO_AVISO_DIAS_PADRAO;
}

/** O valor digitado (aceita "1.234,56", "1234.56" e número); vazio, zero ou inválido = sem despesa */
export function lerValorDespesa(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/[R$\s]/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** O que a tela manda de cada documento, além do que o cadastro do veículo já valida (na mesma ordem) */
export const extrasDocumentoSchema = z.array(z.object({
  valor: z.union([z.string(), z.number()]).optional().nullable(),
  contaPagarId: z.string().max(40).optional().nullable(),
}).passthrough()).max(50).catch([]);

/**
 * O que se grava no documento além do cadastro: o valor (só nos tipos de despesa) e a conta já gerada, se ela era
 * de um documento deste veículo (os documentos são regravados a cada salvar; o vínculo vem da tela).
 */
export function extrasDoDocumento(
  tipo: string, extra: { valor?: unknown; contaPagarId?: string | null } | undefined, contasDoVeiculo: Set<string>,
): { valor: number | null; contaPagarId: string | null } {
  const valor = tipoTemDespesa(tipo) ? lerValorDespesa(extra?.valor) : null;
  const conta = extra?.contaPagarId && contasDoVeiculo.has(extra.contaPagarId) ? extra.contaPagarId : null;
  return { valor, contaPagarId: conta };
}

export interface DespesaDoDocumento { descricao: string; fornecedor: string; valor: number; vencimento: Date }

/**
 * A conta a pagar que o documento pede: só seguro, IPVA e licenciamento, com valor e vencimento. Sem um deles = nenhuma.
 * O favorecido nasce com o nome da despesa ("IPVA"); o Financeiro troca pelo fornecedor na conta, se quiser.
 */
export function despesaDoDocumento(
  doc: { tipo: string; nome: string; valor: unknown; dataVencimento: Date | string | null | undefined },
  veiculo: { placa: string; modelo?: string | null },
): DespesaDoDocumento | null {
  if (!tipoTemDespesa(doc.tipo)) return null;
  const valor = lerValorDespesa(typeof doc.valor === "object" && doc.valor != null ? Number(doc.valor) : doc.valor);
  if (valor == null || !doc.dataVencimento) return null;
  const vencimento = doc.dataVencimento instanceof Date ? doc.dataVencimento : new Date(doc.dataVencimento);
  if (Number.isNaN(vencimento.getTime())) return null;
  const veiculoTexto = [veiculo.placa, veiculo.modelo].filter(Boolean).join(" ");
  return { descricao: `${doc.nome.trim() || ROTULO_DESPESA_VEICULO[doc.tipo]} · veículo ${veiculoTexto}`, fornecedor: ROTULO_DESPESA_VEICULO[doc.tipo], valor, vencimento };
}

/**
 * A conta já gerada acompanha o documento (valor, vencimento e descrição) enquanto ninguém pagou nem cancelou. Paga,
 * em parte ou toda, ou cancelada: o Financeiro decide; o documento não mexe mais nela.
 */
export function contaAcompanhaDocumento(conta: { status: string; valorPago: unknown }): boolean {
  return (conta.status === "PENDENTE" || conta.status === "VENCIDO") && Number(conta.valorPago ?? 0) === 0;
}

/** O destaque do documento na ficha: vencido, vencendo nos dias da empresa, ou nada */
export function avisoDoVencimento(venc: string | null | undefined, dias: number, hoje: string): "vencido" | "vencendo" | null {
  if (!venc) return null;
  const dia = venc.slice(0, 10);
  if (dia < hoje) return "vencido";
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + dias);
  return dia <= limite.toISOString().slice(0, 10) ? "vencendo" : null;
}

/** Quantos dias civis faltam para vencer (hoje = 0) */
export const diasParaVencer = (venc: string, hoje: string) => Math.round((Date.parse(venc.slice(0, 10)) - Date.parse(hoje)) / 86_400_000);

/** O texto do destaque "vencendo": os dias que FALTAM para vencer (e não os dias de aviso da empresa) */
export const rotuloVencendo = (dias: number) => (dias === 0 ? "Vence hoje" : dias === 1 ? "Vence em 1 dia" : `Vence em ${dias} dias`);
