/**
 * Cada serviço com a sua retenção, na mesma fatura. A fatura tem uma alíquota de cada imposto (`ret*Aliquota`) para tudo
 * o que ela cobra: com ISS de 5%, 3% e 2% retidos, os três iam a 5% na conta a receber, e a nota (que segue o serviço)
 * saía com 5%, 3% e 2%. Com só parte dos serviços retendo, a retenção sumia da fatura e continuava na nota.
 *
 * Como fica gravado, sem coluna nova:
 *  - imposto igual em todos os serviços: a alíquota na fatura, como sempre;
 *  - imposto diferente (ou em parte dos serviços): a fatura fica sem a alíquota dele e cada item guarda a sua
 *    (`medicao_itens.aliquota_*`). O INSS não tem coluna no item: a fatura guarda a alíquota, e os serviços que retêm
 *    são os que fecham o total;
 *  - `valorRetencoes` é sempre a soma do que é retido: é ela que diz qual dos dois casos vale (os itens antigos guardam
 *    a alíquota do cadastro mesmo sem retenção, e neles o total é o da fatura).
 * Puro.
 */
import { ratearDesconto } from "@/lib/nfse/nota";
import {
  calcularRetencoes, camposDaMedicao, RETENCAO_NO_SERVICO, RETENCOES, retencoesDaMedicao,
  type CampoRetencao, type ChaveRetencao, type Detalhamento, type LinhaRetencao, type Retencoes, type RetencoesDoServico,
} from "@/lib/financeiro/retencoes";

/** Imposto → coluna do item da fatura (o INSS não tem) */
export const COLUNA_DO_ITEM = { iss: "aliquotaISS", ir: "aliquotaIR", pis: "aliquotaPIS", cofins: "aliquotaCOFINS", csll: "aliquotaCSLL" } as const;
export type ColunasDoItem = Partial<Record<(typeof COLUNA_DO_ITEM)[keyof typeof COLUNA_DO_ITEM], number | null>>;
/** Select do Prisma com o que o item precisa para a leitura */
export const SELECT_ITEM_RETENCAO = { tipo: true, valorTotal: true, aliquotaISS: true, aliquotaIR: true, aliquotaPIS: true, aliquotaCOFINS: true, aliquotaCSLL: true, servico: { select: { retInss: true } } } as const;

const centavos = (v: number) => Math.round(v * 100);
const soma = (vs: readonly number[]) => vs.reduce((s, v) => s + v, 0);
const imposto = (baseCentavos: number, aliquota: number) => Math.round((baseCentavos * aliquota) / 100);

interface ItemComValor { tipo?: string | null; valorTotal: unknown }
interface FaturaComItens { valorTotal: unknown; valorLiquido: unknown; itens: readonly ItemComValor[] }

/** A base de cada item, em centavos: o serviço com a parte dele no desconto (como na nota); produto = 0 */
function basesEmCentavos(m: FaturaComItens): number[] {
  const valores = m.itens.map((i) => Number(i.valorTotal));
  const descontos = ratearDesconto(valores, Number(m.valorTotal) - Number(m.valorLiquido));
  return m.itens.map((i, k) => ((i.tipo ?? "SERVICO") === "SERVICO" && valores[k] > 0 ? Math.max(centavos(valores[k]) - centavos(descontos[k]), 0) : 0));
}

/** Uma linha do detalhamento: os itens de mesma alíquota (e, no ISS, da mesma nota) somados, e a parte de cada item */
function linhaPorItem(chave: ChaveRetencao, bases: readonly number[], aliquotas: readonly (number | null)[], notas?: readonly string[]): LinhaRetencao | null {
  const grupos = new Map<string, number[]>();
  aliquotas.forEach((a, i) => { if (a != null && bases[i] > 0) { const g = `${a}|${notas?.[i] ?? ""}`; grupos.set(g, [...(grupos.get(g) ?? []), i]); } });
  if (!grupos.size) return null;
  const porItem = bases.map((_, i) => ({ aliquota: aliquotas[i] != null && bases[i] > 0 ? aliquotas[i] : null, valor: 0 }));
  let total = 0;
  for (const itens of grupos.values()) {
    const valor = imposto(soma(itens.map((i) => bases[i])), aliquotas[itens[0]]!);
    total += valor;
    ratearDesconto(itens.map((i) => bases[i] / 100), valor / 100).forEach((v, k) => { porItem[itens[k]].valor = v; });
  }
  const unicas = [...new Set(porItem.flatMap((p) => (p.aliquota != null ? [p.aliquota] : [])))].sort((a, b) => b - a);
  return { chave, rotulo: RETENCOES.find((d) => d.chave === chave)!.rotulo, aliquota: unicas[0], aliquotas: unicas, valor: total / 100, porItem };
}

