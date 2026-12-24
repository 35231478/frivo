/** O próximo vencimento do contrato, como a lista e o contrato aberto o mostram (a regra está em proximo-vencimento-server) */
export interface VencimentosDoContrato {
  /** A cobrança em aberto que vence primeiro de hoje em diante ("2027-01-10"); null = nenhuma */
  proximo: { id: string; data: string; valor: number } | null;
  /** As que já venceram e não foram recebidas, com a data da mais antiga */
  vencidas: { quantidade: number; desde: string | null; valor: number } | null;
}
export const SEM_VENCIMENTOS: VencimentosDoContrato = { proximo: null, vencidas: null };

/** "1 vencida" / "3 vencidas" */
export const textoVencidas = (n: number) => (n === 1 ? "1 vencida" : `${n} vencidas`);
