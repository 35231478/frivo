import { HORAS_MES_PADRAO, horasDoMes, type Regime } from "@/lib/folha/calculo";

/**
 * As horas do mês que ficam GRAVADAS quando a pessoa não informa: diarista = dias × 8 h; os demais, 220 h. É a mesma conta
 * que a ficha mostra no campo vazio (horasDoMes); gravar 220 para o diarista derrubava o custo-hora dele.
 */
type Horas = { regime: Regime; horasMes?: number | null; diasMes?: number | null };

/** As horas guardadas vieram da conta automática (ou do 220 de fábrica), e não de alguém que digitou outro número? */
export const horasAutomaticas = (h: Horas) =>
  !h.horasMes || h.horasMes === HORAS_MES_PADRAO || h.horasMes === horasDoMes({ regime: h.regime, diasMes: h.diasMes });

/**
 * O que gravar em `horasMes`. Informado: o informado. Vazio, em cadastro novo ou com as horas de antes automáticas: a conta
 * dos dados novos. Vazio, com horas digitadas antes: undefined (não mexe).
 */
export function horasParaGravar(novo: Horas, antes: Horas | null = null): number | undefined {
  if (novo.horasMes) return novo.horasMes;
  if (antes && !horasAutomaticas(antes)) return undefined;
  return horasDoMes({ regime: novo.regime, diasMes: novo.diasMes ?? antes?.diasMes });
}
