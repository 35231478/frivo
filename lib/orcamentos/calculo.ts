/**
 * Orçamento — o CÁLCULO, puro e único (tela, servidor, documento e testes usam este mesmo):
 *  - item: o total manda. Editar o unitário recalcula o total (unitário × qtd); editar o total
 *    recalcula o unitário (total ÷ qtd, em centavos). O total digitado é guardado como veio — o
 *    unitário exibido é o arredondado (ex.: R$ 100,00 em 3 un. = 33,33 cada, total 100,00).
 *  - grupo: subtotal → desconto do grupo (R$ ou %, nunca maior que o subtotal) → total do grupo;
 *  - ISS: sobre os SERVIÇOS já com o desconto deles, somado ao total;
 *  - documento do CLIENTE: o ISS vem EMBUTIDO nos preços dos serviços (sem linha própria) e as
 *    contas fecham ao centavo.
 */

import { round2 } from "@/lib/arredondar";

export type TipoDesconto = "VALOR" | "PERCENTUAL";

/** Centavos com o meio centavo para cima: 0,5 × 4,27 = 2,135 vale 2,14 (a conta é a de lib/arredondar) */
export { round2 };
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * A quantidade da linha como o banco guarda (2 casas). Arredondar ANTES da conta: 0,333 × 10,01 somava 3,33 no total e o
 * documento, que lê 0,33 do banco, mostrava 3,30.
 */
export const quantidadeDaLinha = (v: number) => (Number.isFinite(v) ? round2(v) : v);

export interface ItemCalculo { quantidade: unknown; valorUnitario: unknown; valorTotal?: unknown }

/** Total que vale para o item: unitário × qtd arredondado. */
export const totalDoUnitario = (quantidade: unknown, valorUnitario: unknown) => round2(num(quantidade) * num(valorUnitario));

/** Unitário a partir do total digitado (em centavos). Quantidade zero: não dá para dividir → 0. */
export const unitarioDoTotal = (valorTotal: unknown, quantidade: unknown) => {
  const q = num(quantidade);
  return q > 0 ? round2(num(valorTotal) / q) : 0;
};

/**
 * O total informado bate com unitário × qtd (dentro do arredondamento do unitário em centavos)?
 * Ex.: 3 × 33,33 = 99,99 aceita total 100,00 (o unitário real é 33,333…).
 */
export function totalCoerente(quantidade: unknown, valorUnitario: unknown, valorTotal: unknown): boolean {
  const q = num(quantidade);
  return Math.abs(num(valorTotal) - q * num(valorUnitario)) <= 0.005 * q + 0.005;
}

/** O total do item: o informado (quando coerente com o unitário) ou unitário × qtd. */
export function totalDoItem(it: ItemCalculo): number {
  if (it.valorTotal !== undefined && it.valorTotal !== null && it.valorTotal !== "" && totalCoerente(it.quantidade, it.valorUnitario, it.valorTotal)) {
    return round2(num(it.valorTotal));
  }
  return totalDoUnitario(it.quantidade, it.valorUnitario);
}

/** O unitário do documento: o digitado, quando ele dá o total da linha; senão, o que sai do total (0,5 × 87,33 = 43,67 continua 87,33, e não 87,34). */
const unitarioDoItem = (it: ItemCalculo, total: number) =>
  Math.abs(totalDoUnitario(it.quantidade, it.valorUnitario) - total) < 0.005 ? round2(num(it.valorUnitario)) : unitarioDoTotal(total, it.quantidade);

/** O desconto em R$: % do subtotal ou o valor, nunca negativo nem maior que o subtotal. */
export function valorDesconto(subtotal: number, valor: unknown, tipo: TipoDesconto): number {
  const v = Math.max(0, num(valor));
  const bruto = tipo === "PERCENTUAL" ? subtotal * (Math.min(v, 100) / 100) : v;
  return round2(Math.min(bruto, subtotal));
}

export interface EntradaCalculo {
  servicos: ItemCalculo[];
  produtos: ItemCalculo[];
  descontoServicos?: unknown;
  tipoDescontoServicos?: TipoDesconto;
  descontoProdutos?: unknown;
  tipoDescontoProdutos?: TipoDesconto;
  /** Alíquota de ISS em % (ex.: 5 = 5%) */
  issAliquota?: unknown;
  /** Parte 18c: as despesas (deslocamento, estadia...). Somam no total como vieram: sem desconto e sem ISS */
  despesas?: ItemCalculo[];
}

