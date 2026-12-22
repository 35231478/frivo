/** O que o Perfil do app mostra além do nome e do cargo (lib/tecnico/perfil-server › vinculosDoPerfil) */
export interface VinculosDoPerfil {
  /** As equipes ativas do colaborador (líder ou membro), em ordem de nome */
  equipes: string[];
  /** O veículo dele; null = nenhum; ausente = a empresa não usa o módulo Veículos (a linha some) */
  veiculo?: { placa: string; modelo: string } | null;
}

/** "Equipe Norte" ou "Equipe Norte, Equipe Sul"; sem equipe, null */
export const textoEquipes = (equipes: readonly string[]): string | null => (equipes.length ? equipes.join(", ") : null);
