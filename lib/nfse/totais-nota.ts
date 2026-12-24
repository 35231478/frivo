/**
 * O painel "Totais da nota fiscal" da emissão e da visualização da NFS-e (o layout do Conta Azul). Só conta o que a
 * nota já leva, sem regra nova: o ISS é a alíquota sobre o valor dos serviços menos o desconto incondicionado (a base
 * que vai ao PlugNotas); "Impostos que subtraem na nota" são as retenções (IR, PIS, COFINS, CSLL, INSS) e o ISS quando
 * retido pelo tomador; o líquido é o valor da nota menos eles.
 */
import { round2 } from "@/lib/orcamentos/calculo";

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
}

const centavos = (v: number) => Math.round(v * 100);

export function totaisDaNota(n: {
  valorServicos: number; valorDesconto: number; aliquotaIss: number | null; issRetido: boolean; retencoes?: readonly (Pick<RetencaoTotal, "chave" | "valor"> & Partial<RetencaoTotal>)[];
}): TotaisNota {
  const base = (centavos(n.valorServicos) - centavos(n.valorDesconto)) / 100;
  const iss = round2((centavos(base) * (n.aliquotaIss ?? 0)) / 10_000);
  const ret = n.retencoes ?? [];
  const inss = ret.find((r) => r.chave === "inss")?.valor ?? 0;
  const subtraem = (ret.reduce((s, r) => s + centavos(r.valor), 0) + (n.issRetido ? centavos(iss) : 0)) / 100;
  return {
    valorServicos: n.valorServicos, desconto: n.valorDesconto, base, iss, issRetido: n.issRetido, inss, subtraem,
    liquido: (centavos(base) - centavos(subtraem)) / 100,
  };
}

/** "Física" (CPF, 11 dígitos) ou "Jurídica" (CNPJ) */
export const tipoDePessoa = (cpfCnpj: string) => (cpfCnpj.replace(/\D/g, "").length === 11 ? "FISICA" : "JURIDICA");
