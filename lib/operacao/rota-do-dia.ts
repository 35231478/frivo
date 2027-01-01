/** A rota do dia de uma pessoa no Mapa, com as atividades que a tela já tem (sem consulta nova): a conta é a do Otimizador */
import { rotasDoDia, type RotaColaborador, type VisitaDaRota } from "@/lib/atividades/otimizador";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

const visita = (a: AtividadeDoDia, colaboradorId: string): VisitaDaRota => ({
  id: a.id, osId: a.osId, identificador: a.numero, cliente: a.cliente, localizacao: a.unidade?.nome ?? null,
  agendada: a.inicio ?? "", semHorario: a.semHorario, lat: a.unidade?.lat ?? null, lng: a.unidade?.lng ?? null,
  fase: a.situacao === "CONCLUIDA" || a.concluidaEm ? "FEITA" : ["EM_ANDAMENTO", "PAUSADA"].includes(a.situacao) ? "AGORA" : null, feitaEm: a.concluidaEm,
  colaboradorId, colaborador: null,
});

export function rotaDoColaborador(atividades: AtividadeDoDia[], colaboradorId: string): RotaColaborador | null {
  const dele = atividades.filter((a) => a.tecnicoIds.includes(colaboradorId) && a.situacao !== "CANCELADA");
  return rotasDoDia(dele.map((a) => visita(a, colaboradorId)))[0] ?? null;
}
