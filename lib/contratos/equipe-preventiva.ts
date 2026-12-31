/**
 * EQUIPE DA PREVENTIVA (30/12): quem atende as preventivas do contrato, uma equipe OU um colaborador. Regras puras; o
 * servidor está em equipe-preventiva-server. A ordem de quem vale nas OS do cronograma é a de lib/pmoc-executor: o item,
 * depois o plano, depois o contrato.
 */
import { rotuloEquipe } from "@/lib/atividade-equipe";

export const ROTULO_EQUIPE_PREVENTIVA = "Equipe da preventiva";
export const DICA_EQUIPE_PREVENTIVA = "Atende as OS do cronograma quando o plano e o item estão em branco. Preenche também a OS aberta à mão e a solicitação aceita, nos tipos de OS com “Usar a equipe do contrato”. A troca vale para as próximas OS.";

export interface ComEquipePreventiva {
  equipePreventiva?: { nome: string } | null;
  tecnicoPreventiva?: { nome: string } | null;
}

/** "Equipe Norte", "Rita Campos" ou null (sem equipe) */
export const nomeDaEquipePreventiva = (c: ComEquipePreventiva | null | undefined): string | null =>
  c?.tecnicoPreventiva?.nome ?? (c?.equipePreventiva ? rotuloEquipe(c.equipePreventiva.nome) : null);

/** O que o plano ou o item em branco mostra */
export const textoDoContrato = (nome: string) => `Do contrato: ${nome}`;

/** A equipe do contrato que já vem na OS (GET /api/contratos/equipe-da-os). null = o tipo não usa ou o contrato não tem */
export interface EquipeDaOs { tipo: "tecnico" | "equipe"; id: string; nome: string }
export const ehEquipeDaOs = (d: unknown): d is EquipeDaOs => {
  const e = d as EquipeDaOs | null;
  return !!e && typeof e === "object" && (e.tipo === "tecnico" || e.tipo === "equipe") && typeof e.id === "string" && typeof e.nome === "string";
};