export interface TotaisOrcamento {
  subtotalServicos: number;
  descontoServicos: number;
  /** Serviços depois do desconto: a base do ISS */
  servicosLiquidos: number;
  issAliquota: number;
  valorIss: number;
  /** Serviços líquidos + ISS */
  totalServicos: number;
  subtotalProdutos: number;
  descontoProdutos: number;
  totalProdutos: number;
  /** Soma dos dois descontos (R$) */
  descontoTotal: number;
  /** Parte 18c: soma das despesas */
  totalDespesas: number;
  totalGeral: number;
}

export function calcularOrcamento(e: EntradaCalculo): TotaisOrcamento {
  const subtotalServicos = round2(e.servicos.reduce((s, it) => s + totalDoItem(it), 0));
  const subtotalProdutos = round2(e.produtos.reduce((s, it) => s + totalDoItem(it), 0));
  const descontoServicos = valorDesconto(subtotalServicos, e.descontoServicos, e.tipoDescontoServicos ?? "VALOR");
  const descontoProdutos = valorDesconto(subtotalProdutos, e.descontoProdutos, e.tipoDescontoProdutos ?? "VALOR");
  const servicosLiquidos = round2(subtotalServicos - descontoServicos);
  const issAliquota = Math.min(100, Math.max(0, num(e.issAliquota)));
  const valorIss = round2(servicosLiquidos * issAliquota / 100);
  const totalServicos = round2(servicosLiquidos + valorIss);
  const totalProdutos = round2(subtotalProdutos - descontoProdutos);
  const totalDespesas = round2((e.despesas ?? []).reduce((s, it) => s + totalDoItem(it), 0));
  return {
    subtotalServicos, descontoServicos, servicosLiquidos, issAliquota, valorIss, totalServicos,
    subtotalProdutos, descontoProdutos, totalProdutos,
    descontoTotal: round2(descontoServicos + descontoProdutos),
    totalDespesas,
    totalGeral: round2(totalServicos + totalProdutos + totalDespesas),
  };
}

/**
 * Reparte `alvo` (em centavos) entre as partes, proporcional aos pesos, sem perder centavo:
 * o que sobra do arredondamento vai para as maiores frações (método do maior resto).
 */
export function repartir(alvo: number, pesos: number[]): number[] {
  const alvoC = Math.round(alvo * 100);
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (!pesos.length) return [];
  if (soma <= 0) {
    // Sem peso: tudo no primeiro (não deveria acontecer com subtotal > 0)
    return pesos.map((_, i) => (i === 0 ? alvoC / 100 : 0));
  }
  const brutos = pesos.map((p) => (alvoC * p) / soma);
  const base = brutos.map(Math.floor);
  let resto = alvoC - base.reduce((s, b) => s + b, 0);
  const ordem = brutos.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of ordem) {
    if (resto <= 0) break;
    base[i] += 1;
    resto -= 1;
  }
  return base.map((c) => c / 100);
}

/**
 * Reparte `alvo` entre as partes, proporcional aos pesos: cada uma no seu centavo e a diferença do arredondamento inteira
 * na maior. É a regra do preço aprovado na cobrança (lib/faturamento/fatura): a OS e a fatura direta do orçamento dão as
 * mesmas linhas.
 */
export function repartirNoMaior(alvo: number, pesos: number[]): number[] {
  const alvoC = Math.round(alvo * 100);
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (!pesos.length) return [];
  const maior = pesos.reduce((m, p, i) => (p > pesos[m] ? i : m), 0);
  const partes = pesos.map((p) => (soma > 0 ? Math.round((alvoC * p) / soma) : 0));
  partes[maior] += alvoC - partes.reduce((s, c) => s + c, 0);
  // Muitas linhas de centavos: a diferença não cabe na maior sem deixá-la negativa
  if (partes[maior] < 0) return repartir(alvo, pesos);
  return partes.map((c) => c / 100);
}

/** A linha como está gravada na fatura (o total aprovado pode diferir de quantidade × unitário por centavos) */
export interface LinhaGravada { quantidade: number; valorUnitario: number; valorTotal: number }
/** O total da linha da fatura: o gravado enquanto a quantidade e o unitário são os mesmos; mudou um deles, a conta nova */
export function totalDaLinhaDaFatura(it: { quantidade: number; valorUnitario: number; gravada?: LinhaGravada | null }): number {
  const g = it.gravada;
  const igual = !!g && round2(Number(it.quantidade)) === round2(g.quantidade) && round2(Number(it.valorUnitario)) === round2(g.valorUnitario);
  return igual ? g.valorTotal : totalDoUnitario(it.quantidade, it.valorUnitario);
}

