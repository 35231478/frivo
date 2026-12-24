/**
 * Contratos (itens, 15/12) — a regra ÚNICA dos itens de serviço do contrato, como na venda recorrente:
 *  - cada item: serviço do catálogo (opcional), descrição, quantidade e valor unitário; o subtotal é calculado;
 *  - desconto do contrato em R$ ou % sobre a soma dos itens;
 *  - o valor de cada cobrança (`valorMensal`) = soma dos itens − desconto. É DERIVADO: o servidor grava o resultado
 *    a cada salvar, e todo o resto (previsões, medição, reajuste, comissão) continua lendo do `valorMensal`.
 * Contrato sem item (anterior ao SQL 2027-06-03, que transforma o valor em item único) cobra como sempre: um item só,
 * com o valor e o serviço da nota do contrato (`itensDaCobranca`).
 * Puro (sem banco): a tela, a rota e a medição usam as mesmas contas.
 */
import { round2, totalDoUnitario, valorDesconto } from "@/lib/orcamentos/calculo";
import { MSG_QTD_ALTA, MSG_TOTAL_ALTO, MSG_VALOR_ALTO, QTD_MAX, VALOR_MAX_CONTRATO } from "@/lib/valor-minimo";
import { passoCobranca, rotuloReferencia, type Repeticao } from "@/lib/financeiro/contrato-previsao";

export type TipoDescontoContrato = "VALOR" | "PERCENTUAL";
export type ItemContrato = { servicoId: string | null; descricao: string; quantidade: number; valorUnitario: number };
export type DescontoContrato = { tipo: TipoDescontoContrato | null; valor: number | null };
export type TotaisContrato = { itens: number; desconto: number; liquido: number };

export const MAX_ITENS_CONTRATO = 100;

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Subtotal da linha: quantidade × valor unitário, em centavos */
export const subtotalDoItem = (it: Pick<ItemContrato, "quantidade" | "valorUnitario">) => totalDoUnitario(num(it.quantidade), num(it.valorUnitario));

/** Itens − desconto = total líquido (o valor de cada cobrança) */
export function totaisDoContrato(itens: readonly Pick<ItemContrato, "quantidade" | "valorUnitario">[], d: DescontoContrato): TotaisContrato {
  const bruto = round2(itens.reduce((s, it) => s + subtotalDoItem(it), 0));
  const desconto = d.tipo && d.valor ? valorDesconto(bruto, d.valor, d.tipo) : 0;
  return { itens: bruto, desconto, liquido: round2(bruto - desconto) };
}

/** O desconto como gravado: sem valor, sem tipo (nulo nos dois) */
export function descontoGravavel(d: { tipo?: TipoDescontoContrato | null; valor?: number | null }): { descontoTipo: TipoDescontoContrato | null; desconto: number | null } {
  const v = num(d.valor);
  return v > 0 && d.tipo ? { descontoTipo: d.tipo, desconto: round2(v) } : { descontoTipo: null, desconto: null };
}

/** O problema dos itens e do desconto, ou null. `campo`: onde a tela mostra o erro */
export function problemaDosItens(itens: readonly ItemContrato[], d: DescontoContrato): { campo: string; erro: string } | null {
  if (itens.length > MAX_ITENS_CONTRATO) return { campo: "itens", erro: `No máximo ${MAX_ITENS_CONTRATO} itens.` };
  for (const [i, it] of itens.entries()) {
    if (!it.descricao.trim()) return { campo: `itens.${i}.descricao`, erro: "Informe a descrição do item." };
    if (!(num(it.quantidade) > 0)) return { campo: `itens.${i}.quantidade`, erro: "A quantidade tem de ser maior que zero." };
    if (num(it.valorUnitario) < 0) return { campo: `itens.${i}.valorUnitario`, erro: "O valor não pode ser negativo. Informe zero ou mais." };
    if (num(it.quantidade) > QTD_MAX) return { campo: `itens.${i}.quantidade`, erro: MSG_QTD_ALTA };
    if (num(it.valorUnitario) > VALOR_MAX_CONTRATO) return { campo: `itens.${i}.valorUnitario`, erro: MSG_VALOR_ALTO };
  }
  // O valor da cobrança sai da soma: ela também tem de caber no banco (antes, erro 500)
  if (totaisDoContrato(itens, { tipo: null, valor: null }).itens > VALOR_MAX_CONTRATO) return { campo: `itens.${itens.length - 1}.valorUnitario`, erro: MSG_TOTAL_ALTO };
  const v = num(d.valor);
  if (v < 0) return { campo: "desconto", erro: "O desconto não pode ser negativo. Informe zero ou mais." };
  if (d.tipo === "PERCENTUAL" && v > 100) return { campo: "desconto", erro: "O desconto vai até 100%." };
  if (d.tipo === "VALOR" && v > totaisDoContrato(itens, { tipo: null, valor: null }).itens) {
    return { campo: "desconto", erro: "O desconto não pode passar da soma dos itens." };
  }
  return null;
}

