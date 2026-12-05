/**
 * ARQUIVOS FORA DO BANCO — a implementação do armazenamento com o Vercel Blob PRIVADO (@vercel/blob).
 * Só lib/arquivos/armazenamento.ts importa este arquivo, e só quando a variável BLOB_READ_WRITE_TOKEN existe.
 * O SDK lê o token da variável de ambiente sozinho: nada aqui o lê, guarda ou registra.
 */
import { del, get, issueSignedToken, presignUrl, put } from "@vercel/blob";
import type { Armazenamento } from "@/lib/arquivos/armazenamento";

async function bytesDoFluxo(fluxo: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  const leitor = fluxo.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (value) partes.push(value);
  }
  return new Uint8Array(Buffer.concat(partes));
}

async function lerFluxo(chave: string): Promise<ReadableStream<Uint8Array> | null> {
  try {
    const r = await get(chave, { access: "private" });
    if (!r || !("stream" in r) || !r.stream) return null;
    return r.stream as ReadableStream<Uint8Array>;
  } catch (e) {
    if (e instanceof Error && /not.?found/i.test(e.name + e.message)) return null;
    throw e;
  }
}

export const vercelBlob: Armazenamento = {
  async gravar(chave, bytes, mime, op) {
    await put(chave, Buffer.from(bytes), {
      access: "private", contentType: mime || "application/octet-stream",
      // A chave já é única e não adivinhável: nada de sufixo, e nunca sobrescrever
      addRandomSuffix: false, allowOverwrite: false,
      ...(op?.cacheSegundos ? { cacheControlMaxAge: op.cacheSegundos } : {}),
    });
  },
  async ler(chave) {
    const fluxo = await lerFluxo(chave);
    return fluxo ? bytesDoFluxo(fluxo) : null;
  },
  lerFluxo,
  async enderecoAssinado(chave, validoAteMs) {
    // A delegação vale só para ESTA chave e só para leitura, e expira junto com o endereço
    const token = await issueSignedToken({ pathname: chave, operations: ["get"], validUntil: validoAteMs });
    const { presignedUrl } = await presignUrl(token, { operation: "get", pathname: chave, access: "private", validUntil: validoAteMs });
    return presignedUrl;
  },
  async apagar(chave) {
    await del(chave);
  },
};
