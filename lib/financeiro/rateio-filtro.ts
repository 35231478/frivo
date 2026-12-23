/**
 * Filtro por categoria e centro de custo com rateio, igual em Contas a receber, Contas a pagar, Extrato e Visão de
 * competência: a conta aparece por QUALQUER linha do rateio, não só pela maior (a que a conta guarda nos campos dela).
 */
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCategorias } from "@/lib/financeiro/rateio";

export interface ClassificacaoRateio { categorias: string[]; centros: string[] }
export interface LinhaDeRateio { categoriaId: string; centros: readonly { centroCustoId: string }[] }

export const classificacaoDoRateio = (linhas: readonly LinhaDeRateio[]): ClassificacaoRateio | undefined =>
  linhas.length ? { categorias: linhas.map((l) => l.categoriaId), centros: linhas.flatMap((l) => l.centros.map((c) => c.centroCustoId)) } : undefined;

export function passaClassificacao(
  l: { categoriaId?: string | null; centroCustoId?: string | null; rateio?: ClassificacaoRateio }, f: { categoria?: string; centro?: string },
): boolean {
  if (f.categoria && l.categoriaId !== f.categoria && !l.rateio?.categorias.includes(f.categoria)) return false;
  return !f.centro || l.centroCustoId === f.centro || !!l.rateio?.centros.includes(f.centro);
}

type Classificada = { categoriaId?: string | null; categoria?: string | null; centroCustoId?: string | null; rateio?: ClassificacaoRateio };
const semRepetir = (ids: readonly string[]) => [...new Set(ids)];

/** A categoria da linha nos arquivos e no imprimir: com rateio, todas ("Material, Escritório"), não só a maior */
export function categoriasDaLinha(l: Classificada, categorias: readonly CategoriaFinanceiraOpcao[]): string {
  const ids = semRepetir(l.rateio?.categorias ?? []);
  if (ids.length < 2) return categoriaDaConta(l, categorias)?.nome ?? "";
  return ids.map((id) => categorias.find((c) => c.id === id)?.nome).filter(Boolean).join(", ");
}
/** O centro de custo da linha, pela mesma regra */
export function centrosDaLinha(l: Classificada, nome: (id: string) => string | undefined): string {
  const ids = semRepetir(l.rateio?.centros ?? []);
  return (ids.length ? ids : l.centroCustoId ? [l.centroCustoId] : []).map((id) => nome(id) ?? "").filter(Boolean).join(", ");
}
/** A etiqueta "2 categorias" da lista, como em Contas a pagar (null = uma só: vale a etiqueta da categoria) */
export function etiquetaDoRateio(l: Classificada): string | null {
  const n = semRepetir(l.rateio?.categorias ?? []).length;
  return n > 1 ? rotuloCategorias(n) : null;
}