/**
 * O contrato que cobra não pode ficar sem o que cobrar: Ativo, ele gera a cobrança de cada período. Sem item (e, sem
 * item, sem valor), nada saía e ninguém era avisado. Com o faturamento automático ligado, o valor também é exigido. O que
 * não cobra (aguardando assinatura, suspenso, encerrado) grava sem itens; e o item descrito a R$ 0,00 é a forma de
 * registrar um contrato ativo sem cobrança (garantia, cortesia). Só confere ao salvar: o que já está gravado não muda.
 */
export function problemaDoContratoSemValor(c: { status: string | null | undefined; faturamentoAutomatico?: boolean | null; itens: readonly ItemContrato[]; desconto: DescontoContrato }): { campo: string; erro: string } | null {
  if (c.status !== "ATIVO") return null;
  if (!c.itens.length) return { campo: "itens", erro: "Inclua um item com valor: o contrato ativo gera cobrança." };
  if (!c.faturamentoAutomatico || totaisDoContrato(c.itens, c.desconto).liquido > 0) return null;
  const semValor = c.itens.findIndex((it) => !(num(it.valorUnitario) > 0));
  return semValor >= 0
    ? { campo: `itens.${semValor}.valorUnitario`, erro: "Informe o valor: o faturamento automático está ligado." }
    : { campo: "desconto", erro: "O desconto zera a cobrança, e o faturamento automático está ligado." };
}

/**
 * Os itens que a cobrança leva. Contrato com itens: eles. Sem item (contrato de antes, ainda sem o SQL): um item só,
 * com o valor e o serviço da nota do contrato e o texto de sempre ("Contrato N — mensalidade|cobrança").
 */
export function itensDaCobranca(c: {
  numero: string; valorMensal: unknown; servicoId?: string | null; periodicidade?: string | null; intervaloMeses?: number | null;
  itens?: readonly { servicoId: string | null; descricao: string; quantidade: unknown; valorUnitario: unknown }[] | null;
}): ItemContrato[] {
  if (c.itens?.length) {
    return c.itens.map((i) => ({ servicoId: i.servicoId ?? null, descricao: i.descricao, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario) }));
  }
  const valor = num(c.valorMensal);
  if (valor <= 0) return [];
  return [{ servicoId: c.servicoId ?? null, descricao: descricaoItemUnico(c.numero, c), quantidade: 1, valorUnitario: valor }];
}

/** O texto do item único (contrato de antes): o mesmo que a cobrança já levava */
export const descricaoItemUnico = (numero: string, repeticao?: Repeticao | string | null) =>
  `Contrato ${numero} — ${passoCobranca(repeticao) > 1 ? "cobrança" : "mensalidade"}`;

/**
 * A descrição da linha na medição (e na nota): a do item; a cada N meses ou com "Período anterior", seguida da
 * referência ("… Ref. jan–mar/2026"). No item único é exatamente o texto de antes (descricaoItemContrato).
 */
export function descricaoDaLinha(c: Repeticao & { nfseReferencia?: string | null }, descricao: string, ano: number, mes: number): string {
  const passo = passoCobranca(c);
  if (passo <= 1 && c.nfseReferencia !== "ANTERIOR") return descricao;
  return `${descricao} Ref. ${rotuloReferencia(ano, mes, passo, c.nfseReferencia)}`;
}

/** O serviço da nota do contrato: o do 1º item que tem serviço (derivado; a tela não o escolhe mais à parte) */
export const servicoPrincipal = (itens: readonly Pick<ItemContrato, "servicoId">[]) => itens.find((i) => i.servicoId)?.servicoId ?? null;

/**
 * Reajuste (PR4) com itens: o valor unitário de cada item e o desconto em R$ sobem o mesmo percentual; a sobra de
 * arredondamento (centavos) entra no 1º item de quantidade 1, para o total líquido bater com o valor novo sugerido.
 * Desconto em % fica como está (já acompanha a soma).
 */
export function reajustarItens(itens: readonly ItemContrato[], d: DescontoContrato, valorNovo: number): { itens: ItemContrato[]; desconto: DescontoContrato; liquido: number } {
  const atual = totaisDoContrato(itens, d).liquido;
  if (atual <= 0) return { itens: [...itens], desconto: d, liquido: atual };
  const f = valorNovo / atual;
  const novos = itens.map((it) => ({ ...it, valorUnitario: round2(num(it.valorUnitario) * f) }));
  const desconto: DescontoContrato = d.tipo === "VALOR" && d.valor ? { tipo: "VALOR", valor: round2(num(d.valor) * f) } : d;
  let liquido = totaisDoContrato(novos, desconto).liquido;
  const sobra = round2(valorNovo - liquido);
  const ajustavel = novos.findIndex((it) => num(it.quantidade) === 1 && it.valorUnitario + sobra >= 0);
  if (sobra !== 0 && ajustavel >= 0) {
    novos[ajustavel] = { ...novos[ajustavel], valorUnitario: round2(novos[ajustavel].valorUnitario + sobra) };
    liquido = totaisDoContrato(novos, desconto).liquido;
  }
  return { itens: novos, desconto, liquido };
}

