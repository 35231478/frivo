/**
 * NF-e de produto (PR1): o que é PURO no cadastro fiscal — validação dos dados fiscais do produto, as naturezas de
 * operação padrão e a escolha da regra fiscal que vale para um item. Sem Prisma: usado pela tela, pelo registro de
 * cadastros (lib/cadastros/registro.ts), pela rota que confere a regra e, no PR3, pela emissão.
 *
 * Regime: o CSOSN é do Simples Nacional (CRT 1), o regime da Termofrio. CST do ICMS do regime normal fica para quando
 * uma empresa fora do Simples emitir NF-e de produto.
 */
import { ORIGEM_MERCADORIA } from "@/lib/compras/rotulos";

const digitos = (v: string) => v.replace(/\D/g, "");

/* ───────── Dados fiscais do produto ───────── */

/** NCM: 8 dígitos (aceita digitado com pontos: 8415.10.11). Vazio = null. */
export function normalizarNcm(v: unknown): { valor: string | null; erro?: string } {
  if (v == null || (typeof v === "string" && !v.trim())) return { valor: null };
  const d = digitos(String(v));
  return d.length === 8 ? { valor: d } : { valor: null, erro: "NCM tem 8 dígitos. Ex.: 8415.10.11." };
}

/** NCM da regra: 2 a 8 dígitos, o começo do NCM (84 = capítulo inteiro; 8415 = a posição; 84151011 = um NCM). */
export function normalizarNcmRegra(v: unknown): { valor: string | null; erro?: string } {
  if (v == null || (typeof v === "string" && !v.trim())) return { valor: null };
  const d = digitos(String(v));
  return d.length >= 2 && d.length <= 8 ? { valor: d } : { valor: null, erro: "NCM da regra: de 2 a 8 dígitos (o começo do NCM)." };
}

/** CEST: 7 dígitos (aceita 01.001.00). Vazio = null. */
export function normalizarCest(v: unknown): { valor: string | null; erro?: string } {
  if (v == null || (typeof v === "string" && !v.trim())) return { valor: null };
  const d = digitos(String(v));
  return d.length === 7 ? { valor: d } : { valor: null, erro: "CEST tem 7 dígitos. Ex.: 21.064.00." };
}

/** Dígito verificador do GTIN (EAN-8, UPC-12, EAN-13, GTIN-14): módulo 10 com pesos 3 e 1 a partir da direita. */
export function gtinValido(d: string): boolean {
  if (![8, 12, 13, 14].includes(d.length) || !/^\d+$/.test(d)) return false;
  const corpo = d.slice(0, -1).split("").reverse().map(Number);
  const soma = corpo.reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === Number(d[d.length - 1]);
}

/** EAN (GTIN) opcional: 8, 12, 13 ou 14 dígitos com o dígito verificador certo. "SEM GTIN" ou vazio = null. */
export function normalizarGtin(v: unknown): { valor: string | null; erro?: string } {
  if (v == null || (typeof v === "string" && (!v.trim() || v.trim().toUpperCase() === "SEM GTIN"))) return { valor: null };
  const d = digitos(String(v));
  return gtinValido(d) ? { valor: d } : { valor: null, erro: "EAN inválido: confira os números do código de barras." };
}

/** Unidade tributável (uTrib da NF-e): até 6 caracteres, em maiúsculas. Vazio = null (a nota usa a unidade do produto). */
export function normalizarUnidadeTributavel(v: unknown): { valor: string | null; erro?: string } {
  if (v == null || (typeof v === "string" && !v.trim())) return { valor: null };
  const t = String(v).trim().toUpperCase();
  return t.length <= 6 ? { valor: t } : { valor: null, erro: "Unidade tributável: até 6 letras. Ex.: UN, KG, M." };
}

