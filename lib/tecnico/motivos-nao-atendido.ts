/**
 * Auditoria de padrão Field, lote 6 (docs/os-field/auditoria/lote6.md): os motivos comuns do "Não atendido" num toque,
 * como os motivos da pausa. O motivo continua obrigatório e o técnico ainda pode digitar ou ditar outro.
 */
export const MOTIVOS_NAO_ATENDIDO = [
  "Cliente ausente",
  "Sem acesso ao equipamento",
  "Equipamento não localizado",
  "Falta de peça/material",
  "Cliente pediu para não fazer",
] as const;

/** P-21: o motivo que o "Marcar como não atendidos" grava em cada equipamento; o técnico troca no próprio equipamento */
export const MOTIVO_MARCADO_AO_CONCLUIR = "Marcado ao concluir a atividade.";
/** O motivo que o cliente lê: o da marcação em lote é do sistema e não explica nada (24/12) */
export const motivoParaOCliente = (m: string | null | undefined) => ((m ?? "").trim() === MOTIVO_MARCADO_AO_CONCLUIR ? "" : (m ?? "").trim());
