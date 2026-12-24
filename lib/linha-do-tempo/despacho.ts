/**
 * LINHA DO TEMPO de quem despacha — regras puras:
 *  - o deslocamento que não cabe entre uma visita e a próxima (a distância em linha reta e a velocidade da sugestão de
 *    horário, lib/calendario/sugestao-horario);
 *  - o técnico que falta: quem pode receber as visitas dele, do que tem menos choque de horário para o que tem mais.
 */
import { minutosDeDeslocamento, type Ponto } from "@/lib/calendario/sugestao-horario";
import { DURACAO_PADRAO_MIN, conflitosNoHorario, intervaloDaBarra, minutosNoDia, type BarraBase } from "@/lib/linha-do-tempo/regras";

export interface VisitaDaLinha extends BarraBase { id: string; tecnicoIds: string[]; unidade: Ponto | null; movel: boolean }

const FORA_DA_CONTA = ["CANCELADA", "CONCLUIDA"];
const duracao = (d: number | null) => (d && d > 0 ? d : DURACAO_PADRAO_MIN);

/** Para as visitas de UM técnico: a visita em que ele chega tarde → quanto precisa e quanto tem de intervalo (min) */
export function deslocamentosApertados(visitas: VisitaDaLinha[], dia: string, agora: Date): Map<string, { precisa: number; tem: number }> {
  const naOrdem = visitas
    .filter((v) => v.situacao !== "CANCELADA")
    .map((v) => ({ v, i: intervaloDaBarra(v, dia, agora) }))
    .filter((x): x is { v: VisitaDaLinha; i: { ini: number; fim: number } } => !!x.i)
    .sort((a, b) => a.i.ini - b.i.ini);
  const r = new Map<string, { precisa: number; tem: number }>();
  for (let k = 1; k < naOrdem.length; k++) {
    const antes = naOrdem[k - 1], esta = naOrdem[k];
    // A visita que já começou ou terminou não tem deslocamento a planejar
    if (FORA_DA_CONTA.includes(esta.v.situacao) || esta.v.iniciadaEm) continue;
    const precisa = minutosDeDeslocamento(antes.v.unidade, esta.v.unidade);
    // A visita anterior ainda aberta vai até o fim previsto; passou dele, até agora
    const fim = antes.v.concluidaEm ? antes.i.fim : Math.max(antes.i.fim, antes.i.ini + duracao(antes.v.duracaoMin));
    const tem = esta.i.ini - fim;
    // Sobreposta é choque de horário, que a tela já mostra em duas faixas
    if (precisa > 0 && tem >= 0 && tem < precisa) r.set(esta.v.id, { precisa, tem });
  }
  return r;
}

export interface QuemRecebe { id: string; nome: string; ausencia: string | null; /** As visitas dele no dia */ visitas: number; /** Quantas das recebidas batem com as dele */ conflitos: number }

/** Quem pode receber as `visitas`: primeiro quem não está ausente, com menos choque de horário e menos visitas no dia */
export function quemPodeReceber(
  visitas: VisitaDaLinha[], de: string, tecnicos: { id: string; nome: string; ausencia?: string | null }[], todas: VisitaDaLinha[], dia: string,
): QuemRecebe[] {
  const levadas = new Set(visitas.map((v) => v.id));
  return tecnicos.filter((t) => t.id !== de).map((t) => {
    const dele = todas.filter((v) => v.situacao !== "CANCELADA" && v.tecnicoIds.includes(t.id));
    const marcadas = dele.filter((v) => !levadas.has(v.id) && v.inicio && !v.semHorario && v.situacao !== "CONCLUIDA")
      .map((v) => ({ id: v.id, inicioMin: minutosNoDia(v.inicio!, dia), duracaoMin: v.duracaoMin, rotulo: "" }));
    const conflitos = visitas.filter((v) => v.inicio && !v.semHorario && conflitosNoHorario(marcadas, minutosNoDia(v.inicio, dia), v.duracaoMin).length > 0).length;
    return { id: t.id, nome: t.nome, ausencia: t.ausencia ?? null, visitas: dele.length, conflitos };
  }).sort((a, b) => Number(!!a.ausencia) - Number(!!b.ausencia) || a.conflitos - b.conflitos || a.visitas - b.visitas || a.nome.localeCompare(b.nome, "pt-BR"));
}
