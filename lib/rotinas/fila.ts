/** A fila das rotinas que mandam muita mensagem (ver ./partes): poucas juntas, e nenhuma nova depois do prazo */

/** Mensagens da mesma empresa ao mesmo tempo: poucas, porque o provedor limita o ritmo por conta */
export const ENVIOS_JUNTOS = 2;
/** Empresas ao mesmo tempo: uma grande não segura as outras */
export const EMPRESAS_JUNTAS = 4;

/** Anda pela lista com até `juntos` de cada vez. Passou do prazo, não começa mais nenhum: devolve quantos faltaram */
export async function emFila<T>(itens: readonly T[], juntos: number, fn: (item: T) => Promise<unknown>, prazo = Infinity): Promise<number> {
  let proximo = 0;
  const andar = async () => { while (proximo < itens.length && Date.now() < prazo) await fn(itens[proximo++]); };
  await Promise.all(Array.from({ length: Math.min(juntos, itens.length) }, andar));
  return itens.length - proximo;
}
