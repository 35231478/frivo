/**
 * O painel "Totais da nota fiscal" da emissão e da visualização da NFS-e (o layout do Conta Azul). Só conta o que a
 * nota já leva, sem regra nova: o ISS é a alíquota sobre o valor dos serviços menos o desconto incondicionado (a base
 * que vai ao PlugNotas); "Impostos que subtraem na nota" são as retenções (IR, PIS, COFINS, CSLL, INSS) e o ISS quando
 * retido pelo tomador; o líquido é o valor da nota menos eles.
 *
 * Reforma tributária (a partir de 2027): com a classificação do IBS/CBS e a empresa no regime regular, o painel mostra
 * o IBS e a CBS (lib/nfse/ibscbs-valores.ts). Eles são "por fora": não saem do líquido, somam ao valor total da nota
 * (vTotNF = vLiq + vCBS + vIBSTot, leiaute da NFS-e Nacional).
 */
import { valoresIbsCbs, type AliquotasIbsCbs, type ValoresIbsCbs } from "@/lib/nfse/ibscbs-valores";

export interface RetencaoTotal { chave: string; rotulo: string; aliquota: number; valor: number }

export interface TotaisNota {
  valorServicos: number;
  desconto: number;
  /** Base do ISS (serviços − desconto) */
  base: number;
  iss: number;
  issRetido: boolean;
  inss: number;
  /** Soma do que sai do valor da nota (retenções + ISS retido) */
  subtraem: number;
  liquido: number;
  /** IBS e CBS da nota (null = a nota não mostra nada de IBS/CBS) */
  ibscbs: ValoresIbsCbs | null;
  /** Valor total da nota com o IBS e a CBS (vTotNF); igual ao líquido quando não há valores */
  totalNota: number;
}

/** O que o painel precisa para mostrar o IBS e a CBS: a classificação da nota e a situação da empresa */
export interface IbsCbsDaNota { classTrib: string | null; destaca: boolean; aliquotas: AliquotasIbsCbs | null }

const centavos = (v: number) => Math.round(v * 100);

export function totaisDaNota(n: {
  valorServicos: number; valorDesconto: number; aliquotaIss: number | null; issRetido: boolean; retencoes?: readonly RetencaoTotal[];
  ibscbs?: IbsCbsDaNota | null;
}): TotaisNota {
  const base = (centavos(n.valorServicos) - centavos(n.valorDesconto)) / 100;
  const iss = Math.round(centavos(base) * (n.aliquotaIss ?? 0) / 100) / 100;
  const ret = n.retencoes ?? [];
  const inss = ret.find((r) => r.chave === "inss")?.valor ?? 0;
  const subtraem = (ret.reduce((s, r) => s + centavos(r.valor), 0) + (n.issRetido ? centavos(iss) : 0)) / 100;
  const liquido = (centavos(base) - centavos(subtraem)) / 100;
  const ibscbs = n.ibscbs ? valoresIbsCbs({ ...n.ibscbs, valorServicos: n.valorServicos, valorDesconto: n.valorDesconto, iss }) : null;
  return {
    valorServicos: n.valorServicos, desconto: n.valorDesconto, base, iss, issRetido: n.issRetido, inss, subtraem, liquido, ibscbs,
    totalNota: ibscbs?.tipo === "valores" ? (centavos(liquido) + centavos(ibscbs.ibs) + centavos(ibscbs.cbs)) / 100 : liquido,
  };
}

/** "Física" (CPF, 11 dígitos) ou "Jurídica" (CNPJ) */
export const tipoDePessoa = (cpfCnpj: string) => (cpfCnpj.replace(/\D/g, "").length === 11 ? "FISICA" : "JURIDICA");
