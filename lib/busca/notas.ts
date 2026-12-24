/**
 * O que a pesquisa do topo mostra à direita de cada OS e de cada conta (24/12): quem atende o cliente precisa saber qual
 * é a visita e qual conta está em aberto antes de abrir. Regra pura; os registros vêm de lib/busca/notas-server.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarData, formatarInstante, formatarMoeda, LABELS_STATUS_OS } from "@/lib/utils";

const FECHADAS = new Set(["CONCLUIDA", "CANCELADA"]);

export interface OsNaPesquisa { status: string; previsaoConclusao?: Date | null; criadoEm?: Date | null }
/**
 * As OS na pesquisa do topo: primeiro as em aberto, da visita mais perto de agora para a mais longe (a atrasada de ontem
 * e a de amanhã antes da preventiva do mês que vem); depois as fechadas, da mais nova para a mais antiga. Das poucas que
 * cabem, a última concluída tem sempre lugar, mesmo com um ano de visitas do contrato em aberto: quem liga pedindo o
 * relatório fala da visita que já aconteceu.
 */
export function osNaPesquisa<T extends OsNaPesquisa>(lista: T[], cabem: number, agora = new Date()): T[] {
  const dia = (o: T) => o.previsaoConclusao?.getTime() ?? null;
  const distancia = (o: T) => (dia(o) === null ? Number.MAX_SAFE_INTEGER : Math.abs(dia(o)! - agora.getTime()));
  const fechada = (o: T) => (FECHADAS.has(o.status) ? 1 : 0);
  const ordem = lista.map((o, i) => ({ o, i })).sort((a, b) =>
    fechada(a.o) - fechada(b.o) || (fechada(a.o) ? (dia(b.o) ?? 0) - (dia(a.o) ?? 0) : distancia(a.o) - distancia(b.o)) || a.i - b.i).map((x) => x.o);
  const ultima = ordem.findIndex((o) => o.status === "CONCLUIDA");
  if (ultima >= cabem) ordem.splice(cabem - 1, 0, ...ordem.splice(ultima, 1));
  return ordem;
}

/** "Agendada · 24/12 às 12:00", "Concluída · 20/10/2026", "Aberta · sem data" */
export function notaDaOs(o: { status: string; visita?: { quando: Date; semHorario: boolean } | null; conclusao?: Date | null }): string {
  const situacao = LABELS_STATUS_OS[o.status] ?? o.status;
  if (o.status === "CONCLUIDA") return o.conclusao ? `${situacao} · ${formatarData(o.conclusao)}` : situacao;
  if (!o.visita) return `${situacao} · sem data`;
  return `${situacao} · ${formatarInstante(o.visita.quando, o.visita.semHorario ? "dd/MM" : "dd/MM 'às' HH:mm")}`;
}

export const CONTA_EM_ABERTO = ["PREVISTO", "A_RECEBER", "ATRASADO"] as const;
export const contaEmAberto = (status: string) => (CONTA_EM_ABERTO as readonly string[]).includes(status);
const ENCERRADA: Record<string, string> = { RECEBIDO: "Recebida", CANCELADO: "Cancelada", PARCELADO: "Parcelada" };

/** "R$ 5.940,00 · venceu 18/12/2026", "R$ 980,00 · Recebida" */
export function notaDaConta(c: { valor: unknown; status: string; vencimento?: Date | null }, hoje: string): string {
  const valor = formatarMoeda(Number(c.valor));
  if (!contaEmAberto(c.status)) return `${valor} · ${ENCERRADA[c.status] ?? "Encerrada"}`;
  if (!c.vencimento) return valor;
  return `${valor} · ${(chaveDiaCivil(c.vencimento) ?? hoje) < hoje ? "venceu" : "vence"} ${formatarData(c.vencimento)}`;
}
