/**
 * O valor de um orçamento onde ele aparece com um número só (ficha, lista, quadros, exportação, e-mail e portal).
 *
 * Na proposta de contrato, o que o cliente lê e aprova é o valor de cada cobrança, e é ele que vira o contrato e a
 * fatura. Ele pode ser diferente do total dos itens (combinado à parte) ou vir sem itens. Nos outros orçamentos, e na
 * proposta antiga sem esse valor, vale o total dos itens. Puro.
 */
import { round2 } from "@/lib/orcamentos/calculo";
import { passoCobranca, textoFrequencia, type Repeticao } from "@/lib/financeiro/contrato-previsao";

/** `valorMensal` é obrigatório de propósito: quem consulta e esquece a coluna não compila */
export interface OrcamentoComValor { tipo: string; totalGeral: unknown; valorMensal: unknown }

const num = (v: unknown) => Number(v ?? 0) || 0;

/** O valor da cobrança está no lugar do total? (o rótulo da tela muda junto) */
export const valeOValorMensal = (o: OrcamentoComValor) => o.tipo === "PROPOSTA_CONTRATO" && num(o.valorMensal) > 0;

export const valorDaNegociacao = (o: OrcamentoComValor): number => round2(valeOValorMensal(o) ? num(o.valorMensal) : num(o.totalGeral));

/** O mesmo recorte no banco: as propostas que somam pelo valor da cobrança */
export const PROPOSTA_COM_VALOR = { tipo: "PROPOSTA_CONTRATO" as const, valorMensal: { gt: 0 } };

/** O nome do valor da proposta: "Valor mensal" só na que cobra todo mês (o mesmo do contrato) */
export const rotuloValorDaProposta = (r: Repeticao) => (passoCobranca(r) > 1 ? "Valor da cobrança" : "Valor mensal");

/** No documento do cliente, com a frequência junto: "Valor da cobrança, a cada 3 meses" */
export const rotuloValorNoDocumento = (r: Repeticao) =>
  passoCobranca(r) > 1 ? `${rotuloValorDaProposta(r)}, ${textoFrequencia(passoCobranca(r))}` : rotuloValorDaProposta(r);