export const formatarNcm = (n: string | null | undefined) => (n && /^\d{8}$/.test(n) ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : n ?? "");
export const formatarCest = (c: string | null | undefined) => (c && /^\d{7}$/.test(c) ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5)}` : c ?? "");

export const OPCOES_ORIGEM = Object.entries(ORIGEM_MERCADORIA).map(([value, nome]) => ({ value, label: `${value} – ${nome}` }));

/* ───────── Naturezas de operação ───────── */

export const TIPOS_NATUREZA = ["VENDA", "REMESSA", "DEVOLUCAO"] as const;
export type TipoNatureza = (typeof TIPOS_NATUREZA)[number];
export const ROTULO_TIPO_NATUREZA: Record<TipoNatureza, string> = { VENDA: "Venda", REMESSA: "Remessa", DEVOLUCAO: "Devolução" };

export const DESTINATARIOS = ["CONTRIBUINTE", "NAO_CONTRIBUINTE", "ORGAO_PUBLICO"] as const;
export type Destinatario = (typeof DESTINATARIOS)[number];
export const ROTULO_DESTINATARIO: Record<Destinatario, string> = {
  CONTRIBUINTE: "Contribuinte do ICMS", NAO_CONTRIBUINTE: "Não contribuinte", ORGAO_PUBLICO: "Órgão público",
};

/** Finalidade da NF-e (finNFe): 1 = normal; 4 = devolução de mercadoria. */
/** A nota da venda não sai com natureza de Devolução: a devolução referencia a nota devolvida (lib/nfe/devolucao-nfe-server) */
export const naturezaDeVenda = (n: { tipo: string }) => n.tipo !== "DEVOLUCAO";
export const finalidadeDaNatureza = (tipo: string) => (tipo === "DEVOLUCAO" ? 4 : 1);

/** CFOP de saída: 4 dígitos, começando por 5 (dentro do estado), 6 (outro estado) ou 7 (exterior). */
export const cfopSaidaValido = (c: string) => /^[567]\d{3}$/.test(c);

export interface NaturezaPadrao {
  nome: string; tipo: TipoNatureza; destinatario: Destinatario | null;
  cfopDentroEstado: string; cfopForaEstado: string; consumidorFinal: boolean; ordem: number;
}

/**
 * As naturezas que toda empresa recebe na primeira vez que abre a lista (dá para editar, inativar e criar outras).
 * CFOPs do Simples para mercadoria comprada para revenda:
 *  - venda: 5102 / 6102 (a contribuinte); a não contribuinte de outro estado é 6108 (com o DIFAL do destino);
 *  - remessa para conserto: 5915 / 6915; remessa em garantia (troca de peça): 5949 / 6949;
 *  - devolução de compra para comercialização: 5202 / 6202.
 */
export const NATUREZAS_PADRAO: readonly NaturezaPadrao[] = [
  { nome: "Venda a contribuinte", tipo: "VENDA", destinatario: "CONTRIBUINTE", cfopDentroEstado: "5102", cfopForaEstado: "6102", consumidorFinal: false, ordem: 1 },
  { nome: "Venda a não contribuinte", tipo: "VENDA", destinatario: "NAO_CONTRIBUINTE", cfopDentroEstado: "5102", cfopForaEstado: "6108", consumidorFinal: true, ordem: 2 },
  { nome: "Venda a órgão público", tipo: "VENDA", destinatario: "ORGAO_PUBLICO", cfopDentroEstado: "5102", cfopForaEstado: "6108", consumidorFinal: true, ordem: 3 },
  { nome: "Remessa para conserto", tipo: "REMESSA", destinatario: null, cfopDentroEstado: "5915", cfopForaEstado: "6915", consumidorFinal: false, ordem: 4 },
  { nome: "Remessa em garantia", tipo: "REMESSA", destinatario: null, cfopDentroEstado: "5949", cfopForaEstado: "6949", consumidorFinal: false, ordem: 5 },
  { nome: "Devolução de compra", tipo: "DEVOLUCAO", destinatario: "CONTRIBUINTE", cfopDentroEstado: "5202", cfopForaEstado: "6202", consumidorFinal: false, ordem: 6 },
];

/* ───────── Tributação da regra (Simples Nacional) ───────── */

/** CSOSN do Simples (sem os de ST com cobrança, 201 a 203, que pedem a base da ST). */
export const CSOSNS = [
  { codigo: "101", nome: "Tributada com permissão de crédito", pedeCredito: true },
  { codigo: "102", nome: "Tributada sem permissão de crédito", pedeCredito: false },
  { codigo: "103", nome: "Isenção do ICMS para faixa de receita bruta", pedeCredito: false },
  { codigo: "300", nome: "Imune", pedeCredito: false },
  { codigo: "400", nome: "Não tributada", pedeCredito: false },
  { codigo: "500", nome: "ICMS cobrado antes por substituição tributária", pedeCredito: false },
  { codigo: "900", nome: "Outros", pedeCredito: false },
] as const;
export const CODIGOS_CSOSN = CSOSNS.map((c) => c.codigo) as string[];
export const csosnPedeCredito = (c: string | null | undefined) => CSOSNS.some((x) => x.codigo === c && x.pedeCredito);

/** CST de PIS e COFINS nas saídas de quem é do Simples (o valor vai zerado: o imposto é pago no DAS). */
export const CSTS_PIS_COFINS = [
  { codigo: "49", nome: "Outras operações de saída" },
  { codigo: "99", nome: "Outras operações" },
  { codigo: "04", nome: "Monofásica, revenda a alíquota zero" },
  { codigo: "06", nome: "Alíquota zero" },
  { codigo: "07", nome: "Isenta" },
  { codigo: "08", nome: "Sem incidência" },
] as const;
export const CODIGOS_CST_PIS_COFINS = CSTS_PIS_COFINS.map((c) => c.codigo) as string[];

/* ───────── Qual regra vale ───────── */

export interface RegraFiscal {
  id: string; nome: string; ativo: boolean; prioridade: number;
  naturezaId: string | null; produtoId: string | null; ncm: string | null;
  cfop: string | null; csosn: string; aliquotaCreditoSn: number | null;
  cstPis: string; cstCofins: string; ibscbsClassTrib: string | null; observacao: string | null;
}
export interface NaturezaDaRegra { id: string; nome: string; cfopDentroEstado: string; cfopForaEstado: string }
export interface ProdutoDaRegra { id: string; nome: string; ncm: string | null }

/** Quanto a regra é específica: produto > NCM mais longo > todos os produtos; natureza própria > todas. */
export function especificidade(r: Pick<RegraFiscal, "produtoId" | "ncm" | "naturezaId">) {
  return (r.produtoId ? 100 : r.ncm ? 10 + r.ncm.length : 0) * 2 + (r.naturezaId ? 1 : 0);
}

/** A regra serve para este produto nesta natureza? */
export function regraServe(r: RegraFiscal, produto: ProdutoDaRegra, naturezaId: string) {
  if (!r.ativo) return false;
  if (r.naturezaId && r.naturezaId !== naturezaId) return false;
  if (r.produtoId && r.produtoId !== produto.id) return false;
  if (r.ncm && !(produto.ncm ?? "").startsWith(r.ncm)) return false;
  return true;
}

/**
 * A regra que vale: entre as que servem, a de MAIOR prioridade; no empate, a mais específica (produto, depois o NCM
 * mais longo, depois a da natureza); no empate ainda, o nome (sempre a mesma resposta).
 */
export function regraQueVale<R extends RegraFiscal>(regras: R[], produto: ProdutoDaRegra, naturezaId: string): R | null {
  const servem = regras.filter((r) => regraServe(r, produto, naturezaId));
  servem.sort((a, b) => b.prioridade - a.prioridade || especificidade(b) - especificidade(a) || a.nome.localeCompare(b.nome, "pt-BR"));
  return servem[0] ?? null;
}

/**
 * CFOP do item: o da regra (quando tem) ou o da natureza, para dentro ou fora do estado. O CFOP da regra é escrito
 * uma vez (ex.: 5405) e acompanha o destino: 5 dentro do estado, 6 fora.
 */
export function cfopDoItem(regra: Pick<RegraFiscal, "cfop"> | null, natureza: NaturezaDaRegra, dentroDoEstado: boolean) {
  if (regra?.cfop) return /^[56]/.test(regra.cfop) ? `${dentroDoEstado ? "5" : "6"}${regra.cfop.slice(1)}` : regra.cfop;
  return dentroDoEstado ? natureza.cfopDentroEstado : natureza.cfopForaEstado;
}

export interface Tributacao {
  regra: { id: string; nome: string };
  cfop: string; csosn: string; aliquotaCreditoSn: number | null; cstPis: string; cstCofins: string;
  ibscbsClassTrib: string | null; observacao: string | null;
}

/**
 * O que a NF-e leva para o item, ou o motivo de não dar (texto para a tela) e onde se corrige: no produto (sem NCM)
 * ou nas regras fiscais (nenhuma serve).
 */
export function tributacaoDoItem(
  regras: RegraFiscal[], produto: ProdutoDaRegra, natureza: NaturezaDaRegra, dentroDoEstado: boolean,
): { ok: true; tributacao: Tributacao } | { ok: false; motivo: string; corrigir: "produto" | "regra" } {
  if (!produto.ncm) return { ok: false, corrigir: "produto", motivo: `O produto ${produto.nome} está sem NCM. Preencha nos dados fiscais do produto.` };
  const r = regraQueVale(regras, produto, natureza.id);
  if (!r) return { ok: false, corrigir: "regra", motivo: `Nenhuma regra fiscal serve para ${produto.nome} (NCM ${formatarNcm(produto.ncm)}) em ${natureza.nome}. Crie uma em Regras fiscais.` };
  return {
    ok: true,
    tributacao: {
      regra: { id: r.id, nome: r.nome }, cfop: cfopDoItem(r, natureza, dentroDoEstado), csosn: r.csosn,
      aliquotaCreditoSn: r.aliquotaCreditoSn, cstPis: r.cstPis, cstCofins: r.cstCofins, ibscbsClassTrib: r.ibscbsClassTrib, observacao: r.observacao,
    },
  };
}
