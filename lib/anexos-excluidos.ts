/** ANEXOS EXCLUÍDOS (puro): de onde o anexo saiu e o que a tela mostra. O servidor é lib/anexos-excluidos-server.ts */
export const ORIGENS_ANEXO = ["CLIENTE", "FORNECEDOR", "UNIDADE", "CONTRATO", "ORCAMENTO", "OS", "CONTA_PAGAR", "CONTA_RECEBER", "PEDIDO_COMPRA"] as const;
export type OrigemAnexo = (typeof ORIGENS_ANEXO)[number];
export interface AnexoExcluidoTela { id: string; nome: string; tipo: string; tamanho: number; excluidoEm: string; excluidoPor: string | null }
