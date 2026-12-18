/**
 * SEG-05 (varredura de segurança 18/12): o que o service worker guardou de uma sessão sai do aparelho quando
 * ela acaba. Os caches de páginas e de APIs (frivo-paginas, frivo-api, frivo-tecnico, frivo-imagens e os do
 * next-pwa: pages, start-url, apis...) têm dados da empresa, do cliente e fotos; num computador ou celular
 * compartilhado, quem usasse o aparelho depois do Sair abria tudo sem rede e sem login.
 *
 * Ficam só os caches de arquivos do sistema (JS, CSS, fontes e o precache do build): iguais para qualquer
 * pessoa e necessários para o app abrir rápido. As gravações do técnico ainda não enviadas NÃO estão aqui
 * (ficam no IndexedDB, um banco por usuário, e sobem na próxima entrada): limpar estes caches não perde nada.
 */
const SO_ARQUIVOS_DO_SISTEMA: readonly string[] = [
  "frivo-assets",
  "next-static-js-assets",
  "static-js-assets",
  "static-style-assets",
  "static-font-assets",
];

/** Os caches que podem ter dados de quem estava conectado (todos, menos os de arquivos do sistema) */
export function cachesDaSessao(nomes: readonly string[]): string[] {
  return nomes.filter((n) => !SO_ARQUIVOS_DO_SISTEMA.includes(n) && !n.startsWith("workbox-precache"));
}

/** Apaga os caches da sessão; devolve os nomes apagados. Sem Cache Storage (navegador antigo, http), não faz nada. */
export async function limparCachesDaSessao(
  armazem: Pick<CacheStorage, "keys" | "delete"> | undefined = typeof caches === "undefined" ? undefined : caches,
): Promise<string[]> {
  if (!armazem) return [];
  const apagar = cachesDaSessao(await armazem.keys());
  await Promise.all(apagar.map((n) => armazem.delete(n)));
  return apagar;
}
