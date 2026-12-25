/** Os textos de "Levar o veículo às OS futuras" (tela da equipe e do colaborador). O servidor: veiculo-futuras-server */
import { plural } from "@/lib/texto/plural";

export interface VeiculoNasFuturas {
  /** Quantas OS mudam */
  n: number;
  /** Por equipe ou colaborador: a placa que entra; null = ficam sem veículo */
  grupos: { nome: string; n: number; placa: string | null }[];
}

export function textoLevarVeiculo(v: VeiculoNasFuturas): string {
  const uma = v.n === 1;
  if (v.grupos.some((g) => g.placa)) return uma ? "Levar o veículo a 1 OS futura não iniciada" : `Levar o veículo às ${v.n} OS futuras não iniciadas`;
  return uma ? "Tirar o veículo de 1 OS futura não iniciada" : `Tirar o veículo das ${v.n} OS futuras não iniciadas`;
}

/** Com que veículo ficam as OS de cada um */
export const detalheLevarVeiculo = (v: VeiculoNasFuturas): string =>
  v.grupos.map((g) => `${g.nome}: ${g.n} OS ${g.placa ? `com ${g.placa}` : "sem veículo"}.`).join(" ");

/** O complemento do "Salvo." */
export const textoVeiculoLevado = (n: number): string => (n ? ` Veículo atualizado em ${plural(n, "OS futura", "OS futuras")}.` : "");
