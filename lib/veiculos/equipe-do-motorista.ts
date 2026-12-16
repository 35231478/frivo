/**
 * Anotação do Edione (varredura operacional, PR 6): no veículo, o campo Equipe só aparece se o motorista tem equipe,
 * e é só leitura. As equipes do motorista são as ativas em que ele é líder ou membro, por nome. Sem motorista, ou
 * sem equipe, nada (o campo some). O vínculo do veículo com a equipe continua no cadastro da equipe.
 */
export interface EquipeResumo { id: string; nome: string; liderId: string | null; membroIds: string[] }

export function equipesDoMotorista(equipes: EquipeResumo[], motoristaId: string | null | undefined): { id: string; nome: string }[] {
  if (!motoristaId) return [];
  return equipes
    .filter((e) => e.liderId === motoristaId || (e.membroIds ?? []).includes(motoristaId))
    .map((e) => ({ id: e.id, nome: e.nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
