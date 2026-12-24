/**
 * VIAGENS × HODÔMETRO: a distância de cada viagem é ESTIMADA (linha reta entre os endereços, com o acréscimo das ruas), sem
 * serviço de rotas pago. Entre uma leitura do hodômetro e a seguinte, a soma das viagens do veículo, com a ida da empresa e
 * a volta, tem de ficar perto do que o painel andou.
 */
import { haversine } from "@/lib/geo";

/** O caminho pelas ruas é mais longo que a linha reta: na cidade, em média 30% */
export const ACRESCIMO_RUAS = 1.3;
/** Diferença que a estimativa explica sozinha: até 15 km ou metade do estimado, o que for maior */
export const FOLGA_KM = 15;
export const FOLGA_PARTE = 0.5;

export interface Ponto { lat: number; lng: number }
export interface ViagemDoVeiculo { id: string; veiculoId: string | null; tecnicoId: string | null; dia: string; saida: string; destino: Ponto | null }
export interface Trecho { /** De onde veio (a visita anterior do dia ou a empresa) até o destino */ km: number | null; /** Só na última do dia: a volta à empresa */ volta: number | null }

export const kmPelasRuas = (a: Ponto | null, b: Ponto | null) => (a && b ? haversine(a.lat, a.lng, b.lat, b.lng) * ACRESCIMO_RUAS : null);

/** Cada viagem parte da visita anterior do mesmo veículo no dia (sem veículo, do mesmo colaborador); a primeira, da empresa */
export function trechos(viagens: readonly ViagemDoVeiculo[], empresa: Ponto | null): Map<string, Trecho> {
  const porDia = new Map<string, ViagemDoVeiculo[]>();
  for (const v of viagens) {
    const chave = `${v.veiculoId ?? `t:${v.tecnicoId ?? v.id}`}|${v.dia}`;
    porDia.set(chave, [...(porDia.get(chave) ?? []), v]);
  }
  const r = new Map<string, Trecho>();
  for (const lista of porDia.values()) {
    lista.sort((a, b) => a.saida.localeCompare(b.saida));
    lista.forEach((v, i) => r.set(v.id, { km: kmPelasRuas(i ? lista[i - 1].destino : empresa, v.destino), volta: i === lista.length - 1 ? kmPelasRuas(v.destino, empresa) : null }));
  }
  return r;
}

export type SituacaoConferencia = "CONFERE" | "A_MAIS" | "A_MENOS" | "SEM_VIAGEM" | "LEITURA_MENOR" | "PARCIAL" | "SEM_LEITURA";
export const ROTULO_CONFERENCIA: Record<SituacaoConferencia, string> = {
  CONFERE: "Confere", A_MAIS: "Acima das viagens", A_MENOS: "Abaixo das viagens", SEM_VIAGEM: "Sem viagem registrada",
  LEITURA_MENOR: "Leitura menor que a anterior", PARCIAL: "Viagem sem endereço no mapa", SEM_LEITURA: "Aguarda a próxima leitura",
};
/** As que pedem conferência de uma pessoa */
export const PEDE_CONFERENCIA: readonly SituacaoConferencia[] = ["A_MAIS", "A_MENOS", "SEM_VIAGEM", "LEITURA_MENOR"];
/** Na lista: o que pede conferência primeiro, o que só espera a próxima leitura por último */
export const ordemDaConferencia = (s: SituacaoConferencia) => (PEDE_CONFERENCIA.includes(s) ? 0 : s === "SEM_LEITURA" ? 2 : 1);

export function situacaoDaConferencia(c: { viagens: number; estimado: number; parcial: boolean; hodometro: number | null }): SituacaoConferencia {
  if (c.hodometro === null) return "SEM_LEITURA";
  if (c.hodometro < 0) return "LEITURA_MENOR";
  if (!c.viagens) return c.hodometro > FOLGA_KM ? "SEM_VIAGEM" : "CONFERE";
  if (c.parcial) return "PARCIAL"; // falta parte do caminho: a diferença não diz nada
  const dif = c.hodometro - c.estimado;
  if (Math.abs(dif) <= Math.max(FOLGA_KM, c.estimado * FOLGA_PARTE)) return "CONFERE";
  return dif > 0 ? "A_MAIS" : "A_MENOS";
}

export interface LeituraDoDia { veiculoId: string; dia: string; lidoEm: string; km: number }
export interface TrechoHodometro { veiculoId: string; de: string; inicio: string; fim: string | null; /** O dia da leitura seguinte */ ate: string | null; km: number | null }

/** De cada leitura (a primeira do dia) até a seguinte. Só os trechos que começam no período */
export function trechosDoHodometro(leituras: readonly LeituraDoDia[], comeca: (dia: string) => boolean): TrechoHodometro[] {
  const porVeiculo = new Map<string, LeituraDoDia[]>();
  for (const l of [...leituras].sort((a, b) => a.lidoEm.localeCompare(b.lidoEm))) {
    const lista = porVeiculo.get(l.veiculoId) ?? [];
    if (!lista.some((x) => x.dia === l.dia)) lista.push(l);
    porVeiculo.set(l.veiculoId, lista);
  }
  return [...porVeiculo.values()].flatMap((lista) => lista.map((l, i): TrechoHodometro => {
    const s = lista[i + 1];
    return { veiculoId: l.veiculoId, de: l.dia, inicio: l.lidoEm, fim: s?.lidoEm ?? null, ate: s?.dia ?? null, km: s ? s.km - l.km : null };
  })).filter((t) => comeca(t.de));
}
