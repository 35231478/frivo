/**
 * ARQUIVOS FORA DO BANCO — um armazenamento EM MEMÓRIA, com a mesma interface do Vercel Blob: para os testes (ligar,
 * simular falha em cada passo, conferir endereço assinado e expiração) e para rodar local sem token, se preciso.
 * Nunca é escolhido sozinho: só por `definirArmazenamento(armazenamentoEmMemoria())`.
 */
import type { Armazenamento } from "@/lib/arquivos/armazenamento";

export type Falha = "gravar" | "ler" | "corromper" | "endereco" | "apagar";

export type ArmazenamentoMemoria = Armazenamento & {
  arquivos: Map<string, { bytes: Uint8Array; mime: string; cacheSegundos?: number }>;
  /** Falhas a simular (a próxima chamada daquele passo falha) */
  falhar: Set<Falha>;
  apagadas: string[];
  /** Lê um endereço assinado como o CDN leria: só a chave dele, e só antes de expirar */
  abrirEndereco(url: string, agoraMs?: number): Uint8Array | null;
};

export function armazenamentoEmMemoria(): ArmazenamentoMemoria {
  const arquivos = new Map<string, { bytes: Uint8Array; mime: string; cacheSegundos?: number }>();
  const falhar = new Set<Falha>();
  const apagadas: string[] = [];
  const passo = (f: Falha) => { if (falhar.has(f)) { falhar.delete(f); throw new Error(`Falha simulada: ${f}`); } };
  return {
    arquivos, falhar, apagadas,
    async gravar(chave, bytes, mime, op) {
      passo("gravar");
      if (arquivos.has(chave)) throw new Error("Já existe (nunca sobrescreve).");
      const guardado = new Uint8Array(bytes);
      if (falhar.has("corromper")) { falhar.delete("corromper"); guardado[0] = guardado[0] ^ 0xff; }
      arquivos.set(chave, { bytes: guardado, mime, cacheSegundos: op?.cacheSegundos });
    },
    async ler(chave) {
      passo("ler");
      return arquivos.get(chave)?.bytes ?? null;
    },
    async lerFluxo(chave) {
      passo("ler");
      const b = arquivos.get(chave)?.bytes;
      if (!b) return null;
      return new ReadableStream<Uint8Array>({ start(c) { c.enqueue(b); c.close(); } });
    },
    async enderecoAssinado(chave, validoAteMs) {
      passo("endereco");
      return `https://armazenamento.teste/${encodeURI(chave)}?validoAte=${validoAteMs}&assinatura=teste`;
    },
    async apagar(chave) {
      passo("apagar");
      arquivos.delete(chave);
      apagadas.push(chave);
    },
    abrirEndereco(url, agoraMs = Date.now()) {
      const u = new URL(url);
      if (Number(u.searchParams.get("validoAte")) < agoraMs) return null;
      return arquivos.get(decodeURI(u.pathname.slice(1)))?.bytes ?? null;
    },
  };
}
