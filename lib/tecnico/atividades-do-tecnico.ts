import type { Prisma } from "@prisma/client";

/** Atividades atribuídas ao técnico: responsável (tecnico_id) ou na composição (atividade_tecnicos). Regra pura: sem banco. */
export const atividadesDoTecnico = (tecnicoId: string): Prisma.AtividadeOsWhereInput => ({
  OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }],
});
