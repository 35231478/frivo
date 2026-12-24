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

/** Folga dos percentuais: com 4 casas cada um, três de 33,3333 % somam 99,9999 % e são a conta inteira */
const FOLGA_PERCENTUAL = 0.005;

/**
 * O % digitado na linha `i`, com o valor que ele dá. Quando os percentuais somam 100 %, a soma fecha com o total: cada
 * linha arredonda sozinha (50 % e 50 % de R$ 300,01 = 150,01 + 150,01), e os centavos que sobram ou faltam vão para a
 * primeira linha, como a tela promete. Fora dos 100 %, a diferença é da pessoa e fica à vista.
 */
export function comPercentual<T extends { valor: number; percentual: number }>(itens: readonly T[], i: number, percentual: number, total: number): T[] {
  const novos = itens.map((x, k) => (k === i ? { ...x, percentual, valor: valorDoPercentual(percentual, total) } : x));
  if (Math.abs(novos.reduce((s, x) => s + Number(x.percentual), 0) - 100) > FOLGA_PERCENTUAL) return novos;
  const sobra = cent(total) - novos.reduce((s, x) => s + cent(x.valor), 0);
  const primeira = novos.findIndex((x) => cent(x.valor) > 0);
  if (!sobra || Math.abs(sobra) > novos.length || primeira < 0 || cent(novos[primeira].valor) + sobra <= 0) return novos;
  return novos.map((x, k) => (k === primeira ? { ...x, valor: reais(cent(x.valor) + sobra) } : x));
}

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

/** BigInt sem literal (o alvo do TypeScript é anterior ao ES2020) */
const ZERO = BigInt(0), UM = BigInt(1);

/**
 * Valores divididos entre parcelas (em reais): a linha `k` é a parcela `k`, a coluna `i` é o valor `i`. Cada parcela
 * soma o valor dela, e cada coluna soma o valor de origem, no centavo. A sobra de centavos de cada parcela vai para o
 * valor que está mais atrás da proporção até ali (no empate, o primeiro), em vez de ir sempre para o primeiro: assim
 * os centavos não se acumulam numa coluna só ao longo das parcelas.
 */
export function repartirEntreParcelas(valores: readonly number[], parcelas: readonly number[]): number[][] {
  const orig = valores.map((v) => BigInt(cent(v)));
  const total = orig.reduce((s, v) => s + v, ZERO);
  if (total <= ZERO) return parcelas.map((p) => reajustarValores(valores.map(() => 0), p));
  const deficit = orig.map(() => ZERO);
  const piso = (a: bigint, b: bigint) => (a >= ZERO ? a / b : -((-a + b - UM) / b));
  return parcelas.map((p) => {
    const v = BigInt(cent(p));
    const quer = orig.map((o, i) => o * v + deficit[i]);
    const aloc = quer.map((q) => { const f = piso(q, total); return f > ZERO ? f : ZERO; });
    let sobra = v - aloc.reduce((s, a) => s + a, ZERO);
    const resto = (i: number) => quer[i] - aloc[i] * total;
    const ordem = quer.map((_, i) => i).sort((a, b) => (resto(b) > resto(a) ? 1 : resto(b) < resto(a) ? -1 : a - b));
    for (let j = 0; sobra > ZERO; j = (j + 1) % ordem.length) { aloc[ordem[j]] += UM; sobra -= UM; }
    for (let j = ordem.length - 1; sobra < ZERO; j = (j - 1 + ordem.length) % ordem.length) {
      if (aloc[ordem[j]] > ZERO) { aloc[ordem[j]] -= UM; sobra += UM; }
    }
    aloc.forEach((a, i) => { deficit[i] = quer[i] - a * total; });
    return aloc.map((a) => reais(Number(a)));
  });
}

/**
 * O rateio de cada parcela de um parcelado: as linhas (e os centros de cada linha) divididos pelos valores das parcelas
 * com repartirEntreParcelas. Cada parcela fecha com o valor dela, e a soma das parcelas, por categoria e por centro,
 * fecha com o rateio do lançamento (R$ 1.000 em 7x com 333,33 / 333,33 / 333,34 continua 333,33 / 333,33 / 333,34).
 */