const detalhe = (bruto: number, linhas: LinhaRetencao[]): Detalhamento => {
  const total = soma(linhas.map((l) => centavos(l.valor)));
  return { bruto: bruto / 100, linhas, total: total / 100, liquido: (bruto - total) / 100 };
};

/* ───────── Montar a fatura ───────── */
const aliquotaValida = (v: unknown) => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** O que cada linha retém pelo cadastro do serviço ("reter" + alíquota; ISS sem alíquota = a da empresa) */
export function retencaoDeCadaServico(itens: readonly { tipo?: string | null; valorTotal: number; servico?: RetencoesDoServico | null }[], issPadrao: number | null): Retencoes[] {
  return itens.map((i) => Object.fromEntries(RETENCOES.map((d) => {
    const no = RETENCAO_NO_SERVICO[d.chave];
    const retem = (i.tipo ?? "SERVICO") === "SERVICO" && i.valorTotal > 0 && i.servico?.[no.reter] === true;
    return [d.chave, retem ? aliquotaValida(i.servico?.[no.aliquota]) ?? (d.chave === "iss" ? aliquotaValida(issPadrao) : null) : null];
  })) as Retencoes);
}

/** A regra automática da empresa por baixo: onde o serviço não marca IR, PIS, COFINS ou CSLL, vale a da regra */
export const comRegraAutomatica = (porItem: readonly Retencoes[], automatica: Retencoes): Retencoes[] =>
  porItem.map((r) => ({ ...r, ...Object.fromEntries((["ir", "pis", "cofins", "csll"] as const).filter((k) => r[k] == null && automatica[k] != null).map((k) => [k, automatica[k]])) }));

export interface RetencoesMontadas {
  /** As alíquotas da fatura (imposto que muda de um serviço para outro = null; o INSS fica com a dele) */
  campos: Record<CampoRetencao, number | null>;
  total: number;
  /** As colunas de cada item (vazio = a fatura inteira retém igual) */
  itens: ColunasDoItem[];
  /** Cada serviço com a sua retenção */
  mista: boolean;
  detalhe: Detalhamento;
}

/** Fecha as retenções da fatura no centavo. `notas`: a NFS-e de cada item (o ISS é arredondado por nota) */
export function montarRetencoes(m: FaturaComItens, porItem: readonly Retencoes[], notas?: readonly string[]): RetencoesMontadas {
  const bases = basesEmCentavos(m);
  const comBase = bases.flatMap((b, i) => (b > 0 ? [i] : []));
  const cabecalho: Retencoes = {}, linhas: LinhaRetencao[] = [];
  const itens: ColunasDoItem[] = m.itens.map(() => ({}));
  let mista = false;
  for (const { chave } of RETENCOES) {
    const linha = linhaPorItem(chave, bases, porItem.map((r) => r[chave] ?? null), chave === "iss" ? notas : undefined);
    if (!linha) continue;
    const igual = linha.aliquotas!.length === 1 && comBase.every((i) => porItem[i][chave] != null);
    if (igual || chave === "inss") cabecalho[chave] = linha.aliquota;
    if (!igual) {
      mista = true;
      if (chave !== "inss") comBase.forEach((i) => { itens[i][COLUNA_DO_ITEM[chave]] = porItem[i][chave] ?? null; });
    }
    linhas.push(igual ? { chave, rotulo: linha.rotulo, aliquota: linha.aliquota, valor: linha.valor } : linha);
  }
  // A alíquota do cadastro não entra no item de uma fatura mista: ali só fica o que é retido
  if (mista) itens.forEach((it) => { for (const c of Object.values(COLUNA_DO_ITEM)) it[c] ??= null; });
  const d = detalhe(soma(bases), linhas);
  return { campos: camposDaMedicao(cabecalho), total: d.total, itens, mista, detalhe: d };
}

/* ───────── Ler a fatura gravada ───────── */
export type ItemComRetencao = ItemComValor & Partial<Record<keyof ColunasDoItem, unknown>> & { servico?: { retInss?: boolean | null } | null };
export type FaturaComRetencao = Omit<FaturaComItens, "itens"> & { itens: readonly ItemComRetencao[]; valorRetencoes?: unknown } & Partial<Record<CampoRetencao, unknown>>;

