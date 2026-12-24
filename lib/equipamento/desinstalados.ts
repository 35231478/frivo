/**
 * EQUIPAMENTO DESINSTALADO (24/12): a OS de desinstalação terminava e o equipamento seguia ativo, no PMOC e nas listas do
 * local. A OS passa a oferecer ao escritório o Inativar, num toque. Nada muda sozinho: a regra daqui só decide se a
 * sugestão aparece.
 *
 * O serviço se reconhece pelo modelo do relatório escolhido no tipo de OS; sem escolha, pelo nome do tipo (a mesma regra
 * do relatório de desinstalação).
 */
export interface EquipamentoDesinstalado {
  equipamentoId: string;
  equipamento: string;
  /** As OS futuras dos planos de onde ele sai ("9 OS futuras do PMOC Matriz"); null = nenhuma */
  futuras: string | null;
}

export function ehDesinstalacao(tipoOs: { nome?: string | null; modeloRelatorio?: string | null } | null | undefined): boolean {
  if (tipoOs?.modeloRelatorio) return tipoOs.modeloRelatorio === "DESINSTALACAO";
  return /\bdesinstala/.test((tipoOs?.nome ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
}
