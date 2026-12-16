/**
 * RATEIO (docs/contas-receber/proposta.md, 1.6; docs/contas-pagar/componente-comum.md, item 6): a conta dividida entre
 * categorias, e o valor de cada categoria dividido entre centros de custo. Regras puras, sem Prisma e sem nada de
 * receita: a tela (components/financeiro/lancamento/bloco-rateio.tsx) e o servidor usam as MESMAS para conferir, e o
 * contas a pagar usa estas quando ganhar rateio.
 *
 *  - valor e % andam juntos: o % é sempre do valor da conta (na linha) ou do valor da linha (no centro);
 *  - a soma fecha em centavos. Ao dividir de novo (parcelas, valor novo), os centavos que sobram vão para a PRIMEIRA
 *    linha, a mesma regra das parcelas (lib/financeiro/parcelas.ts › reajustarValores);
 *  - categoria não repete; são no mínimo duas linhas (com uma só, não é rateio: a chave desliga);
 *  - a conta com rateio guarda a categoria e o centro da MAIOR linha (no empate, a primeira): principalDoRateio.
 */
import { reajustarValores } from "@/lib/financeiro/parcelas";

export const MIN_LINHAS_RATEIO = 2;
export const MAX_LINHAS_RATEIO = 50;
export const MAX_CENTROS_RATEIO = 50;

/** O valor de uma linha dividido por centro de custo: centro, valor e % do valor da linha */
export interface CentroRateio { centroCustoId: string; valor: number; percentual: number }

/** Uma linha do rateio: categoria, valor, % do valor da conta e os centros (nenhum, um ou vários) */
export interface LinhaRateio { categoriaId: string; valor: number; percentual: number; centros: CentroRateio[] }

const cent = (v: number) => Math.round(Number(v) * 100);
const reais = (c: number) => c / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** % de `valor` sobre `total`, com 4 casas (o que o banco guarda): 1.200 de 1.850 = 64,8649 */
export function percentualDoValor(valor: number, total: number): number {
  const t = cent(total);
  if (!(t > 0)) return 0;
  return Math.round((cent(valor) * 1_000_000) / t) / 10_000;
}

/** Valor de `percentual` % sobre `total`, arredondado no centavo: 35,14 % de 1.850 = 650,09 */
export const valorDoPercentual = (percentual: number, total: number): number => reais(Math.round((cent(total) * Number(percentual)) / 100));

/** Soma de valores (em reais, sem erro de ponto flutuante) */
export const somaValores = (xs: readonly { valor: number }[]) => reais(xs.reduce((s, x) => s + cent(x.valor), 0));

/** "2 categorias": a etiqueta da lista no lugar do nome da categoria */
export const rotuloCategorias = (n: number) => `${n} ${n === 1 ? "categoria" : "categorias"}`;

/** "3 centros" (a linha do rateio com o valor dividido entre centros) */
export const rotuloCentros = (n: number) => `${n} ${n === 1 ? "centro" : "centros"}`;

/** A conta tem rateio de verdade (duas linhas ou mais) */
export const temRateio = (linhas: readonly unknown[] | null | undefined): boolean => (linhas?.length ?? 0) >= MIN_LINHAS_RATEIO;

/** O rateio não vale: o motivo (em português, para a tela e para o 400 do servidor) ou null */
export function motivoRateioInvalido(total: number, linhas: readonly LinhaRateio[]): string | null {
  if (linhas.length < MIN_LINHAS_RATEIO) return `O rateio precisa de pelo menos ${MIN_LINHAS_RATEIO} categorias. Com uma só, desligue o rateio.`;
  if (linhas.length > MAX_LINHAS_RATEIO) return `O rateio vai até ${MAX_LINHAS_RATEIO} categorias.`;
  const vistas = new Set<string>();
  for (const [i, l] of linhas.entries()) {
    const n = i + 1;
    if (!l.categoriaId) return `Escolha a categoria da linha ${n} do rateio.`;
    if (vistas.has(l.categoriaId)) return `A categoria da linha ${n} já está no rateio: cada categoria entra uma vez.`;
    vistas.add(l.categoriaId);
    if (!(cent(l.valor) > 0)) return `A linha ${n} do rateio precisa ter valor maior que zero.`;
    const centros = motivoCentrosInvalidos(l.valor, l.centros ?? [], ` da linha ${n}`);
    if (centros) return centros;
  }
  const soma = somaValores(linhas);
  if (cent(soma) !== cent(total)) return `O rateio soma ${brl(soma)}: tem que ser igual ao valor da conta (${brl(total)}).`;
  return null;
}

/**
 * O rateio de centro de custo de uma linha não vale: centro vazio ou repetido, valor ≤ 0 ou soma diferente do valor da
 * linha. Sem centro nenhum vale (a linha fica sem centro). `onde`: " da linha 2" na mensagem do rateio inteiro.
 */
export function motivoCentrosInvalidos(valorLinha: number, centros: readonly CentroRateio[], onde = ""): string | null {
  if (centros.length > MAX_CENTROS_RATEIO) return `O rateio${onde} vai até ${MAX_CENTROS_RATEIO} centros de custo.`;
  const vistos = new Set<string>();
  for (const c of centros) {
    if (!c.centroCustoId) return `Escolha o centro de custo${onde}.`;
    if (vistos.has(c.centroCustoId)) return `O centro de custo${onde} se repete.`;
    vistos.add(c.centroCustoId);
    if (!(cent(c.valor) > 0)) return `Cada centro de custo${onde} precisa ter valor maior que zero.`;
  }
  if (centros.length && cent(somaValores(centros)) !== cent(valorLinha))
    return `Os centros de custo${onde} somam ${brl(somaValores(centros))}: têm que somar o valor da linha (${brl(valorLinha)}).`;
  return null;
}