export interface ItemCliente { quantidade: number; valorUnitario: number; valorTotal: number }
export interface VersaoCliente {
  servicos: ItemCliente[];
  subtotalServicos: number;
  descontoServicos: number;
  totalServicos: number;
  produtos: ItemCliente[];
  subtotalProdutos: number;
  descontoProdutos: number;
  totalProdutos: number;
  /** Parte 18c: as despesas como foram lançadas (sem imposto embutido) e a soma delas */
  despesas: ItemCliente[];
  totalDespesas: number;
  totalGeral: number;
  /**
   * O que falta para as linhas fecharem com o total quando nenhuma linha pode levar o centavo (R$): 3 × 199,40 = 598,20
   * num total de 598,19 dá −0,01. O documento mostra numa linha própria; 0 = as linhas já fecham.
   */
  arredondamentoServicos: number;
  /** Havia ISS para embutir (o documento mostra a nota discreta "valores com impostos inclusos") */
  impostosInclusos: boolean;
  /** O desconto dos serviços como aparece: o de cada pavimento, na ordem recebida, e o da venda por último. A soma é `descontoServicos` */
  partesDoDesconto: number[];
}

/** Uma parte do desconto dos serviços: `valor` em R$, antes do imposto; `tipo` e `percentual`, como foi digitado */
export interface ParteDosServicos { valor: number; tipo: TipoDesconto; percentual: number }
/** O pavimento: quais serviços são dele (posição na lista) e os produtos dele, que não têm imposto embutido */
export interface ParteDoPavimento extends ParteDosServicos { linhas: number[]; produtos: { subtotal: number; desconto: number } }
export interface PartesDosServicos { pavimentos: ParteDoPavimento[]; geral: ParteDosServicos }

/**
 * O que o CLIENTE vê: os serviços com o ISS embutido nos preços, sem linha de ISS. O desconto é o que a empresa digitou:
 *  - em R$, o valor digitado (R$ 1.500,00 é R$ 1.500,00): o imposto inteiro fica no preço dos itens;
 *  - em %, a mesma porcentagem do subtotal que está à vista.
 * As contas fecham: quantidade × unitário = total da linha; Σ itens = subtotal; subtotal − desconto + arredondamento =
 * total dos serviços com ISS; total geral igual ao interno. `partes`: o desconto aberto por pavimento e da venda.
 */
