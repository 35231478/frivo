/**
 * A19 NO ESCRITÓRIO — o "Em andamento" ao vivo: regras PURAS (lista de OS, detalhe, painel e mapa).
 *
 * O escritório vê o mesmo estado do app (components/tecnico/estado-linha › PontoEstado): o ponto verde que pulsa e
 * o rótulo "Em andamento", com o tempo decorrido ao lado ("há 1h12"). Ao vivo é só o que está correndo agora: a
 * atividade EM_ANDAMENTO sem pausa aberta. Pausada continua com o selo da pausa (D1); concluída ou ainda não
 * começada, com o selo de sempre.
 *
 * Uma conta só, a mesma do app e do aviso do gestor:
 *  - o início é o de lib/tecnico/andamento › inicioDaAtividade (a coluna iniciada_em; nas antigas, a hora agendada);
 *  - o texto do tempo é o de lib/tecnico/conclusao-os › duracaoCurta ("45 min", "1h12").
 * Com mais de uma atividade correndo na mesma OS (ou do mesmo técnico), vale a que começou primeiro.
 */
import { inicioDaAtividade } from "@/lib/tecnico/andamento";
import { duracaoCurta } from "@/lib/tecnico/conclusao-os";

export interface AtividadeAoVivo {
  status: string;
  iniciadaEm?: Date | string | null;
  dataAgendada?: Date | string | null;
  /** O que já foi feito e falta concluir (lib/os/ja-feita): o serviço terminou, nada está correndo */
  concluidaEm?: Date | string | null;
  /** Tem pausa aberta (motivo informado pelo técnico): parada, não ao vivo */
  pausada?: boolean;
  /** OS reaberta: a retomada (lib/pausas/regras › retomadaDaReabertura). O tempo conta daqui */
  retomadaEm?: Date | null;
}

/** Atualização do tempo na tela: a cada 30 s (o texto muda de minuto em minuto) */
export const TIQUE_AO_VIVO_MS = 30_000;

const ms = (v: Date | string | number) => (typeof v === "number" ? v : new Date(v).getTime());

/** O início do que está correndo: a atividade em andamento e sem pausa que começou primeiro; null = nada correndo. */
export function inicioAoVivo(atividades: readonly AtividadeAoVivo[]): string | null {
  let menor: number | null = null;
  for (const a of atividades.filter((x) => !x.concluidaEm)) {
    if (a.status !== "EM_ANDAMENTO" || a.pausada) continue;
    const t = (a.retomadaEm ?? inicioDaAtividade(a))?.getTime();
    if (t === undefined || !Number.isFinite(t)) continue;
    if (menor === null || t < menor) menor = t;
  }
  return menor === null ? null : new Date(menor).toISOString();
}

/** "há 1h12", "há 45 min"; a partir de um dia, em dias ("há 12 dias", nunca "há 303h"); antes de completar um minuto (ou
 *  relógio adiantado), "há menos de 1 min". */
export function textoDecorrido(inicio: Date | string | number, agora: Date | string | number): string {
  const decorrido = ms(agora) - ms(inicio);
  if (decorrido < 60_000) return "há menos de 1 min";
  const dias = Math.floor(decorrido / 86_400_000);
  if (dias >= 1) return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
  return `há ${duracaoCurta(decorrido)}`;
}
