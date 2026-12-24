/** Os locais do contrato que mudam no meio da vigência (regras puras: a rota e a aba dos planos usam as mesmas). */

const ate5 = (nomes: string[]) => (nomes.length <= 5 ? nomes.join(", ") : `${nomes.slice(0, 5).join(", ")} e mais ${nomes.length - 5}`);

/** A linha do Histórico: "Locais: saiu Loja 05; entrou Loja 13" */
export function textoDosLocais(saiu: string[], entrou: string[]): string {
  const partes = [
    saiu.length ? `${saiu.length === 1 ? "saiu" : "saíram"} ${ate5(saiu)}` : null,
    entrou.length ? `${entrou.length === 1 ? "entrou" : "entraram"} ${ate5(entrou)}` : null,
  ].filter(Boolean);
  return `Locais: ${partes.join("; ")}`;
}

/**
 * Os planos em dia de um local que não está mais no contrato: eles não param sozinhos e continuam gerando OS. O plano já
 * vencido não gera nada. Contrato sem local marcado cobre o cliente todo: nenhum plano fica de fora. Datas "AAAA-MM-DD".
 */
export function planosForaDoContrato<T extends { unidadeId: string | null; dataExpiracao: string }>(planos: readonly T[], locaisDoContrato: readonly string[], hoje: string): T[] {
  if (!locaisDoContrato.length) return [];
  return planos.filter((p) => p.unidadeId && !locaisDoContrato.includes(p.unidadeId) && p.dataExpiracao >= hoje);
}

/**
 * O contrato segue em vigor e a manutenção parou: os locais em que o último plano já venceu (o contrato renovado sem
 * renovar os planos). `desde` = o primeiro vencimento. null = nada parado. Datas "AAAA-MM-DD".
 */
export function visitasParadas(
  planos: readonly { unidadeId: string | null; dataExpiracao: string }[], c: { status: string; dataFim: string | null; locais: readonly string[] }, hoje: string,
): { locais: number; desde: string } | null {
  if (c.status !== "ATIVO" || (c.dataFim && c.dataFim < hoje)) return null;
  const ultimo = new Map<string, string>();
  for (const p of planos) {
    if (!p.unidadeId || (c.locais.length && !c.locais.includes(p.unidadeId))) continue;
    if (p.dataExpiracao > (ultimo.get(p.unidadeId) ?? "")) ultimo.set(p.unidadeId, p.dataExpiracao);
  }
  const vencidos = [...ultimo.values()].filter((d) => d < hoje).sort();
  return vencidos.length ? { locais: vencidos.length, desde: vencidos[0] } : null;
}
