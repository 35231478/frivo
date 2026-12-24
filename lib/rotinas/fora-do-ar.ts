/**
 * O serviço de fora (PlugNotas, Asaas) sem resposta no meio de uma rotina. Cada pedido espera até 20 segundos: com 50 na
 * lista, a rodada passava do tempo da função, era cortada e levava junto o que vinha depois dela (os efeitos das notas
 * já autorizadas, o aviso do fim do teste). Depois de três seguidos sem resposta, a rodada para de perguntar e segue
 * para o resto; o que faltou fica para a próxima.
 */
export const SEM_RESPOSTA_SEGUIDAS = 3;

export function contadorDeQueda(limite = SEM_RESPOSTA_SEGUIDAS) {
  let seguidas = 0;
  return {
    respondeu: () => { seguidas = 0; },
    /** Só a falha do serviço (5xx, sem resposta) conta: a recusa de um pedido é resposta */
    falhou: (e: unknown) => { const s = (e as { status?: unknown } | null)?.status; seguidas = typeof s === "number" && s >= 500 ? seguidas + 1 : 0; },
    foraDoAr: () => seguidas >= limite,
  };
}
