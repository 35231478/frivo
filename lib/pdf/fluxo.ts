/**
 * O corpo de um arquivo na resposta. A resposta comum para em ~4,5 MB na hospedagem; em fluxo, não: o pacote grande do
 * contador, da documentação e da admissão sai inteiro em vez de dar erro.
 */

/** Até aqui os bytes vão na resposta comum (o mesmo limite de lib/arquivos/servidor) */
const LIMITE_RESPOSTA = 4 * 1024 * 1024;
const PEDACO_FLUXO = 256 * 1024;

/** Os bytes em fluxo, em pedaços */
export function fluxoDeBytes(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i >= bytes.length) return c.close();
      c.enqueue(bytes.subarray(i, i + PEDACO_FLUXO));
      i += PEDACO_FLUXO;
    },
  });
}

export const corpoDoArquivo = (bytes: Uint8Array): BodyInit =>
  bytes.length <= LIMITE_RESPOSTA ? Buffer.from(bytes) : fluxoDeBytes(bytes);

/** O CSV (e qualquer texto) da exportação: a lista de vários anos passa do limite da resposta comum e baixava com erro */
export const corpoDoTexto = (texto: string): BodyInit => corpoDoArquivo(Buffer.from(texto, "utf8"));
