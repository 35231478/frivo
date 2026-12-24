/**
 * DESPESAS DO VEÍCULO COM VENCIMENTO (varredura operacional, PR 6, anotação do Edione): seguro, IPVA e licenciamento.
 *
 * O documento do veículo desses tipos pode ter um valor. Com valor e vencimento, ele gera a conta a pagar (pela numeração
 * e pelo recálculo do Financeiro, lib/veiculos/despesas-server). O documento e a despesa avisam em Pendências e no sino
 * `veiculoAvisoDias` antes do vencimento (Configurações; padrão de fábrica 30, o prazo fixo de antes).
 *
 * Regra pura: a tela, a rota e os testes.
 */
import { deLocalBR } from "@/lib/fuso";
import { numeroDigitado } from "@/lib/forms/erros";
import { z } from "zod";

/** Os tipos de documento que são despesa (CRLV = o licenciamento anual; OUTRO = multa, rastreador, tag de pedágio) */
export const TIPOS_DOC_COM_DESPESA = ["SEGURO", "IPVA", "CRLV", "OUTRO"] as const;
export type TipoDocComDespesa = (typeof TIPOS_DOC_COM_DESPESA)[number];

/** O nome da despesa na conta a pagar */
const ROTULO_DESPESA_VEICULO: Record<TipoDocComDespesa, string> = { SEGURO: "Seguro", IPVA: "IPVA", CRLV: "Licenciamento", OUTRO: "Despesa de veículo" };
/** No tipo Outro, a despesa é o nome digitado no documento ("Multa", "Rastreador") */
const nomeDaDespesa = (tipo: TipoDocComDespesa, nome: string) => (tipo === "OUTRO" && nome.trim()) || ROTULO_DESPESA_VEICULO[tipo];

/** Padrão de fábrica dos dias de aviso (Configurações › veiculoAvisoDias) */
export const VEICULO_AVISO_DIAS_PADRAO = 30;
export const VEICULO_AVISO_DIAS_MAX = 365;

/** O que a rota própria (/api/configuracoes/veiculos) aceita: inteiro de 0 a 365 */
export const veiculoAvisoDiasSchema = z.object({
  avisoDias: z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
    .min(0, "Os dias não podem ser negativos. Informe zero ou mais.").max(VEICULO_AVISO_DIAS_MAX, `No máximo ${VEICULO_AVISO_DIAS_MAX} dias.`),
}).strict();

export const tipoTemDespesa =(tipo: string | null | undefined): tipo is TipoDocComDespesa =>
  (TIPOS_DOC_COM_DESPESA as readonly string[]).includes(tipo ?? "");

/** Os dias de aviso da empresa (vazio ou fora da faixa = o padrão de fábrica) */
export function diasAvisoVeiculo(v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= VEICULO_AVISO_DIAS_MAX ? (v as number) : VEICULO_AVISO_DIAS_PADRAO;
}

