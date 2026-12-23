/**
 * Memória de leituras para quem faz o mesmo cálculo muitas vezes numa mesma tela só de leitura (o "A faturar" monta
 * centenas de faturas): cada leitura é feita uma vez por chave e reaproveitada. Sem a memória, lê a cada chamada.
 */
export type MemoLeituras = Map<string, Promise<unknown>>;

export function lembrar<T>(memo: MemoLeituras | undefined, chave: string, ler: () => Promise<T>): Promise<T> {
  if (!memo) return ler();
  if (!memo.has(chave)) memo.set(chave, ler());
  return memo.get(chave) as Promise<T>;
}
