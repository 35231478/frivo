/**
 * Filtro por categoria e centro de custo com rateio, igual em Contas a receber, Contas a pagar, Extrato e Visão de
 * competência: a conta aparece por QUALQUER linha do rateio, não só pela maior (a que a conta guarda nos campos dela).
 */
export interface ClassificacaoRateio { categorias: string[]; centros: string[] }
export interface LinhaDeRateio { categoriaId: string; centros: { centroCustoId: string }[] }

export const classificacaoDoRateio = (linhas: readonly LinhaDeRateio[]): ClassificacaoRateio | undefined =>
  linhas.length ? { categorias: linhas.map((l) => l.categoriaId), centros: linhas.flatMap((l) => l.centros.map((c) => c.centroCustoId)) } : undefined;

export function passaClassificacao(
  l: { categoriaId?: string | null; centroCustoId?: string | null; rateio?: ClassificacaoRateio }, f: { categoria?: string; centro?: string },
): boolean {
  if (f.categoria && l.categoriaId !== f.categoria && !l.rateio?.categorias.includes(f.categoria)) return false;
  return !f.centro || l.centroCustoId === f.centro || !!l.rateio?.centros.includes(f.centro);
}
