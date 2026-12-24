/**
 * A VISITA no cabeçalho da ficha do cliente (24/12): quem atende a ligação precisa responder "quando vocês vêm?" sem
 * trocar de aba. Regra pura; as atividades vêm de visitas-cabecalho-server.
 *  - a que está em andamento; sem ela, a marcada para um dia que já passou e que ninguém começou;
 *  - e a próxima, de hoje em diante.
 */
import { chaveDiaBR } from "@/lib/fuso";
import { formatarInstante } from "@/lib/utils";

export interface VisitaDoCliente { osId: string; numero: string; status: "AGENDADA" | "EM_ANDAMENTO"; quando: string; semHorario: boolean; tecnico: string | null }
export interface SinalDeVisita { id: "visitaEmAndamento" | "visitaAtrasada" | "proximaVisita"; rotulo: string; titulo: string; osId: string }

/** `visitas`: em ordem de data, a mais antiga primeiro */
export function visitasDoCabecalho(visitas: VisitaDoCliente[], agora: Date = new Date()): SinalDeVisita[] {
  const hoje = chaveDiaBR(agora);
  const dia = (v: VisitaDoCliente) => chaveDiaBR(v.quando);
  const quando = (v: VisitaDoCliente) => {
    const d = dia(v) === hoje ? "hoje" : formatarInstante(v.quando, dia(v).slice(0, 4) === hoje.slice(0, 4) ? "dd/MM" : "dd/MM/yyyy");
    return v.semHorario ? d : `${d} às ${formatarInstante(v.quando, "HH:mm")}`;
  };
  const sinal = (id: SinalDeVisita["id"], nome: string, v: VisitaDoCliente | undefined, comHora = true): SinalDeVisita[] =>
    (v ? [{ id, osId: v.osId, titulo: `Abrir a ${v.numero}`, rotulo: [nome, comHora ? quando(v) : null, v.tecnico].filter(Boolean).join(" · ") }] : []);
  const agendadas = visitas.filter((v) => v.status === "AGENDADA");
  const emAndamento = visitas.filter((v) => v.status === "EM_ANDAMENTO").at(-1);
  return [
    ...(emAndamento ? sinal("visitaEmAndamento", "Em andamento", emAndamento, false) : sinal("visitaAtrasada", "Visita atrasada", agendadas.filter((v) => dia(v) < hoje).at(-1))),
    ...sinal("proximaVisita", "Próxima visita", agendadas.find((v) => dia(v) >= hoje)),
  ];
}
