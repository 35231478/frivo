/**
 * A13 (auditoria 05/12): as buscas das telas do app (Desempenho, Dados de pagamento, QR do equipamento, Minhas comissões)
 * com o MESMO prazo das leituras do motor offline. Sem prazo, uma conexão pendurada (sinal ruim) deixava o "Carregando"
 * rodando minutos, sem erro e sem "Tentar de novo". Passou do prazo: aborta e falha (a tela mostra o erro e o botão).
 */
/** O mesmo das leituras do motor (PRAZO_LEITURA_MS em lib/tecnico/offline/motor; um teste confere) */
export const PRAZO_BUSCA_MS = 30_000;

export class PrazoEsgotado extends Error {
  constructor() { super("Prazo esgotado"); this.name = "PrazoEsgotado"; }
}

/** `fetch` que desiste depois de `prazoMs` (mesmo que a rede não responda ao abort) */
export async function buscarComPrazo(url: string, init: RequestInit = {}, prazoMs = PRAZO_BUSCA_MS, fazer: typeof fetch = fetch): Promise<Response> {
  const controle = typeof AbortController !== "undefined" ? new AbortController() : null;
  let relogio: ReturnType<typeof setTimeout> | null = null;
  const prazo = new Promise<never>((_, falha) => { relogio = setTimeout(() => { controle?.abort(); falha(new PrazoEsgotado()); }, prazoMs); });
  try {
    return await Promise.race([fazer(url, { ...init, ...(controle && { signal: controle.signal }) }), prazo]);
  } finally {
    if (relogio) clearTimeout(relogio);
  }
}
