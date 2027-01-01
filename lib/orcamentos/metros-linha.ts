/**
 * METROS DE LINHA no orçamento e na OS (ESTOQUE-CONTAGEM, parte 3) — REGRA PURA (tela, servidor e testes).
 *
 * O KIT ganha, opcionalmente, o COMPRIMENTO PADRÃO (o que ele já cobre, ex.: 3 m) e o VALOR DO METRO ADICIONAL (ex.:
 * R$ 150,00). Cada item do kit pode ACOMPANHAR OS METROS — então a quantidade dele no kit é POR METRO (tubo: 1 m por
 * metro; isolamento em barra de 2 m: 0,5 barra por metro) — e ARREDONDAR PARA CIMA em unidade inteira (3 m = 1,5 → 2
 * barras; 5 m = 2,5 → 3 barras). Os outros itens (suporte, buchas) não mudam com os metros.
 *
 * Na linha do serviço aparece um campo único "Metros de linha" (padrão = o comprimento do kit). Ao mudar:
 *  - os itens que acompanham se recalculam (o padrão e a quantidade deles), sem somar pelo preço de venda;
 *  - o serviço soma (metros a mais × valor do metro adicional). Metros a menos não abatem (decisão de produto);
 *  - item ALTERADO À MÃO depois disso não é sobrescrito ao mudar os metros: o padrão dele acompanha, a quantidade fica,
 *    e a diferença soma pela regra de sempre ((quantidade − padrão) × venda). "Voltar ao padrão" desfaz.
 * Itens fora do kit seguem como sempre. O cliente continua vendo só a lista, sem valores.
 *
 * QUANTIDADE DO SERVIÇO: a composição é o que UMA unidade do serviço usa. A linha guarda esse valor em cada material
 * (`quantidadePorUnidade`), e o padrão é ele × a quantidade da linha (5 m de um serviço que usa 1 m = 5 m). Material sem
 * esse valor não multiplica: o avulso (a quantidade digitada já é a da linha) e o gravado antes desta regra.
 */

export interface ItemDoKitComMetros { quantidade: unknown; escalaComprimento?: boolean | null; arredondaCima?: boolean | null }
export interface KitComMetros { comprimentoPadrao?: unknown; valorMetroAdicional?: unknown }

/** Um material da linha com o que os metros precisam */
export interface MaterialComMetros {
  quantidade: number;
  quantidadePadrao: number;
  escalaComprimento?: boolean | null;
  arredondaCima?: boolean | null;
  /** Quanto por metro (na unidade do estoque): a quantidade do kit × quantos kits */
  quantidadePorMetro?: number | null;
  alteradoMao?: boolean | null;
  /** Quanto UMA unidade do serviço usa, no comprimento padrão; vazio = não acompanha a quantidade do serviço */
  quantidadePorUnidade?: number | null;
}

export interface MetrosDaLinha { metrosLinha?: unknown; metrosPadrao?: unknown; valorMetroAdicional?: unknown }

const num = (v: unknown) => { const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v); return Number.isFinite(n) ? n : NaN; };
const arred = (n: number, casas: number) => Math.round(n * 10 ** casas) / 10 ** casas;
const round2 = (n: number) => arred(n, 2);

/** O comprimento padrão do kit (> 0) ou null (kit sem metros) */
export function comprimentoDoKit(k: KitComMetros | null | undefined): number | null {
  const c = num(k?.comprimentoPadrao);
  return c > 0 ? c : null;
}

/** A quantidade do item nos metros: por metro × metros; arredondando para cima em inteiro se o item pede */
export function quantidadeNosMetros(porMetro: number, metros: number, arredondaCima?: boolean | null): number {
  const q = arred(porMetro * metros, 6);
  return arredondaCima ? Math.ceil(q - 1e-9) : arred(q, 3);
}

/**
 * A quantidade de um item do kit na composição (vezes = quantos kits): item que acompanha os metros, num kit com
 * comprimento, vale "por metro × comprimento" (arredondado se pede); os outros, quantidade × vezes como sempre.
 */