export function rateioPorParcela(linhas: readonly LinhaRateio[], parcelas: readonly number[]): LinhaRateio[][] {
  if (!linhas.length) return parcelas.map(() => []);
  const m = repartirEntreParcelas(linhas.map((l) => l.valor), parcelas);
  const centros = linhas.map((l, i) => (l.centros?.length ? repartirEntreParcelas(l.centros.map((c) => c.valor), m.map((linha) => linha[i])) : null));
  return parcelas.map((p, k) => linhas.map((l, i) => ({
    categoriaId: l.categoriaId, valor: m[k][i], percentual: percentualDoValor(m[k][i], p),
    centros: (l.centros ?? []).map((c, j) => ({ centroCustoId: c.centroCustoId, valor: centros[i]![k][j], percentual: percentualDoValor(centros[i]![k][j], m[k][i]) })),
  })));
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

/**
 * O rateio de uma despesa no valor que ela tem agora: os juros e o desconto do pagamento mudam o total da conta, e as
 * linhas gravadas (do valor lançado) vão junto na proporção, para a soma fechar na tela e no Editar. Os nomes ficam.
 */
export function rateioNoValor<T extends LinhaRateio>(linhas: readonly T[], valor: number): T[] {
  if (!linhas.length || !(cent(valor) > 0) || cent(somaValores(linhas)) === cent(valor)) return [...linhas];
  return distribuirRateio(linhas, valor).map((l, i) => ({
    ...linhas[i], valor: l.valor, percentual: l.percentual, centros: l.centros.map((c, k) => ({ ...linhas[i].centros[k], valor: c.valor, percentual: c.percentual })),
  }));
}

/** O que a lista e a gaveta mostram de cada linha: os nomes (e a cor da categoria) junto dos ids */
export interface LinhaRateioView extends LinhaRateio {
  categoriaNome: string | null;
  categoriaCor?: string | null;
  centros: (CentroRateio & { nome: string | null })[];
}

/** O rateio guardado na regra: só os %, da linha sobre o valor e do centro sobre a linha */
export const rateioEmPercentual = (linhas: readonly LinhaRateio[]) => linhas.map((l) => ({
  categoriaId: l.categoriaId, percentual: l.percentual,
  centros: l.centros.map((c) => ({ centroCustoId: c.centroCustoId, percentual: c.percentual })),
}));

/* ───────────────────────── Trocar uma categoria por outra (Alterar e excluir categoria) ───────────────────────── */

const juntarCentros = (a: readonly CentroRateio[], b: readonly CentroRateio[]): CentroRateio[] => {
  const m = new Map<string, CentroRateio>();
  for (const c of [...a, ...b]) {
    const x = m.get(c.centroCustoId);
    m.set(c.centroCustoId, x ? { ...x, valor: reais(cent(x.valor ?? 0) + cent(c.valor ?? 0)), percentual: 0 } : { ...c });
  }
  return [...m.values()];
};

/**
 * O rateio com a categoria `de` trocada por `para`. Se `para` já está no rateio, as duas linhas viram uma, com os
 * valores e os centros somados. Null = não dá para juntar sem perder a divisão por centro: só uma das duas linhas tem
 * centro, ou a conta ficaria com uma categoria só e vários centros (o rateio precisa de duas categorias).
 */
export function trocarCategoriaNoRateio(linhas: readonly LinhaRateio[], de: string, para: string): LinhaRateio[] | null {
  const velha = linhas.find((l) => l.categoriaId === de);
  if (!velha) return linhas.map((l) => ({ ...l }));
  const nova = linhas.find((l) => l.categoriaId === para);
  if (!nova) return linhas.map((l) => (l === velha ? { ...l, categoriaId: para } : { ...l }));
  const cv = velha.centros ?? [], cn = nova.centros ?? [];
  if (!cv.length !== !cn.length) return null;
  const valor = reais(cent(velha.valor ?? 0) + cent(nova.valor ?? 0));
  const percentual = Math.round((Number(velha.percentual) + Number(nova.percentual)) * 10_000) / 10_000;
  // Regra que se repete guarda só o %: o peso de cada centro é o % da linha dele vezes o % dela
  const peso = (l: LinhaRateio, c: CentroRateio) => (cent(valor) > 0 ? cent(c.valor) : Number(l.percentual) * Number(c.percentual));
  const pesos = new Map<string, number>();
  for (const l of [velha, nova]) for (const c of l.centros ?? []) pesos.set(c.centroCustoId, (pesos.get(c.centroCustoId) ?? 0) + peso(l, c));
  const total = [...pesos.values()].reduce((s, v) => s + v, 0);
  const centros = juntarCentros(cv, cn).map((c) => ({ ...c, percentual: total > 0 ? Math.round(((pesos.get(c.centroCustoId) ?? 0) * 1_000_000) / total) / 10_000 : 0 }));
  const junta: LinhaRateio = { categoriaId: para, valor, percentual, centros };
  const r = linhas.filter((l) => l !== velha).map((l) => (l === nova ? junta : { ...l }));
  return r.length < MIN_LINHAS_RATEIO && centros.length > 1 ? null : r;
}
