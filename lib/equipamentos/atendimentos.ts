import type { EventoHistorico } from "@/lib/equipamento-historico";
import { semAcento } from "@/lib/listagem";

type Evento = Pick<EventoHistorico, "data" | "status" | "equipamentoFeito">;

/**
 * A aba Atendimento do equipamento, na ordem do Field: primeiro as visitas feitas (e a que está em andamento), da
 * última para trás; depois as agendadas, da mais próxima em diante; por fim as canceladas.
 */
export function separarAtendimentos<T extends Evento>(eventos: readonly T[]): { visitas: T[]; proximos: T[]; canceladas: T[] } {
  const visitas: T[] = [], proximos: T[] = [], canceladas: T[] = [];
  for (const e of eventos) {
    if (e.status === "CANCELADA") canceladas.push(e);
    else if (e.status === "CONCLUIDA" || e.status === "EM_ANDAMENTO" || e.equipamentoFeito) visitas.push(e);
    else proximos.push(e);
  }
  const recentes = (a: T, b: T) => b.data.localeCompare(a.data);
  return { visitas: visitas.sort(recentes), proximos: proximos.sort((a, b) => a.data.localeCompare(b.data)), canceladas: canceladas.sort(recentes) };
}

/** O título igual ao tipo de serviço não se escreve duas vezes na mesma linha */
export const tituloRepetido = (e: Pick<EventoHistorico, "titulo" | "tipoServico">) =>
  !!e.tipoServico && semAcento(e.tipoServico.nome) === semAcento(e.titulo);

/** A próxima manutenção da ficha. O equipamento baixado não anuncia nenhuma: a OS que ficou aberta segue na aba Atendimento */
export function proximaVisita<T extends Pick<EventoHistorico, "data" | "status">>(eventos: readonly T[], ativo: boolean, agora: number): T | undefined {
  if (!ativo) return undefined;
  return eventos.filter((e) => e.status === "AGENDADA" && new Date(e.data).getTime() >= agora).sort((a, b) => a.data.localeCompare(b.data))[0];
}