export function quantidadeDoItemNoKit(it: ItemDoKitComMetros, kit: KitComMetros | null | undefined, vezes = 1): { quantidade: number; porMetro: number | null } {
  const c = comprimentoDoKit(kit);
  const q = num(it.quantidade);
  if (!it.escalaComprimento || c == null) return { quantidade: arred((Number.isFinite(q) ? q : 0) * vezes, 3), porMetro: null };
  const porMetro = arred((Number.isFinite(q) ? q : 0) * vezes, 6);
  return { quantidade: quantidadeNosMetros(porMetro, c, it.arredondaCima), porMetro };
}

/** Linha com metros? (o kit deu o comprimento padrão) */
export function temMetros(l: MetrosDaLinha | null | undefined): boolean {
  return num(l?.metrosPadrao) > 0;
}

/** Os metros que valem na linha (o digitado; vazio = o padrão) */
export function metrosDaLinha(l: MetrosDaLinha): number {
  const m = num(l.metrosLinha);
  return m >= 0 ? m : num(l.metrosPadrao);
}

/** O que os metros somam no serviço: (metros − padrão) × valor do metro adicional; a menos, nada */
export function ajusteDosMetros(l: MetrosDaLinha | null | undefined): number {
  if (!l || !temMetros(l)) return 0;
  const valor = num(l.valorMetroAdicional);
  if (!(valor > 0)) return 0;
  return round2(Math.max(0, metrosDaLinha(l) - num(l.metrosPadrao)) * valor);
}

/**
 * Refaz os materiais da linha pela quantidade do serviço e pelos metros: o padrão de cada um passa a ser o de uma unidade
 * (nos metros da linha, se acompanha) × a quantidade do serviço. A quantidade vai junto, menos a que foi mudada à mão
 * (fica a digitada; "não usado" continua zero). Quantidade do serviço vazia ou zero (campo em digitação): nada muda.
 */
export function materiaisDaLinha<T extends MaterialComMetros>(ms: readonly T[], l: MetrosDaLinha & { quantidade: unknown }): T[] {
  const vezes = num(l.quantidade);
  if (!(vezes > 0)) return [...ms];
  return refazer(ms, vezes, temMetros(l) ? metrosDaLinha(l) : null);
}

/** Só os metros, numa unidade do serviço */
export const aplicarMetros = <T extends MaterialComMetros>(ms: readonly T[], metros: number): T[] => refazer(ms, 1, metros);

function refazer<T extends MaterialComMetros>(ms: readonly T[], vezes: number, metros: number | null): T[] {
  return ms.map((m) => {
    const porMetro = m.escalaComprimento && m.quantidadePorMetro != null && metros != null && Number.isFinite(metros) && metros >= 0;
    if (!porMetro && m.quantidadePorUnidade == null) return m;
    const deUma = porMetro ? quantidadeNosMetros(Number(m.quantidadePorMetro), metros, m.arredondaCima) : Number(m.quantidadePorUnidade);
    const padrao = arred(arred(deUma * (m.quantidadePorUnidade == null ? 1 : vezes), 6), 3);
    const aMao = m.escalaComprimento ? !!m.alteradoMao : arred(m.quantidade, 3) !== arred(m.quantidadePadrao, 3);
    return aMao ? { ...m, quantidadePadrao: padrao } : { ...m, quantidadePadrao: padrao, quantidade: padrao };
  });
}

/** A pessoa mudou a quantidade de um material: se ele acompanha os metros, fica "alterado à mão" (se diferente do padrão) */
export function marcarAlteracao<T extends MaterialComMetros>(m: T, quantidade: number): T {
  if (!m.escalaComprimento) return { ...m, quantidade };
  return { ...m, quantidade, alteradoMao: arred(quantidade, 3) !== arred(m.quantidadePadrao, 3) };
}

/** "Voltar ao padrão": a quantidade volta à dos metros e o item volta a acompanhar */
export function voltarAoPadrao<T extends MaterialComMetros>(m: T): T {
  return { ...m, quantidade: m.quantidadePadrao, alteradoMao: false };
}