/** Recalcula os % pelos valores (da linha sobre o total; do centro sobre a linha). É o que se grava. */
export function normalizarRateio(linhas: readonly LinhaRateio[], total: number): LinhaRateio[] {
  return linhas.map((l) => ({
    categoriaId: l.categoriaId, valor: reais(cent(l.valor)), percentual: percentualDoValor(l.valor, total),
    centros: (l.centros ?? []).map((c) => ({ centroCustoId: c.centroCustoId, valor: reais(cent(c.valor)), percentual: percentualDoValor(c.valor, l.valor) })),
  }));
}

/** Os centros da linha divididos de novo pelo valor dela, na proporção de antes (centavos na primeira) */
export function ajustarCentros(linha: LinhaRateio): LinhaRateio {
  const centros = linha.centros ?? [];
  if (!centros.length) return { ...linha, centros: [] };
  const novos = reajustarValores(centros.map((c) => c.valor), linha.valor);
  return { ...linha, centros: centros.map((c, k) => ({ ...c, valor: novos[k], percentual: percentualDoValor(novos[k], linha.valor) })) };
}

/**
 * O rateio levado para outro total, na proporção de cada linha (e de cada centro dentro da linha): a parcela recebe o
 * rateio da conta pelo valor dela, e o valor novo da conta redistribui o rateio. Os centavos que sobram vão para a
 * primeira linha (e para o primeiro centro), como nas parcelas: R$ 333,34 com 60 % / 40 % = 200,01 + 133,33.
 */
export function distribuirRateio(linhas: readonly LinhaRateio[], novoTotal: number): LinhaRateio[] {
  if (!linhas.length) return [];
  const novos = reajustarValores(linhas.map((l) => l.valor), novoTotal);
  return linhas.map((l, k) => ajustarCentros({
    categoriaId: l.categoriaId, valor: novos[k], percentual: percentualDoValor(novos[k], novoTotal), centros: (l.centros ?? []).map((c) => ({ ...c })),
  }));
}

/**
 * A categoria e o centro que a conta guarda nos campos de sempre (as telas e exportações que leem um só): os da MAIOR
 * linha; no empate, a primeira. O centro é o maior da linha (no empate, o primeiro); linha sem centro, nenhum.
 */
export function principalDoRateio(linhas: readonly LinhaRateio[]): { categoriaId: string | null; centroCustoId: string | null } {
  const maior = <T extends { valor: number }>(xs: readonly T[]) => xs.reduce<T | null>((m, x) => (!m || cent(x.valor) > cent(m.valor) ? x : m), null);
  const l = maior(linhas);
  if (!l) return { categoriaId: null, centroCustoId: null };
  return { categoriaId: l.categoriaId || null, centroCustoId: maior(l.centros ?? [])?.centroCustoId ?? null };
}

/** O centro da linha quando ela tem um só (o seletor da linha); vários ou nenhum: null */
export const centroUnico = (l: LinhaRateio): string | null => (l.centros?.length === 1 ? l.centros[0].centroCustoId : null);

/** A linha com um centro só (todo o valor dela), ou sem centro */
export const comCentroUnico = (l: LinhaRateio, centroCustoId: string | null): LinhaRateio => ({
  ...l, centros: centroCustoId ? [{ centroCustoId, valor: l.valor, percentual: 100 }] : [],
});

/** Linha em branco (o "+ Adicionar categoria") */
export const linhaVazia = (): LinhaRateio => ({ categoriaId: "", valor: 0, percentual: 0, centros: [] });

/**
 * Ligar o rateio: a categoria e o centro que já estavam escolhidos viram a primeira linha, com o valor todo; a segunda
 * linha vem em branco, para a pessoa dividir.
 */
export function rateioInicial(total: number, categoriaId: string | null, centroCustoId: string | null): LinhaRateio[] {
  const valor = cent(total) > 0 ? reais(cent(total)) : 0;
  const primeira = comCentroUnico({ categoriaId: categoriaId ?? "", valor, percentual: valor ? 100 : 0, centros: [] }, centroCustoId);
  return [primeira, linhaVazia()];
}

/** O rateio como a pessoa deixou e o valor da conta naquela hora (a base para acompanhar o valor novo) */
export interface BaseRateio { linhas: LinhaRateio[]; total: number }

/**
 * As linhas que a tela mostra: o rateio que fechava com o valor de antes acompanha o valor novo da conta, na proporção
 * (sempre a partir da base, então digitar o valor aos poucos não perde centavos). Rateio que não fechava fica como está.
 */
export function rateioNoTotal(base: BaseRateio, total: number): LinhaRateio[] {
  const fechava = cent(base.total) > 0 && cent(somaValores(base.linhas)) === cent(base.total);
  return fechava && cent(total) > 0 && cent(total) !== cent(base.total) ? distribuirRateio(base.linhas, total) : base.linhas;
}

/** O que a lista e a gaveta mostram de cada linha: os nomes (e a cor da categoria) junto dos ids */
export interface LinhaRateioView extends LinhaRateio {
  categoriaNome: string | null;
  categoriaCor?: string | null;
  centros: (CentroRateio & { nome: string | null })[];
}
