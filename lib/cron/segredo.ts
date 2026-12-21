import { createHash, timingSafeEqual } from "node:crypto";

/**
 * SEG-31 (varredura de segurança 18/12): o `Authorization: Bearer <CRON_SECRET>` das rotinas agendadas era comparado
 * com `===`, que para no primeiro caractere diferente (o tempo da resposta ensina o segredo aos poucos). Aqui a
 * comparação é em tempo constante: os dois lados viram o hash de mesmo tamanho e passam pelo `timingSafeEqual`.
 * Sem segredo configurado ou sem o cabeçalho, nega (a rotina fica desligada, como antes).
 */
export function segredoDoCronConfere(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret || !authorization) return false;
  const recebido = createHash("sha256").update(authorization).digest();
  const esperado = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(recebido, esperado);
}