/** Os metros da linha a partir dos kits da composição: o PRIMEIRO kit com comprimento manda (padrão e valor do metro) */
export function metrosDosKits(kits: readonly KitComMetros[]): { metrosPadrao: number; valorMetroAdicional: number } | null {
  for (const k of kits) {
    const c = comprimentoDoKit(k);
    if (c != null) { const v = num(k.valorMetroAdicional); return { metrosPadrao: c, valorMetroAdicional: v > 0 ? round2(v) : 0 }; }
  }
  return null;
}

/** Conferência do kit: item que acompanha os metros pede o comprimento; valores ≥ 0 (arredondar sem acompanhar é ignorado ao gravar) */
export function erroDosMetrosDoKit(kit: KitComMetros, itens: readonly ItemDoKitComMetros[]): string | null {
  const temC = kit.comprimentoPadrao !== null && kit.comprimentoPadrao !== undefined && kit.comprimentoPadrao !== "";
  const temV = kit.valorMetroAdicional !== null && kit.valorMetroAdicional !== undefined && kit.valorMetroAdicional !== "";
  if (temC && !(num(kit.comprimentoPadrao) > 0 && num(kit.comprimentoPadrao) < 100_000)) return "O comprimento padrão precisa ser maior que zero.";
  if (temV && !(num(kit.valorMetroAdicional) >= 0)) return "O valor do metro adicional não pode ser negativo. Informe zero ou mais.";
  if (temV && !temC) return "Informe o comprimento padrão do kit (o valor do metro adicional depende dele).";
  if (!temC && itens.some((i) => i.escalaComprimento)) return "Informe o comprimento padrão do kit para os itens que acompanham os metros.";
  return null;
}

/** As colunas de metros da LINHA para gravar (orçamento e OS): sem kit com comprimento, todas vazias */
export function camposMetrosParaGravar(l: MetrosDaLinha) {
  if (!temMetros(l)) return { metrosLinha: null, metrosPadrao: null, valorMetroAdicional: null };
  const v = num(l.valorMetroAdicional);
  return { metrosLinha: round2(metrosDaLinha(l)), metrosPadrao: round2(num(l.metrosPadrao)), valorMetroAdicional: v > 0 ? round2(v) : 0 };
}

/** As colunas de metros e da quantidade por unidade do MATERIAL para gravar (orçamento e OS) */
export function camposMetrosDoMaterial(m: Partial<MaterialComMetros>) {
  const escala = !!m.escalaComprimento && m.quantidadePorMetro != null;
  return {
    escalaComprimento: escala, arredondaCima: escala && !!m.arredondaCima,
    quantidadePorMetro: escala ? arred(Number(m.quantidadePorMetro), 6) : null, alteradoMao: escala && !!m.alteradoMao,
    quantidadePorUnidade: m.quantidadePorUnidade == null ? null : arred(Number(m.quantidadePorUnidade), 6),
  };
}

const nOuNulo = (v: unknown) => (v == null ? null : Number(v));
/** A linha gravada → a tela (Decimal → número; sem metros, nada) */
export function metrosParaTela(l: { metrosLinha?: unknown; metrosPadrao?: unknown; valorMetroAdicional?: unknown }) {
  return l.metrosPadrao == null ? {} : { metrosLinha: nOuNulo(l.metrosLinha), metrosPadrao: nOuNulo(l.metrosPadrao), valorMetroAdicional: nOuNulo(l.valorMetroAdicional) };
}
/** O material gravado → a tela */
export function metrosDoMaterialParaTela(m: { escalaComprimento?: boolean | null; arredondaCima?: boolean | null; quantidadePorMetro?: unknown; alteradoMao?: boolean | null; quantidadePorUnidade?: unknown }) {
  return {
    ...(m.escalaComprimento && { escalaComprimento: true, arredondaCima: !!m.arredondaCima, quantidadePorMetro: nOuNulo(m.quantidadePorMetro), alteradoMao: !!m.alteradoMao }),
    ...(m.quantidadePorUnidade != null && { quantidadePorUnidade: Number(m.quantidadePorUnidade) }),
  };
}