/** Os serviços que retêm o INSS, quando não são todos: os marcados no cadastro; senão, o único conjunto que fecha o total */
function quemRetemInss(bases: readonly number[], aliquota: number, alvo: number, marcados: readonly number[], folga: number): number[] | null {
  const fecha = (itens: readonly number[]) => Math.abs(imposto(soma(itens.map((i) => bases[i])), aliquota) - alvo) <= folga;
  const comBase = bases.flatMap((b, i) => (b > 0 ? [i] : []));
  if (fecha(comBase)) return comBase;
  if (marcados.length && fecha(marcados)) return [...marcados];
  if (comBase.length > 12) return null;
  // Dois serviços do mesmo valor (um numa cidade que retém, outro não) dão conjuntos iguais em reais: vale o primeiro
  const valores = (c: readonly number[]) => c.map((i) => bases[i]).sort((x, y) => x - y).join();
  let achado: number[] | null = null;
  for (let m = 1; m < 1 << comBase.length; m++) {
    const c = comBase.filter((_, k) => m & (1 << k));
    if (!fecha(c)) continue;
    if (achado && valores(achado) !== valores(c)) return null;
    achado ??= c;
  }
  return achado;
}

/**
 * As retenções da fatura como ela cobra: uma alíquota para tudo ou, na fatura mista, a de cada serviço (`porItem`). A soma
 * é o `valorRetencoes` gravado; fatura que não fecha com os itens fica como sempre foi, pelas alíquotas dela.
 */
export function detalharRetencoes(m: FaturaComRetencao): Detalhamento {
  const bases = basesEmCentavos(m);
  const daFatura = retencoesDaMedicao(m);
  // Sem produto, a base é o valor da fatura (o desconto maior que os itens não muda nada)
  const base = m.itens.some((i) => i.tipo === "PRODUTO") || !m.itens.length ? soma(bases) : centavos(Number(m.valorLiquido));
  const uniforme = calcularRetencoes(base / 100, daFatura);
  if (m.valorRetencoes == null) return uniforme;
  const alvo = centavos(Number(m.valorRetencoes));
  if (alvo === centavos(uniforme.total) || !(alvo > 0)) return uniforme;
  const comBase = bases.flatMap((b, i) => (b > 0 ? [i] : []));
  // O ISS é arredondado em cada nota: um centavo por nota, no máximo
  const folga = Math.max(comBase.length - 1, 0);
  const acertar = (linhas: LinhaRetencao[]) => {
    const dif = alvo - soma(linhas.map((l) => centavos(l.valor)));
    const k = Math.max(linhas.findIndex((l) => l.chave === "iss"), 0);
    if (!dif || !linhas[k]) return detalhe(base, linhas);
    return detalhe(base, linhas.map((l, i) => (i === k ? { ...l, valor: (centavos(l.valor) + dif) / 100 } : l)));
  };

  const linhas: LinhaRetencao[] = [];
  for (const { chave } of RETENCOES) {
    if (chave === "inss") continue;
    const geral = daFatura[chave];
    const coluna = COLUNA_DO_ITEM[chave];
    const linha = linhaPorItem(chave, bases, m.itens.map((i) => geral ?? aliquotaValida(i[coluna])));
    if (linha) linhas.push(geral != null ? { chave, rotulo: linha.rotulo, aliquota: geral, valor: linha.valor } : linha);
  }
  if (daFatura.inss != null) {
    const alvoInss = alvo - soma(linhas.map((l) => centavos(l.valor)));
    const marcados = comBase.filter((i) => m.itens[i].servico?.retInss === true);
    const quem = alvoInss > 0 ? quemRetemInss(bases, daFatura.inss, alvoInss, marcados, folga) : null;
    const linha = quem && linhaPorItem("inss", bases, bases.map((_, i) => (quem.includes(i) ? daFatura.inss! : null)));
    if (linha) linhas.push(quem.length === comBase.length ? { chave: "inss", rotulo: linha.rotulo, aliquota: daFatura.inss, valor: linha.valor } : linha);
  }
  if (Math.abs(alvo - soma(linhas.map((l) => centavos(l.valor)))) <= folga && linhas.some((l) => l.porItem)) return acertar(linhas);
  // A mesma alíquota em mais de uma nota: só o arredondamento do ISS
  if (Math.abs(alvo - centavos(uniforme.total)) <= folga && daFatura.iss != null) return acertar(uniforme.linhas);
  return uniforme;
}

/** As retenções da fatura inteira, com o líquido que o cliente paga (o valor da fatura, produtos incluídos, menos o retido) */
export function retencoesDaFatura(m: FaturaComRetencao): Detalhamento {
  const d = detalharRetencoes(m);
  const bruto = centavos(Number(m.valorLiquido));
  return { ...d, bruto: bruto / 100, liquido: (bruto - centavos(d.total)) / 100 };
}

/** A fatura retém diferente de um serviço para outro? */
export const ehMista = (d: Pick<Detalhamento, "linhas">) => d.linhas.some((l) => !!l.porItem);
