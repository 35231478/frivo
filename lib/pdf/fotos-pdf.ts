/**
 * FOTOS DENTRO DOS PDFs (teste de campo 05/12, PR R1): um jeito só. Cada foto é reduzida no servidor com
 * `reduzirFotoPdf` (lib/arquivos/foto-reduzir: lado maior 600 px, qualidade ~60, ~14 KB, orientação do celular
 * aplicada, sem metadados) antes de entrar no PDF, em paralelo com limite (99 fotos de celular não estouram a memória da função).
 * A foto que não abre fica de fora e é contada por quem chamou; nunca derruba o PDF.
 */
import { decodificarDataUrl } from "@/lib/anexos-server";
import { reduzirFotoPdf } from "@/lib/arquivos/foto-reduzir";
import { divisaoJusta } from "@/lib/relatorio-os/fotos";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/** Quantas fotos são lidas e reduzidas ao mesmo tempo (o sharp já usa as threads dele por foto) */
export const CONCORRENCIA_FOTOS = 4;

/** `fn` em cada item, no máximo `limite` ao mesmo tempo. O resultado sai na ordem dos itens. */
export async function emParalelo<T, R>(itens: readonly T[], limite: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const saida = new Array<R>(itens.length);
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      saida[i] = await fn(itens[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limite, itens.length)) }, trabalhador));
  return saida;
}

/** Os bytes de uma foto em data URL (o formato do relatório). Outro formato (link externo) não abre: null */
export const bytesDeDataUrl = (url: string | null | undefined): Uint8Array | null => (url ? decodificarDataUrl(url) : null);

export type LerBytesFoto<T> = (x: T) => Promise<Uint8Array | null> | Uint8Array | null;

/** Cada foto reduzida para o PDF (JPEG), na ordem; null = não abriu (leitura falhou ou o formato não abre aqui) */
export async function reduzirParaPdf<T>(itens: readonly T[], ler: LerBytesFoto<T>, limite = CONCORRENCIA_FOTOS): Promise<(Uint8Array | null)[]> {
  return emParalelo(itens, limite, async (x) => {
    let bytes: Uint8Array | null;
    try { bytes = await ler(x); } catch { return null; }
    return bytes?.length ? reduzirFotoPdf(bytes) : null;
  });
}

/**
 * As fotos que entram no PDF: divisão justa (lib/relatorio-os/fotos) no teto de QUANTIDADE e, quando dado, no teto
 * de BYTES das fotos já reduzidas (`tamanho`): diminui a quantidade até caber. `foraDoPdf` conta o que ficou de fora.
 */
export function escolherNoTeto<T extends FotoRelatorio>(grupos: T[][], tamanho: (f: T) => number, maxFotos: number, maxBytes?: number): { grupos: T[][]; foraDoPdf: number } {
  const total = grupos.reduce((s, g) => s + g.length, 0);
  const bytesDe = (gs: T[][]) => gs.reduce((s, g) => g.reduce((t, f) => t + tamanho(f), s), 0);
  let maximo = Math.min(maxFotos, total);
  let escolha = divisaoJusta(grupos, maximo) as { grupos: T[][]; foraDoPdf: number };
  for (let b = bytesDe(escolha.grupos); maxBytes != null && maximo > 0 && b > maxBytes; b = bytesDe(escolha.grupos)) {
    maximo = Math.min(maximo - 1, Math.floor((maximo * maxBytes) / b));
    escolha = divisaoJusta(grupos, maximo) as { grupos: T[][]; foraDoPdf: number };
  }
  return escolha;
}