/**
 * As linhas da mensalidade na fatura, somando o valor da parcela prevista. Previsão com outro valor (valor só daquela
 * parcela, ou mês anterior ao reajuste): os itens vão na proporção, e a sobra de centavo fica no total da maior linha.
 */
export function mensalidadePrevista(itens: readonly ItemContrato[], d: DescontoContrato, previsto?: number | null): { linhas: (ItemContrato & { subtotal: number })[]; desconto: number } {
  const muda = previsto != null && previsto > 0 && round2(previsto) !== totaisDoContrato(itens, d).liquido;
  const r = muda ? reajustarItens(itens, d, previsto) : { itens: [...itens], desconto: d };
  const t = totaisDoContrato(r.itens, r.desconto);
  const linhas = r.itens.map((it) => ({ ...it, subtotal: subtotalDoItem(it) }));
  const sobra = muda && t.liquido > 0 ? round2(previsto - t.liquido) : 0;
  if (sobra) {
    const maior = linhas.reduce((m, l) => (l.subtotal > m.subtotal ? l : m));
    maior.subtotal = round2(maior.subtotal + sobra);
  }
  return { linhas, desconto: t.desconto };
}

export type ContratoDaFatura = {
  id: string; numero: string; periodicidade?: string | null; intervaloMeses?: number | null; nfseReferencia?: string | null; valorMensal: unknown; servicoId?: string | null;
  descontoTipo: TipoDescontoContrato | null; desconto: unknown;
  itens: readonly { servicoId: string | null; descricao: string; quantidade: unknown; valorUnitario: unknown }[];
};

/**
 * De que contrato é cada linha de mensalidade da fatura com vários contratos (a linha não guarda o contrato): pelo texto
 * "Contrato N — ..." ou pelo item do contrato (descrição, quantidade e, na dúvida entre dois, o valor). `ligados`: os que
 * a fatura já cobra (pelas contas); outro contrato só entra quando todos os itens dele estão na fatura, com o valor.
 * `desconto`: o desconto de cada contrato, na proporção do que ele cobra na fatura.
 */
export function mensalidadesDaFatura(
  linhas: readonly { descricao: string; quantidade: number; valorTotal: number }[], contratos: readonly ContratoDaFatura[], ligados: readonly string[], ano: number, mes: number,
): { contratoDa: (string | null)[]; desconto: Map<string, number> } {
  const contratoDa: (string | null)[] = linhas.map((l) => {
    const numero = /^Contrato (.+?) — /.exec(l.descricao)?.[1];
    return contratos.find((c) => c.numero === numero)?.id ?? null;
  });
  const itensDe = new Map(contratos.map((c) => [c.id, itensDaCobranca(c).map((i) => ({ ...i, texto: descricaoDaLinha(c, i.descricao, ano, mes), subtotal: subtotalDoItem(i) })).filter((i) => i.subtotal > 0)]));
  const ordem = [...ligados.map((id) => contratos.find((c) => c.id === id)).filter((c) => !!c), ...contratos.filter((c) => !ligados.includes(c.id))];
  const jaTem = new Set(contratoDa);
  for (const comValor of [true, false]) {
    for (const c of ordem) {
      if (jaTem.has(c.id) || (!comValor && !ligados.includes(c.id))) continue;
      const achadas: number[] = [];
      for (const i of itensDe.get(c.id)!) {
        const k = linhas.findIndex((l, n) => !contratoDa[n] && !achadas.includes(n) && l.descricao === i.texto && l.quantidade === i.quantidade && (!comValor || round2(l.valorTotal) === i.subtotal));
        if (k >= 0) achadas.push(k);
      }
      if (!achadas.length || (comValor && achadas.length < itensDe.get(c.id)!.length)) continue;
      for (const k of achadas) contratoDa[k] = c.id;
      jaTem.add(c.id);
    }
  }
  const desconto = new Map<string, number>();
  for (const c of contratos) {
    const cobrado = round2(linhas.reduce((s, l, k) => (contratoDa[k] === c.id ? s + l.valorTotal : s), 0));
    const t = totaisDoContrato(itensDe.get(c.id)!, { tipo: c.descontoTipo, valor: c.desconto != null ? num(c.desconto) : null });
    if (cobrado > 0 && t.desconto > 0) desconto.set(c.id, round2((t.desconto * cobrado) / t.itens));
  }
  return { contratoDa, desconto };
}