export function versaoCliente(e: EntradaCalculo, partes?: PartesDosServicos): VersaoCliente {
  const t = calcularOrcamento(e);
  const totaisServ = e.servicos.map(totalDoItem);
  const totaisProd = e.produtos.map(totalDoItem);
  const produtos = e.produtos.map((it, i) => ({ quantidade: num(it.quantidade), valorUnitario: unitarioDoItem(it, totaisProd[i]), valorTotal: totaisProd[i] }));
  const despesas = (e.despesas ?? []).map((it) => {
    const total = totalDoItem(it);
    return { quantidade: num(it.quantidade), valorUnitario: unitarioDoItem(it, total), valorTotal: total };
  });
  const base = {
    produtos, subtotalProdutos: t.subtotalProdutos, descontoProdutos: t.descontoProdutos, totalProdutos: t.totalProdutos,
    despesas, totalDespesas: t.totalDespesas, totalGeral: t.totalGeral,
  };
  const p: PartesDosServicos = partes ?? { pavimentos: [], geral: { valor: t.descontoServicos, tipo: e.tipoDescontoServicos ?? "VALOR", percentual: num(e.descontoServicos) } };
  const todas: ParteDosServicos[] = [...p.pavimentos, p.geral];
  if (t.valorIss <= 0 || t.subtotalServicos <= 0) {
    return {
      ...base,
      servicos: e.servicos.map((it, i) => ({ quantidade: num(it.quantidade), valorUnitario: unitarioDoItem(it, totaisServ[i]), valorTotal: totaisServ[i] })),
      subtotalServicos: t.subtotalServicos, descontoServicos: t.descontoServicos, totalServicos: t.totalServicos,
      arredondamentoServicos: 0,
      impostosInclusos: false,
      partesDoDesconto: todas.map((x) => x.valor),
    };
  }
  // O fator do imposto nos preços: (fator × subtotal − descontos em R$ − fator × descontos em %) = total com imposto
  const emReais = (x: ParteDosServicos) => x.tipo !== "PERCENTUAL";
  const fracao = (x: ParteDosServicos) => Math.min(100, Math.max(0, x.percentual)) / 100;
  const somar = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));
  const fixosDosPavimentos = somar(p.pavimentos.filter(emReais).map((x) => x.valor));
  const resta = emReais(p.geral) ? 1 : 1 - fracao(p.geral);
  const fator = ((t.totalServicos + (emReais(p.geral) ? p.geral.valor : 0)) / resta + fixosDosPavimentos) / round2(t.subtotalServicos - somar(p.pavimentos.filter((x) => !emReais(x)).map((x) => x.valor)));
  /** As linhas que somam `alvo`, o desconto sobre o que elas mostram e o que falta para o total aprovado */
  const montar = (alvo: number) => {
    const linhas = linhasQueFecham(alvo, e.servicos);
    const subtotal = somar(linhas.map((l) => l.valorTotal));
    const dosPavimentos = p.pavimentos.map((x) => (emReais(x) ? x.valor
      : Math.max(0, round2(round2((somar(x.linhas.map((i) => linhas[i].valorTotal)) + x.produtos.subtotal) * fracao(x)) - x.produtos.desconto))));
    const daVenda = emReais(p.geral) ? p.geral.valor : round2((subtotal - somar(dosPavimentos)) * fracao(p.geral));
    const descontos = [...dosPavimentos, daVenda];
    return { linhas, subtotal, descontos, falta: round2(t.totalServicos - subtotal + somar(descontos)) };
  };
  // O arredondamento das linhas muda o desconto em %, que muda o total: poucas voltas acham o centavo
  let alvo = round2(t.subtotalServicos * fator), m = montar(alvo);
  for (let volta = 0; volta < 6 && m.falta; volta++) {
    alvo = round2(alvo + m.falta);
    const outra = montar(alvo);
    if (Math.abs(outra.falta) < Math.abs(m.falta)) m = outra;
  }
  // O centavo que nem assim coube sai no maior desconto em % ou, sem ele, em Arredondamento: o total aprovado não muda
  const partesDoDesconto = [...m.descontos];
  const maior = todas.reduce((k, x, i) => (!emReais(x) && partesDoDesconto[i] > (k < 0 ? 0 : partesDoDesconto[k]) ? i : k), -1);
  if (m.falta && maior >= 0 && partesDoDesconto[maior] >= m.falta) partesDoDesconto[maior] = round2(partesDoDesconto[maior] - m.falta);
  const { linhas, subtotal: subtotalServicos } = m;
  const descontoServicos = somar(partesDoDesconto);
  return {
    ...base,
    servicos: linhas, subtotalServicos, descontoServicos, totalServicos: t.totalServicos,
    arredondamentoServicos: round2(t.totalServicos + descontoServicos - subtotalServicos) || 0,
    impostosInclusos: true,
    partesDoDesconto,
  };
}

/** Até aqui a sobra cabe calada numa linha; mais que isso (quantidade grande), aparece em Arredondamento */
const SOBRA_NA_LINHA = 0.05;

/**
 * O valor com imposto repartido nas linhas, em que quantidade × unitário é o total da linha (3 × 612,50 = 1.837,50, e não
 * 1.837,49). A sobra de centavo vai para uma linha que a aceita sem desmentir a conta: a de quantidade 1 ou a de total
 * digitado (R$ 100,00 em 3 un.). Sobra grande (muitas linhas de quantidade alta): um centavo no unitário de algumas, das
 * maiores quantidades para as menores.
 */
