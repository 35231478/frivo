/**
 * O CONSUMO do veículo em quilômetros por litro. Função pura (relatório de veículos e testes).
 *
 * O número só sai entre dois abastecimentos SEGUIDOS em que os dois têm os litros e a leitura do hodômetro do dia: os
 * quilômetros entre as leituras, divididos pelos litros do segundo (o que ele repôs é o que foi gasto no caminho). Sem isso
 * não há número. O trecho com o painel trocado, ou sem quilômetro andado, também não conta.
 */
import { trechosDasLeituras } from "./hodometro";

/** O que o veículo abasteceu num dia: vários abastecimentos no dia são um só. `litros` null = faltou em algum deles */
export interface AbastecimentoDoDia { dia: string; litros: number | null; noPeriodo: boolean;
  /** A hora do último lançamento feito no próprio dia; null = lançado noutro dia */
  ultimoEm: Date | null;
}
export interface LeituraDoDia { dia: string; km: number; lidoEm: Date }

export interface Consumo { kmPorLitro: number; km: number; litros: number;
  /** Quantos intervalos entre abastecimentos entraram na conta */
  trechos: number;
}

/** A leitura de cada dia com abastecimento: a última antes dele (sem a hora, a primeira do dia). A fora da sequência não serve */
export function leituraDosAbastecimentos(abastecimentos: readonly AbastecimentoDoDia[], leituras: readonly LeituraDoDia[]): Map<string, { km: number; trecho: number }> {
  const trechos = trechosDasLeituras(leituras), porDia = new Map<string, { km: number; trecho: number; lidoEm: Date }[]>();
  leituras.forEach((l, i) => {
    const trecho = trechos[i];
    if (trecho === null) return;
    porDia.set(l.dia, [...(porDia.get(l.dia) ?? []), { km: l.km, trecho, lidoEm: l.lidoEm }]);
  });
  return new Map(abastecimentos.flatMap((a) => {
    const doDia = porDia.get(a.dia);
    if (!doDia) return [];
    const { ultimoEm } = a, antes = ultimoEm ? doDia.filter((l) => l.lidoEm <= ultimoEm) : [];
    const { km, trecho } = antes.at(-1) ?? doDia[0];
    return [[a.dia, { km, trecho }] as const];
  }));
}

/** O consumo do período. Os abastecimentos e as leituras vêm em ordem; o último abastecimento antes do período abre o primeiro trecho */
export function consumoDoVeiculo(abastecimentos: readonly AbastecimentoDoDia[], leituras: readonly LeituraDoDia[]): Consumo | null {
  const lidas = leituraDosAbastecimentos(abastecimentos, leituras);
  let km = 0, litros = 0, trechos = 0;
  for (const [i, b] of abastecimentos.entries()) {
    const a = abastecimentos[i - 1];
    if (!a || !b.noPeriodo || !a.litros || !b.litros) continue;
    const de = lidas.get(a.dia), ate = lidas.get(b.dia);
    if (!de || !ate || de.trecho !== ate.trecho || ate.km <= de.km) continue;
    km += ate.km - de.km; litros += b.litros; trechos++;
  }
  return trechos ? { kmPorLitro: Math.round((km / litros) * 10) / 10, km, litros: Math.round(litros * 1000) / 1000, trechos } : null;
}

/** "9,8" */
export const textoKmPorLitro = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
