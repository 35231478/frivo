/**
 * EQUIPE DA PREVENTIVA (30/12): quem atende as preventivas do contrato, uma equipe OU um colaborador, e a reserva dela
 * (31/12). É preferência, não trava: quem despacha troca a visita à vontade, e a troca na visita não muda o contrato. Regras puras; o
 * servidor está em equipe-preventiva-server. A ordem de quem vale nas OS do cronograma é a de lib/pmoc-executor: o item,
 * depois o plano, depois o contrato.
 */
import { rotuloEquipe } from "@/lib/atividade-equipe";

export const ROTULO_EQUIPE_PREVENTIVA = "Equipe da preventiva";
export const DICA_EQUIPE_PREVENTIVA = "Atende as OS do cronograma quando o plano e o item estão em branco. Preenche também a OS aberta à mão e a solicitação aceita, nos tipos de OS com “Usar a equipe do contrato”. A troca vale para as próximas OS.";

export const ROTULO_EQUIPE_RESERVA = "Equipe reserva";
export const DICA_EQUIPE_RESERVA = "Entra na OS gerada quando a equipe da preventiva está inativa ou sem colaborador apto no tipo de OS. O Histórico da OS diz o motivo. Sem reserva, a OS fica sem técnico.";
/** As etiquetas no topo de Quem executa */
export const ETIQUETA_TITULAR = "Equipe do contrato";
export const ETIQUETA_RESERVA = "Reserva do contrato";

export interface ComEquipePreventiva {
  equipePreventiva?: { nome: string } | null;
  tecnicoPreventiva?: { nome: string } | null;
}

const nomeDe = (tecnico?: { nome: string } | null, equipe?: { nome: string } | null): string | null => tecnico?.nome ?? (equipe ? rotuloEquipe(equipe.nome) : null);

/** "Equipe Norte", "Rita Campos" ou null (sem equipe) */
export const nomeDaEquipePreventiva = (c: ComEquipePreventiva | null | undefined): string | null => nomeDe(c?.tecnicoPreventiva, c?.equipePreventiva);
/** A reserva, do mesmo jeito */
export const nomeDaEquipeReserva = (c: { equipeReserva?: { nome: string } | null; tecnicoReserva?: { nome: string } | null } | null | undefined): string | null =>
  nomeDe(c?.tecnicoReserva, c?.equipeReserva);

/** O que o plano ou o item em branco mostra */
export const textoDoContrato = (nome: string) => `Do contrato: ${nome}`;

/** Uma equipe ou um colaborador do contrato */
export interface EquipeDaOs { tipo: "tecnico" | "equipe"; id: string; nome: string; ativa: boolean }
/**
 * O que a OS sabe do contrato (GET /api/contratos/equipe-da-os): a equipe, a reserva e os tipos de OS que já vêm com ela.
 * Nos outros tipos (corretiva) o seletor só mostra as duas no topo, sem marcar nada.
 */
export interface EquipesDoContrato { equipe: EquipeDaOs | null; reserva: EquipeDaOs | null; tipos: string[] }
const ehEquipe = (d: unknown): d is EquipeDaOs => {
  const e = d as EquipeDaOs | null;
  return !!e && typeof e === "object" && (e.tipo === "tecnico" || e.tipo === "equipe") && typeof e.id === "string" && typeof e.nome === "string";
};
export const lerEquipesDoContrato = (d: any): EquipesDoContrato => ({
  equipe: ehEquipe(d?.equipe) ? d.equipe : null, reserva: ehEquipe(d?.reserva) ? d.reserva : null, tipos: Array.isArray(d?.tipos) ? d.tipos.filter((t: unknown) => typeof t === "string") : [],
});
