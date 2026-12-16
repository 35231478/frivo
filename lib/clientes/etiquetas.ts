/**
 * Etiquetas do cliente, como no Field (Geral › Adicionar etiquetas): marcas livres para agrupar e filtrar clientes
 * ("Contrato anual", "Condomínio", "VIP"). Ficam no próprio cliente (`clientes.etiquetas`, texto[]); a lista das
 * etiquetas da empresa é a união das que estão em uso (não há cadastro separado para manter).
 */
export const ETIQUETA_MAX = 40;
export const ETIQUETAS_POR_CLIENTE_MAX = 20;

/** Uma etiqueta como é gravada: espaços aparados e simples, sem quebra de linha, até ETIQUETA_MAX caracteres */
export function normalizarEtiqueta(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, ETIQUETA_MAX) : "";
}

/**
 * A lista que o cliente vai gravar: sem vazias, sem repetidas (maiúsculas e minúsculas contam como a mesma; vale a
 * primeira grafia), na ordem em que vieram, até ETIQUETAS_POR_CLIENTE_MAX. Não é lista? Erro.
 */
export function lerEtiquetas(v: unknown): { ok: true; etiquetas: string[] } | { ok: false; erro: string } {
  if (!Array.isArray(v)) return { ok: false, erro: "Envie a lista de etiquetas." };
  const vistas = new Set<string>();
  const etiquetas: string[] = [];
  for (const item of v) {
    const e = normalizarEtiqueta(item);
    const chave = e.toLocaleLowerCase("pt-BR");
    if (!e || vistas.has(chave)) continue;
    vistas.add(chave);
    etiquetas.push(e);
  }
  if (etiquetas.length > ETIQUETAS_POR_CLIENTE_MAX) return { ok: false, erro: `Até ${ETIQUETAS_POR_CLIENTE_MAX} etiquetas por cliente.` };
  return { ok: true, etiquetas };
}

/** As etiquetas da empresa (para sugerir e filtrar): sem repetidas, em ordem alfabética */
export function etiquetasDaEmpresa(listas: readonly (readonly string[] | null | undefined)[]): string[] {
  const porChave = new Map<string, string>();
  for (const l of listas) for (const e of l ?? []) {
    const chave = e.toLocaleLowerCase("pt-BR");
    if (e && !porChave.has(chave)) porChave.set(chave, e);
  }
  return [...porChave.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