/** O valor digitado (aceita "1.234,56", "1.500", "1234.56" e número); vazio, zero ou inválido = sem despesa */
export function lerValorDespesa(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  const n = numeroDigitado(v);
  return n !== null && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** O dia civil gravado no documento, ou nada quando vazio ou inválido */
function diaOuNada(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(`${v.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** O que a tela manda de cada documento, além do que o cadastro do veículo já valida (na mesma ordem) */
export const extrasDocumentoSchema = z.array(z.object({
  valor: z.union([z.string(), z.number()]).optional().nullable(),
  contaPagarId: z.string().max(40).optional().nullable(),
  dataInicioValidade: z.string().max(40).optional().nullable(),
  infracaoEm: z.string().max(40).optional().nullable(),
  condutorId: z.string().max(40).optional().nullable(),
}).passthrough()).max(50).catch([]);

/**
 * O que se grava no documento além do cadastro: o valor (só nos tipos de despesa) e a conta já gerada, se ela era
 * de um documento deste veículo (os documentos são regravados a cada salvar; o vínculo vem da tela).
 */
export function extrasDoDocumento(
  tipo: string, extra: { valor?: unknown; contaPagarId?: string | null; dataInicioValidade?: string | null } | undefined, contasDoVeiculo: Set<string>,
): { valor: number | null; contaPagarId: string | null; dataInicioValidade: Date | null } {
  const valor = tipoTemDespesa(tipo) ? lerValorDespesa(extra?.valor) : null;
  const conta = extra?.contaPagarId && contasDoVeiculo.has(extra.contaPagarId) ? extra.contaPagarId : null;
  return { valor, contaPagarId: conta, dataInicioValidade: tipoTemDespesa(tipo) ? diaOuNada(extra?.dataInicioValidade) : null };
}

/** A multa: só no tipo OUTRO. Sem a hora, vale o meio-dia (a data não muda de dia); sem a data, não há infração nem condutor */
export function multaDoDocumento(tipo: string, extra: { infracaoEm?: string | null; condutorId?: string | null } | undefined): { infracaoEm: Date | null; condutorId: string | null } {
  const v = (tipo === "OUTRO" && extra?.infracaoEm) || "";
  const quando = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v) ? deLocalBR(v.length === 10 ? `${v}T12:00` : v) : null;
  const vale = !!quando && !Number.isNaN(quando.getTime());
  return { infracaoEm: vale ? quando : null, condutorId: (vale && extra?.condutorId) || null };
}

/** A descrição da conta com o veículo: "Troca de óleo · veículo ABC1D23 Strada" (documentos e manutenções) */
export const descricaoComVeiculo = (texto: string, v: { placa: string; modelo?: string | null }) => `${texto.trim()} · veículo ${[v.placa, v.modelo].filter(Boolean).join(" ")}`;

export interface DespesaDoDocumento { descricao: string; fornecedor: string; valor: number; vencimento: Date; inicio: Date | null }

/**
 * A conta a pagar que o documento pede: todos os tipos menos a CNH, com valor e vencimento. Sem um deles = nenhuma.
 * `inicio`: o início da validade, que é a competência da conta (D-36); vazio, vale o vencimento.
 * O favorecido nasce com o nome da despesa ("IPVA"); o Financeiro troca pelo fornecedor na conta, se quiser.
 */
export function despesaDoDocumento(
  doc: { tipo: string; nome: string; valor: unknown; dataVencimento: Date | string | null | undefined; dataInicioValidade?: Date | string | null },
  veiculo: { placa: string; modelo?: string | null },
): DespesaDoDocumento | null {
  if (!tipoTemDespesa(doc.tipo)) return null;
  const valor = lerValorDespesa(typeof doc.valor === "object" && doc.valor != null ? Number(doc.valor) : doc.valor);
  if (valor == null || !doc.dataVencimento) return null;
  const vencimento = doc.dataVencimento instanceof Date ? doc.dataVencimento : new Date(doc.dataVencimento);
  if (Number.isNaN(vencimento.getTime())) return null;
  return { descricao: descricaoComVeiculo(doc.nome.trim() || ROTULO_DESPESA_VEICULO[doc.tipo], veiculo), fornecedor: nomeDaDespesa(doc.tipo, doc.nome), valor, vencimento, inicio: diaOuNada(doc.dataInicioValidade) };
}

/**
 * A conta já gerada acompanha o documento (valor, vencimento e descrição) enquanto ninguém pagou nem cancelou. Paga,
 * em parte ou toda, ou cancelada: o Financeiro decide; o documento não mexe mais nela.
 */
export function contaAcompanhaDocumento(conta: { status: string; valorPago: unknown }): boolean {
  return (conta.status === "PENDENTE" || conta.status === "VENCIDO") && Number(conta.valorPago ?? 0) === 0;
}

/** Quanto o vencimento precisa andar para ser a despesa seguinte (o IPVA do outro ano, a próxima parcela), e não um acerto de data */
const DIAS_DA_DESPESA_SEGUINTE = 28;

/** O documento foi renovado: a conta dele já foi paga ou cancelada e o vencimento foi para a frente. Pede uma conta nova. */
export function documentoRenovado(conta: { status: string; valorPago: unknown; dataVencimento: Date | null }, antes: DespesaDoDocumento | undefined, agora: DespesaDoDocumento): boolean {
  if (!["PAGO_TOTAL", "CANCELADO"].includes(conta.status)) return false;
  // Sem o documento de antes (ficou um tempo sem valor), vale o vencimento da conta
  const era = antes?.vencimento ?? conta.dataVencimento;
  return !!era && (agora.vencimento.getTime() - era.getTime()) / 86_400_000 >= DIAS_DA_DESPESA_SEGUINTE;
}

/** Os documentos que são só o pagamento (do ano, da multa, da mensalidade). O seguro não entra: a data dele é o fim da apólice */
export const TIPOS_DOC_QUITAVEIS = ["IPVA", "CRLV", "OUTRO"] as const;
export const tipoQuitavel = (tipo: string) => (TIPOS_DOC_QUITAVEIS as readonly string[]).includes(tipo);

/**
 * D-43 (aprovado em 23/12): IPVA, licenciamento e o tipo Outro com a conta paga param de avisar que vão vencer. A conta quita só o
 * vencimento dela: quando a data do documento anda para a do ano seguinte, o aviso volta.
 */
export function documentoQuitado(
  doc: { tipo: string; dataVencimento: Date | null }, conta: { status: string; vencimento: Date | null; parcelas?: readonly { status: string }[] } | null | undefined,
): boolean {
  if (!tipoQuitavel(doc.tipo) || !doc.dataVencimento || !conta || conta.status !== "PAGO_TOTAL") return false;
  // Parcelada: só com todas as parcelas pagas (a cancelada não conta)
  if (conta.parcelas?.some((p) => p.status !== "PAGO_TOTAL" && p.status !== "CANCELADO")) return false;
  return !conta.vencimento || (doc.dataVencimento.getTime() - conta.vencimento.getTime()) / 86_400_000 < DIAS_DA_DESPESA_SEGUINTE;
}

/**
 * RENOVAÇÃO: a apólice e o licenciamento de antes param de avisar quando já há um mais novo no mesmo veículo. Com menos de
 * 180 dias entre os dois não é renovação (duas apólices do mesmo período). A CNH não entra: pode ser a de outro motorista.
 */
const DIAS_DA_RENOVACAO = 180;
export const TIPOS_DOC_RENOVAVEIS = ["SEGURO", "CRLV"] as const;
const diaDe = (d: Date | string | null | undefined) => (d ? new Date(typeof d === "string" ? `${d.slice(0, 10)}T00:00:00.000Z` : d).getTime() : NaN);
/** `seguro`: o campo Vencimento do seguro do veículo, que também conta como apólice */
export function documentoSubstituido(
  doc: { tipo: string; dataVencimento: Date | string | null }, doVeiculo: readonly { tipo: string; dataVencimento: Date | string | null }[], seguro: Date | string | null | undefined,
): boolean {
  if (!(TIPOS_DOC_RENOVAVEIS as readonly string[]).includes(doc.tipo) || !doc.dataVencimento) return false;
  const datas = [...doVeiculo.filter((d) => d.tipo === doc.tipo).map((d) => d.dataVencimento), ...(doc.tipo === "SEGURO" ? [seguro] : [])];
  return datas.some((d) => (diaDe(d) - diaDe(doc.dataVencimento)) / 86_400_000 >= DIAS_DA_RENOVACAO);
}

/** O vencimento do seguro do veículo é o da apólice que vence por último: a do campo ou a de um documento */
export function vencimentoDoSeguro(campo: string | null | undefined, docs: readonly { tipo: string; dataVencimento?: Date | string | null }[]): string | null {
  const dia = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
  const datas = [campo, ...docs.filter((d) => d.tipo === "SEGURO").map((d) => d.dataVencimento)].filter((d): d is string | Date => !!d).map(dia);
  return datas.sort().at(-1) ?? null;
}

/**
 * A competência da conta que nasce do documento: o mês do início da validade (D-36). O documento renovado em que só o
 * vencimento andou ainda guarda o início do período anterior: aí não há início novo, e vale o vencimento.
 */
export const competenciaDaDespesa = (antes: DespesaDoDocumento | undefined, agora: DespesaDoDocumento): Date | null =>
  agora.inicio && agora.inicio.getTime() !== antes?.inicio?.getTime() ? agora.inicio : null;

/**
 * O que a conta em aberto muda com o documento: só o que mudou NELE. O valor, o vencimento ou a descrição que o
 * Financeiro acertou na conta ficam, mesmo salvando o veículo depois por outro motivo (a quilometragem, uma foto).
 */
export function mudancasDaConta(conta: { valorTotal: unknown; dataVencimento: Date | null; descricao: string }, antes: DespesaDoDocumento | undefined, agora: DespesaDoDocumento) {
  return {
    ...(agora.valor !== antes?.valor && agora.valor !== Number(conta.valorTotal) && { valor: agora.valor }),
    ...(agora.vencimento.getTime() !== antes?.vencimento.getTime() && agora.vencimento.getTime() !== conta.dataVencimento?.getTime() && { vencimento: agora.vencimento }),
    ...(agora.descricao !== antes?.descricao && agora.descricao !== conta.descricao && { descricao: agora.descricao }),
    // O início da validade só muda a competência quando a pessoa muda o campo: a conta que já existia não muda sozinha
    ...((agora.inicio?.getTime() ?? null) !== (antes?.inicio?.getTime() ?? null) && { competencia: agora.inicio }),
  };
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
