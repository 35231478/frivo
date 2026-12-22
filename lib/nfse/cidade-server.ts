import { consultarCidade } from "@/lib/nfse/plugnotas";
import type { CidadeEmissor } from "@/lib/nfse/cidade";
import type { Ambiente } from "@/lib/nfse/regras";

/** Os dados de cada cidade mudam pouco: guarda 6 h por servidor (só os dados públicos da cidade, nada da empresa) */
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { em: number; cidade: CidadeEmissor | null }>();

/** O que a prefeitura pede, do emissor (só leitura), com o cache. null = o emissor não atende a cidade */
export async function cidadeDoEmissor(ambiente: Ambiente, codigo: string, agora = Date.now()): Promise<CidadeEmissor | null> {
  const chave = `${ambiente}:${codigo}`;
  const guardado = cache.get(chave);
  if (guardado && agora - guardado.em < CACHE_MS) return guardado.cidade;
  const cidade = (await consultarCidade(ambiente, codigo)) as CidadeEmissor | null;
  cache.set(chave, { em: agora, cidade });
  return cidade;
}

/** Testes: esquece o que foi guardado */
export function limparCacheCidades() { cache.clear(); }
