/**
 * Filtro por categoria e centro de custo com rateio, igual em Contas a receber, Contas a pagar, Extrato e Visão de
 * competência: a conta aparece por QUALQUER linha do rateio, não só pela maior (a que a conta guarda nos campos dela).
 */
import { SEM_CLASSIFICACAO, categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { rotuloCategorias } from "@/lib/financeiro/rateio";

export interface ClassificacaoRateio { categorias: string[]; centros: string[] }
export interface LinhaDeRateio { categoriaId: string; centros: readonly { centroCustoId: string }[] }

export const classificacaoDoRateio = (linhas: readonly LinhaDeRateio[]): ClassificacaoRateio | undefined =>
  linhas.length ? { categorias: linhas.map((l) => l.categoriaId), centros: linhas.flatMap((l) => l.centros.map((c) => c.centroCustoId)) } : undefined;

/** `categoria` e `centro`: um id, ou vários separados por vírgula (qualquer um deles); "sem" = sem categoria ou sem centro */
export function passaClassificacao(
  l: { categoriaId?: string | null; chaveCategoria?: string; centroCustoId?: string | null; rateio?: ClassificacaoRateio }, f: { categoria?: string; centro?: string },
): boolean {
  if (f.categoria) {
    const quer = f.categoria.split(","), propria = l.chaveCategoria ?? l.categoriaId ?? SEM_CLASSIFICACAO;
    if (!quer.includes(propria) && !l.rateio?.categorias.some((c) => quer.includes(c))) return false;
  }
  if (!f.centro) return true;
  const quer = f.centro.split(",");
  // Com rateio, a parte sem centro (a linha do rateio sem centro) quem mede é a parte filtrada da conta
  return quer.includes(l.centroCustoId ?? SEM_CLASSIFICACAO) || !!l.rateio && (quer.includes(SEM_CLASSIFICACAO) || l.rateio.centros.some((c) => quer.includes(c)));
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
