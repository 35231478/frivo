/**
 * A CARGA DA EQUIPE (31/12): as visitas de contrato dela em cada mês (visitas-server), os equipamentos e as horas previstas, contra a
 * jornada. Regras puras e textos; a leitura do banco está em carga-server.
 *
 * As horas são de relógio: a equipe vai junta à visita, então a visita de 3 h toma 3 h da equipe, com dois ou com quatro
 * colaboradores. Do outro lado, a jornada da equipe é a média da jornada dos colaboradores dela; quem está de férias ou
 * afastado entra com zero, e o feriado não conta. Sem duração conhecida, a visita fica fora das horas e é dita à parte:
 * nenhum número é inventado.
 */
import { DIAS_SEMANA, faixasDoColaborador, horasDaJornada, textoHoras } from "@/lib/colaborador/jornada";
import { ehFeriado, type FeriadosDaEmpresa } from "@/lib/atendimento/prazo";
import { plural } from "@/lib/texto/plural";

/** Este mês e os dois seguintes */
export const MESES_DA_CARGA = 3;

/** O que os contratos pedem num mês */
export interface PedidoDoMes { visitas: number; equipamentos: number; minutos: number; semDuracao: number }
/** O mês da equipe: o pedido e a jornada. `jornada` null = nenhum colaborador com jornada em horas no cadastro */
export interface MesDaCarga extends PedidoDoMes { mes: string; jornada: number | null }

export const PEDIDO_VAZIO: PedidoDoMes = { visitas: 0, equipamentos: 0, minutos: 0, semDuracao: 0 };
export const somar = (a: PedidoDoMes, b: PedidoDoMes, sinal: 1 | -1 = 1): PedidoDoMes => ({
  visitas: a.visitas + sinal * b.visitas, equipamentos: a.equipamentos + sinal * b.equipamentos,
  minutos: a.minutos + sinal * b.minutos, semDuracao: a.semDuracao + sinal * b.semDuracao,
});

/** Os dias do mês "AAAA-MM" */
export function diasDoMes(mes: string): string[] {
  const [ano, m] = mes.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(ano, m, 0)).getUTCDate() }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
}

export type MembroDaCarga = Parameters<typeof faixasDoColaborador>[0] & { statusColaborador: string; jornadaEscala: string | null };

/**
 * Os minutos da jornada da equipe no mês, já sem os feriados. O cadastro não tem as datas das férias nem do afastamento: a
 * partir de `hoje`, quem está de férias fica fora do mês corrente, e o afastado, de todos os meses. Quem não tem jornada em
 * horas (sem cadastro ou em escala) não entra na média.
 */
export function jornadaDaEquipe(membros: readonly MembroDaCarga[], mes: string, feriados: FeriadosDaEmpresa, hoje: string): number | null {
  const comHoras = membros.map((m) => ({ status: m.statusColaborador, porDia: m.jornadaEscala ? {} : horasDaJornada(faixasDoColaborador(m)).porDia })).filter((m) => Object.keys(m.porDia).length);
  if (!comHoras.length) return null;
  const dias = diasDoMes(mes).filter((d) => !ehFeriado(d, feriados));
  const total = comHoras.reduce((soma, m) => soma + dias.reduce((s, d) => {
    const fora = d >= hoje && (m.status === "AFASTADO" || (m.status === "FERIAS" && mes === hoje.slice(0, 7)));
    return fora ? s : s + (m.porDia[DIAS_SEMANA[(new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7]] ?? 0);
  }, 0), 0);
  return Math.round(total / comHoras.length);
}

/** A ocupação em %. null = sem conta: nenhuma visita com duração conhecida, ou sem jornada no mês */
export function ocupacao(m: Pick<MesDaCarga, "visitas" | "minutos" | "semDuracao" | "jornada">): number | null {
  if (!m.jornada || (m.visitas > 0 && m.semDuracao >= m.visitas)) return null;
  return Math.round((m.minutos / m.jornada) * 100);
}

export const textoOcupacao = (n: number | null): string => (n === null ? "—" : `${n}%`);
/** "36h de 160h" ou "36h" sem jornada. null = nenhuma visita com duração conhecida */
export function textoHorasDoMes(m: MesDaCarga): string | null {
  if (m.visitas > 0 && m.semDuracao >= m.visitas) return null;
  return m.jornada === null ? textoHoras(m.minutos) : `${textoHoras(m.minutos)} de ${textoHoras(m.jornada)}`;
}
export const textoSemDuracao = (n: number) => `${plural(n, "visita", "visitas")} sem duração`;

export const DICA_CARGA = "Visitas a fazer nos contratos da equipe e as feitas por ela, também em contratos de outras equipes. Horas previstas: a duração da visita ou a média do local nos últimos 12 meses. Jornada: a média dos colaboradores da equipe, sem feriados, férias e afastamentos.";
export const DICA_COMO_FICA = "Horas previstas nas visitas sobre a jornada da equipe. As visitas já feitas ficam com a equipe que as fez. O travessão indica mês sem duração ou sem jornada conhecida.";
export const DICA_OCUPACAO = "Horas das visitas de contrato feitas pela equipe neste mês e das a fazer nos contratos dela, sobre a jornada. Corretivas, outros serviços e visitas sem duração não entram.";

/** Uma linha do "como fica": a equipe e a ocupação de antes e de depois em cada mês */
export interface OcupacaoAntesDepois { nome: string; meses: { mes: string; antes: number | null; depois: number | null }[] }
