/**
 * O relógio do aparelho, acertado pela hora do servidor.
 *
 * Dia inteiro simulado (2ª rodada da varredura, 22/12): o celular com o relógio adiantado 3h17 carimbava a foto
 * tirada às 13:46 com "17:03" (a marca d'água vai para o relatório do cliente) e o Concluir mostrava "13:38–17:04 ·
 * 3h26" num serviço de 9 minutos. O servidor já gravava as horas certas; o que o aparelho MOSTRA e CARIMBA usava o
 * relógio dele.
 *
 * Cada resposta do servidor traz a hora dele (cabeçalho Date, padrão do HTTP). A diferença para o relógio do aparelho
 * fica guardada (vale também sem sinal e depois de fechar o app). Diferença pequena (atraso da rede, o Date só tem
 * segundos) não conta. Nada aqui muda o que o servidor grava.
 */

const CHAVE = "frivo:tecnico:desvio-relogio";
/** Abaixo disso a diferença é ruído (rede, arredondamento do cabeçalho Date): o relógio do aparelho vale */
export const DESVIO_MINIMO_MS = 2 * 60_000;

let desvio: number | null = null;

function lerGuardado(): number {
  try {
    const v = Number(globalThis.localStorage?.getItem(CHAVE));
    return Number.isFinite(v) ? v : 0;
  } catch { return 0; }
}

/** Quanto o servidor está à frente do aparelho, em ms (negativo = o aparelho está adiantado). 0 = acertado */
export function desvioDoRelogio(): number {
  if (desvio === null) desvio = lerGuardado();
  return desvio;
}

/**
 * Anota a hora do servidor que veio numa resposta (`dataHttp`: o cabeçalho Date) contra a hora do aparelho em que a
 * resposta chegou. Cabeçalho ausente ou inválido: nada muda.
 */
export function registrarHoraDoServidor(dataHttp: string | null | undefined, recebidoEm: number = Date.now()): void {
  if (!dataHttp) return;
  const servidor = Date.parse(dataHttp);
  if (!Number.isFinite(servidor) || !Number.isFinite(recebidoEm)) return;
  const d = servidor - recebidoEm;
  const novo = Math.abs(d) < DESVIO_MINIMO_MS ? 0 : d;
  desvio = novo;
  try { globalThis.localStorage?.setItem(CHAVE, String(novo)); } catch { /* sem armazenamento: vale só nesta sessão */ }
}

/** A hora de agora pelo relógio acertado (o do aparelho quando não há diferença conhecida) */
export const agoraAcertado = (): Date => new Date(Date.now() + desvioDoRelogio());

/** O mesmo, em ms: é dele que saem "hoje" no app, o dia futuro, o prazo e há quanto tempo a OS está em andamento */
export const agoraAcertadoMs = (): number => Date.now() + desvioDoRelogio();

/** Um horário carimbado pelo aparelho (ms), pelo relógio acertado */
export const acertarMs = (ms: number): number => ms + desvioDoRelogio();

/**
 * A hora do toque guardado na fila, para a tela. A fila guarda a do aparelho (o servidor a compara com a hora do envio,
 * do mesmo relógio: horarioDoToque) e aqui ela sai acertada, no mesmo relógio do que o servidor já gravou.
 */
export function horaDoToque(op: { em?: string | null; criadoEm: string }): string {
  const iso = op.em ?? op.criadoEm;
  const d = desvioDoRelogio();
  const t = d ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t + d).toISOString() : iso;
}

/** Só para testes: esquece a diferença guardada */
export function esquecerDesvio(): void {
  desvio = null;
  try { globalThis.localStorage?.removeItem(CHAVE); } catch { /* nada */ }
}