function linhasQueFecham(alvo: number, itens: ItemCalculo[]): ItemCliente[] {
  const totais = itens.map(totalDoItem);
  const valores = repartir(alvo, totais), soma = totais.reduce((s, v) => s + v, 0);
  const digitado = (i: number) => totais[i] !== totalDoUnitario(itens[i].quantidade, itens[i].valorUnitario);
  const linhas = itens.map((it, i) => {
    if (digitado(i)) return { quantidade: num(it.quantidade), valorUnitario: unitarioDoTotal(valores[i], it.quantidade), valorTotal: valores[i] };
    // Pelo unitário, e não pela parte da linha: o mesmo serviço em dez linhas tem o mesmo preço nas dez
    const valorUnitario = round2((num(it.valorUnitario) * alvo) / soma);
    return { quantidade: num(it.quantidade), valorUnitario, valorTotal: totalDoUnitario(it.quantidade, valorUnitario) };
  });
  // O centavo vai antes para a linha de preço único: o serviço repetido continua com um preço só
  const vezes = new Map<number, number>();
  for (const it of itens) vezes.set(num(it.valorUnitario), (vezes.get(num(it.valorUnitario)) ?? 0) + 1);
  const repetida = linhas.map((_, i) => Number((vezes.get(num(itens[i].valorUnitario)) ?? 0) > 1));
  let sobra = round2(alvo - linhas.reduce((s, l) => s + l.valorTotal, 0));
  const cabe = (l: ItemCliente, i: number) => (l.quantidade === 1 || digitado(i)) && l.valorTotal + sobra > 0;
  // A única linha que aceitaria a sobra é de serviço repetido: antes, um centavo no unitário de uma linha de preço único
  // cuja quantidade caiba na sobra (2 × 1.277,47 leva os dois centavos)
  if (sobra && Math.abs(sobra) <= SOBRA_NA_LINHA && !linhas.some((l, i) => cabe(l, i) && !repetida[i])) {
    for (const i of linhas.map((_, k) => k).filter((k) => !repetida[k] && !digitado(k)).sort((a, b) => linhas[b].quantidade - linhas[a].quantidade || a - b)) {
      const l = linhas[i], valorUnitario = round2(l.valorUnitario + Math.sign(sobra) / 100), valorTotal = totalDoUnitario(l.quantidade, valorUnitario);
      if (valorUnitario <= 0 || round2(valorTotal - l.valorTotal) !== sobra) continue;
      linhas[i] = { ...l, valorUnitario, valorTotal };
      return linhas;
    }
  }
  if (Math.abs(sobra) > SOBRA_NA_LINHA) {
    for (const i of linhas.map((_, k) => k).sort((a, b) => repetida[a] - repetida[b] || linhas[b].quantidade - linhas[a].quantidade || a - b)) {
      const l = linhas[i], valorUnitario = round2(l.valorUnitario + Math.sign(sobra) / 100), valorTotal = totalDoUnitario(l.quantidade, valorUnitario);
      const muda = round2(valorTotal - l.valorTotal);
      if (digitado(i) || !muda || valorUnitario <= 0 || Math.abs(muda) > Math.abs(sobra)) continue;
      linhas[i] = { ...l, valorUnitario, valorTotal };
      sobra = round2(sobra - muda);
      if (!sobra) break;
    }
  }
  if (!sobra || Math.abs(sobra) > SOBRA_NA_LINHA) return linhas;
  const qual = linhas.reduce((m, l, i) => (cabe(l, i) && (m < 0 || repetida[i] < repetida[m] || (repetida[i] === repetida[m] && l.valorTotal > linhas[m].valorTotal)) ? i : m), -1);
  if (qual >= 0) {
    const valorTotal = round2(linhas[qual].valorTotal + sobra);
    linhas[qual] = { ...linhas[qual], valorTotal, valorUnitario: unitarioDoTotal(valorTotal, linhas[qual].quantidade) };
  }
  return linhas;
}

/**
 * Compatibilidade: o desconto GERAL antigo (um só, sobre tudo) repartido nos grupos, em R$, com a
 * mesma soma — a mesma regra do SQL de migração: serviços primeiro (até o subtotal deles; no % levam o
 * mesmo % sobre eles), o resto em produtos.
 */
export function descontoGeralPorGrupo(subtotalServicos: number, subtotalProdutos: number, valor: unknown, tipo: TipoDesconto) {
  const total = round2(subtotalServicos + subtotalProdutos);
  const d = valorDesconto(total, valor, tipo);
  const tetoServicos = tipo === "PERCENTUAL" ? valorDesconto(subtotalServicos, valor, tipo) : subtotalServicos;
  const servicos = Math.min(d, tetoServicos);
  return { descontoServicos: servicos, descontoProdutos: round2(d - servicos) };
}

/** Validade padrão do orçamento: a data dele + 10 dias (dia civil "AAAA-MM-DD"). */
export const DIAS_VALIDADE_PADRAO = 10;
export function validadePadrao(diaOrcamento: string, dias = DIAS_VALIDADE_PADRAO): string {
  const [a, m, d] = diaOrcamento.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}
