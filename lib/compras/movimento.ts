/**
 * NOVA COMPRA, no padrão do Conta Azul: o TIPO DE MOVIMENTO, os totais e a condição de pagamento (regras puras, as mesmas
 * na tela, no servidor e nos testes).
 *
 *  - Cotação de compra: ainda sem compromisso. Não mexe no estoque, nas contas nem no fluxo de caixa;
 *  - Pedido de compra: combinado com o fornecedor. As parcelas entram como PREVISÃO no fluxo de caixa;
 *  - Compra: chegou. Salvar dá entrada no estoque e gera as contas a pagar;
 *  - Cancelada: não vale mais (o motivo fica no histórico).
 *
 * A situação de sempre (Solicitado, Em cotação, Parcial, Concluído, Cancelado) continua gravada: o movimento é a escolha
 * da pessoa, e a situação sai dele e do que já chegou. Pedido antigo não tem movimento gravado: ele é deduzido.
 */
import { round2 as cent } from "@/lib/arredondar";
import { z } from "zod";
import { MSG_CASAS, quantidadeCabe } from "@/lib/compras/item-medida";
import { MAX_PARCELAS, diaValido, reajustarValores, somaParcelas, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const MOVIMENTOS = ["COTACAO", "PEDIDO", "COMPRA"] as const;
export type Movimento = (typeof MOVIMENTOS)[number];
/** O que a tela mostra: os três mais a cancelada */
export type MovimentoTela = Movimento | "CANCELADA";
export const LABEL_MOVIMENTO: Record<MovimentoTela, string> = {
  COTACAO: "Cotação de compra", PEDIDO: "Pedido de compra", COMPRA: "Compra", CANCELADA: "Cancelada",
};
export const TIPOS_COMPRA = ["PRODUTO", "SERVICO"] as const;
export type TipoCompra = (typeof TIPOS_COMPRA)[number];
export const LABEL_TIPO_COMPRA: Record<TipoCompra, string> = { PRODUTO: "Compra de produtos", SERVICO: "Compra de serviços" };

/** O movimento do pedido: o que encerrou manda; em aberto, o escolhido; sem escolha (pedido antigo), pela situação */
export function movimentoDoPedido(p: { status: string; movimento?: string | null }): MovimentoTela {
  if (p.status === "CANCELADO") return "CANCELADA";
  if (p.status === "CONCLUIDO" || p.status === "ENTREGUE") return "COMPRA";
  if (p.status === "PARCIAL") return "PEDIDO"; // parte já chegou: deixou de ser cotação
  if (p.movimento === "COTACAO" || p.movimento === "PEDIDO") return p.movimento;
  return p.status === "COTANDO" ? "COTACAO" : "PEDIDO";
}

/** A situação de quem ainda não recebeu nada: a do movimento escolhido (sem escolha, `padrao`) */
export const statusDoMovimento = (movimento: string | null | undefined, padrao: "SOLICITADO" | "COTANDO") =>
  (movimento === "COTACAO" ? "COTANDO" : movimento === "PEDIDO" ? "SOLICITADO" : padrao);


export interface CustosCompra { frete: number; seguro: number; impostos: number; outrasDespesas: number; desconto: number }
export const SEM_CUSTOS: CustosCompra = { frete: 0, seguro: 0, impostos: 0, outrasDespesas: 0, desconto: 0 };
export const totalDaLinha = (quantidade: number, valor: number) => cent(quantidade * valor);

/** Itens, acréscimos e desconto: o Total da compra (o item sem valor conta zero) */
export function totaisDaCompra(itens: readonly { quantidade: number; valorEstimado?: number | null }[], c: CustosCompra) {
  const totalItens = cent(itens.reduce((s, i) => s + totalDaLinha(i.quantidade, i.valorEstimado ?? 0), 0));
  return { itens: totalItens, total: cent(totalItens + c.frete + c.seguro + c.impostos + c.outrasDespesas - c.desconto) };
}

/** As parcelas gravadas (JSON) como plano; qualquer coisa fora do formato = sem condição */
export function lerParcelas(json: unknown): ParcelaPlano[] {
  if (!Array.isArray(json)) return [];
  const ps = json.map((p) => ({ vencimento: String((p as ParcelaPlano)?.vencimento ?? ""), valor: Number((p as ParcelaPlano)?.valor) }));
  return ps.every((p) => diaValido(p.vencimento) && Number.isFinite(p.valor)) ? ps : [];
}

/** O mesmo combinado (vencimentos e proporção) para outro total: o recebimento em partes e a previsão do que falta */
export function parcelasParaTotal(plano: readonly ParcelaPlano[], total: number): ParcelaPlano[] {
  if (!plano.length || total <= 0) return [];
  if (cent(somaParcelas([...plano])) === cent(total)) return [...plano];
  return reajustarValores(plano.map((p) => p.valor), total).map((valor, i) => ({ vencimento: plano[i].vencimento, valor })).filter((p) => p.valor > 0);
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** A condição não vale: parcela sem vencimento ou valor, demais, ou a soma diferente do total. Uma parcela só também vale */
export function motivoParcelas(total: number, ps: readonly ParcelaPlano[]): string | null {
  if (!ps.length) return "Informe o vencimento.";
  if (ps.length > MAX_PARCELAS) return `No máximo ${MAX_PARCELAS} parcelas.`;
  for (const [i, p] of ps.entries()) {
    if (!diaValido(p.vencimento)) return ps.length === 1 ? "Informe o vencimento." : `Informe o vencimento da parcela ${i + 1}.`;
    if (!(p.valor > 0)) return `A parcela ${i + 1} precisa ter valor maior que zero.`;
  }
  const soma = somaParcelas([...ps]);
  return cent(soma) === cent(total) ? null : `As parcelas somam ${brl(soma)} e o total da compra é ${brl(total)}.`;
}

const CUSTOS = Object.keys(SEM_CUSTOS) as (keyof CustosCompra)[];
const porCusto = (f: (c: keyof CustosCompra) => number) => Object.fromEntries(CUSTOS.map((c) => [c, cent(f(c))])) as unknown as CustosCompra;

/** Frete, seguro, impostos, outros custos e desconto que os recebimentos sem NF já levaram; o devolvido ao fornecedor devolve a parte dele */
export function custosLevados(recebimentos: readonly (CustosCompra & { itens: readonly { quantidade: number; devolvido: number; valorUnitario: number }[] })[]): CustosCompra {
  const ficou = recebimentos.map((r) => {
    const soma = (f: (i: (typeof r.itens)[number]) => number) => r.itens.reduce((s, i) => s + f(i), 0);
    const valor = soma((i) => i.quantidade * i.valorUnitario), q = soma((i) => i.quantidade);
    return valor > 0 ? soma((i) => (i.quantidade - i.devolvido) * i.valorUnitario) / valor : q > 0 ? soma((i) => i.quantidade - i.devolvido) / q : 1;
  });
  return porCusto((c) => recebimentos.reduce((s, r, k) => s + r[c] * ficou[k], 0));
}

/** O custo combinado no pedido que ainda não veio em nenhum recebimento (o campo já preenchido de Receber) */
export const custosQueFaltam = (combinado: CustosCompra, levados: CustosCompra) => porCusto((c) => Math.max(0, combinado[c] - levados[c]));

/** Item do pedido com o que já chegou: a quantidade e o valor pago, das NFs vinculadas e dos recebimentos sem NF */
export interface ItemRecebido {
  quantidade: number; valorEstimado: number | null; recebido: number; valorRecebido: number;
  /** A parte do recebido que veio por NF: ela traz o próprio frete e desconto */
  recebidoPorNf: number;
  /** Preço real gravado sem nada recebido (pedido antigo) */
  valorReal?: number | null;
}
const falta = (i: ItemRecebido) => Math.max(0, i.quantidade - i.recebido);

/**
 * O TOTAL DA COMPRA, o mesmo na lista e no detalhe: o que chegou, pelo preço pago, mais o que falta, pelo combinado.
 * Os custos são os combinados ou os que os recebimentos levaram a mais; tudo recebido sem NF, só os que vieram.
 * Com NF, vale o valor dela, o que foi para Contas a pagar: `daNota` é o que ela tem além dos itens do pedido (frete, IPI,
 * ICMS ST, desconto, item a mais), e do frete e desconto combinados fica só a parte do que ainda não chegou.
 */
export function resumoDaCompra(itens: readonly ItemRecebido[], combinado: CustosCompra, levados: CustosCompra, notas: ValorDasNotas | null = null): { totalItens: number; custos: CustosCompra; daNota: number; total: number } {
  const totalItens = cent(itens.reduce((s, i) => {
    if (!(i.recebido > 0)) return s + totalDaLinha(i.quantidade, i.valorReal ?? i.valorEstimado ?? 0);
    return s + cent(i.valorRecebido) + totalDaLinha(falta(i), i.valorEstimado ?? i.valorRecebido / i.recebido);
  }, 0));
  const soRecebimentos = itens.length > 0 && itens.every((i) => i.recebido > 0 && falta(i) <= 1e-6 && i.recebidoPorNf === 0);
  const faltam = custosQueFaltam(combinado, levados), parte = parteQueFalta(itens);
  const custos = soRecebimentos ? levados : notas ? porCusto((c) => cent(levados[c] + faltam[c] * parte)) : porCusto((c) => Math.max(combinado[c], levados[c]));
  // Pelo valor das notas, e não pela soma dos itens arredondados: fecha no centavo com Contas a pagar
  const daNota = notas ? cent(notas.valor + cent(itens.reduce((s, i) => s + (i.recebido > 0 ? i.valorRecebido : 0), 0) - notas.itens) - cent(itens.reduce((s, i) => s + (i.recebido > 0 ? cent(i.valorRecebido) : 0), 0))) : 0;
  return { totalItens, custos, daNota, total: cent(totalItens + custos.frete + custos.seguro + custos.impostos + custos.outrasDespesas - custos.desconto + daNota) };
}

/** Do frete e do desconto que nenhum recebimento levou, a parte que é do que ainda não chegou (a NF traz os dela) */
function parteQueFalta(itens: readonly ItemRecebido[]): number {
  const soma = (q: (i: ItemRecebido) => number) => itens.reduce((s, i) => s + totalDaLinha(q(i), i.valorEstimado ?? 0), 0);
  const semOsDaNf = soma((i) => falta(i) + Math.min(i.recebidoPorNf, i.quantidade));
  if (soma((i) => i.quantidade) > 0) return semOsDaNf > 0 ? Math.min(1, cent(soma(falta)) / semOsDaNf) : 0;
  return itens.some((i) => i.recebido > 0) ? 0 : 1;
}

/** As NFs da compra: o valor delas que é desta compra e a soma dos itens ligados a ela */
export interface ValorDasNotas { valor: number; itens: number }
/** A nota que só atende esta compra entra inteira; a dividida com outra, na proporção dos itens. Sem NF, null */
export function valorDasNotas(notas: readonly { valorTotal: number; itensDaqui: number; itensLigados: number }[]): ValorDasNotas | null {
  if (!notas.length) return null;
  return {
    valor: cent(notas.reduce((s, n) => s + (n.itensLigados > 0 ? cent((n.valorTotal * n.itensDaqui) / n.itensLigados) : n.valorTotal), 0)),
    itens: notas.reduce((s, n) => s + n.itensDaqui, 0),
  };
}

/**
 * As parcelas combinadas do que ainda NÃO chegou (o que chegou já é conta a pagar): os itens que faltam pelo preço
 * combinado, com o frete e o desconto que nenhum recebimento levou. Na entrega por NF, eles vão na proporção.
 */
export function parcelasQueFaltam(p: { itens: readonly ItemRecebido[]; custos: CustosCompra; levados: CustosCompra; parcelas: unknown; prazo: string | null }): ParcelaPlano[] {
  const { total } = totaisDaCompra(p.itens, p.custos);
  if (!(total > 0)) return [];
  const soma = (q: (i: ItemRecebido) => number) => p.itens.reduce((s, i) => s + totalDaLinha(q(i), i.valorEstimado ?? 0), 0);
  const itensQueFaltam = cent(soma(falta)), parte = parteQueFalta(p.itens);
  const c = custosQueFaltam(p.custos, p.levados);
  const resto = cent(itensQueFaltam + (c.frete + c.seguro + c.impostos + c.outrasDespesas - c.desconto) * parte);
  const plano = lerParcelas(p.parcelas);
  return parcelasParaTotal(plano.length ? plano : p.prazo ? [{ vencimento: p.prazo, valor: total }] : [], resto);
}

/**
 * A PREVISÃO do pedido no fluxo de caixa: as parcelas combinadas, só do que ainda não chegou (o que chegou já é conta a
 * pagar). Só o Pedido de compra escolhido na tela da compra e que gera financeiro: cotação, compra e pedido antigo ficam fora.
 */
export function previsaoDoPedido(p: { status: string; movimento?: string | null; gerarFinanceiro: boolean } & Parameters<typeof parcelasQueFaltam>[0]): ParcelaPlano[] {
  return p.movimento === "PEDIDO" && p.gerarFinanceiro && ["SOLICITADO", "COTANDO", "PARCIAL"].includes(p.status) ? parcelasQueFaltam(p) : [];
}

/* ───────── Corpo das rotas ───────── */

const dinheiro = (rotulo: string) => z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)),
  z.number({ invalid_type_error: `${rotulo}: valor inválido.` }).finite(`${rotulo}: valor inválido.`).min(0, `${rotulo}: não pode ser negativo. Informe zero ou mais.`).max(9_999_999_999, `${rotulo}: valor inválido.`));
const diaCampo = (msg: string) => z.string().refine(diaValido, msg);
const idOpcional = z.string().max(64).optional().nullable();

export const parcelasSchema = z.array(z.object({ vencimento: diaCampo("Informe o vencimento da parcela."), valor: z.number().finite().nonnegative("A parcela não pode ser negativa. Informe zero ou mais.") }))
  .max(MAX_PARCELAS, `No máximo ${MAX_PARCELAS} parcelas.`);
export const FORMAS_PAGAMENTO = Object.keys(LABELS_FORMA_PAGAMENTO) as [string, ...string[]];

/** O que a tela da compra manda além do pedido (sem `movimento`, é o pedido da OS e do orçamento, como sempre) */
export const camposCompra = {
  tipoCompra: z.enum(TIPOS_COMPRA).optional(),
  movimento: z.enum([...MOVIMENTOS, "CANCELADA"]).optional(),
  /** Obrigatório ao cancelar */
  motivoCancelamento: z.string().trim().max(500).optional().nullable(),
  dataCompra: diaCampo("Informe a data da compra.").optional().nullable(),
  codigoReferencia: z.string().trim().max(60, "Código de referência: no máximo 60 caracteres.").optional().nullable(),
  categoriaId: idOpcional, centroCustoId: idOpcional, contaBancariaId: idOpcional,
  formaPagamento: z.enum(FORMAS_PAGAMENTO).optional().nullable(),
  frete: dinheiro("Frete").optional(), seguro: dinheiro("Seguro").optional(), impostos: dinheiro("Impostos").optional(),
  outrasDespesas: dinheiro("Outros custos").optional(), desconto: dinheiro("Desconto").optional(),
  parcelas: parcelasSchema.optional().nullable(),
  gerarFinanceiro: z.boolean().optional(),
  /** Na Compra: quando a mercadoria chegou */
  dataRecebimento: diaCampo("Informe a data de recebimento.").optional().nullable(),
  horaRecebimento: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe a hora de recebimento.").optional().nullable(),
  /** Repetir compra: cria o pedido recorrente com estes itens */
  repetir: z.object({
    frequencia: z.enum(["SEMANAL", "QUINZENAL", "MENSAL"]), intervalo: z.number().int().min(1, "De 1 a 12.").max(12, "De 1 a 12."),
    proximaEm: diaCampo("Informe a próxima data."), fimEm: diaCampo("Data inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  }).optional().nullable(),
};

/**
 * Os campos que faltam para o movimento escolhido (vazio = pode salvar). Um lugar só para a tela e a rota. A compra que já
 * existe só pede o motivo para virar Cancelada; a nova que nasce cancelada pede também o que foi comprado.
 */
export function faltaNaCompra(d: {
  nova?: boolean;
  movimento: MovimentoTela; tipoCompra: TipoCompra; fornecedorId?: string | null; dataCompra?: string | null; prazoNecessario?: string | null;
  dataRecebimento?: string | null; categoriaId?: string | null; gerarFinanceiro: boolean; parcelas: readonly ParcelaPlano[]; custos: CustosCompra;
  motivoCancelamento?: string | null; repetir?: { proximaEm: string; fimEm?: string | null } | null;
  itens: readonly { produtoId?: string | null; descricao: string; quantidade: number; valorEstimado?: number | null }[];
}, hoje: string, temFinanceiro = true): Record<string, string> {
  const e: Record<string, string> = {};
  if (d.movimento === "CANCELADA") {
    if ((d.motivoCancelamento ?? "").trim().length < 3) e.motivoCancelamento = "Informe o motivo.";
    if (!d.nova) return e;
  }
  const cotacao = d.movimento === "COTACAO", compra = d.movimento === "COMPRA";
  if (!d.itens.length) e.itens = "Inclua ao menos um item.";
  d.itens.forEach((i, k) => {
    if (!i.descricao.trim()) e[`itens.${k}.descricao`] = "Informe o item.";
    if (d.tipoCompra === "PRODUTO" && compra && !i.produtoId) e[`itens.${k}.produtoId`] = "Escolha o produto do cadastro.";
    if (!(i.quantidade > 0)) e[`itens.${k}.quantidade`] = "Maior que zero.";
    else if (!quantidadeCabe(i.quantidade)) e[`itens.${k}.quantidade`] = MSG_CASAS;
    if (!cotacao && i.valorEstimado == null) e[`itens.${k}.valorEstimado`] = "Informe o valor.";
  });
  if (!cotacao && !d.fornecedorId) e.fornecedorId = "Escolha o fornecedor.";
  if (!cotacao && !d.dataCompra) e.dataCompra = "Informe a data da compra.";
  if (d.movimento === "PEDIDO" && !d.prazoNecessario) e.prazoNecessario = "Informe a data prevista.";
  if (compra) {
    if (!d.dataRecebimento) e.dataRecebimento = "Informe a data de recebimento.";
    else if (d.dataRecebimento > hoje) e.dataRecebimento = "A data de recebimento não pode ser depois de hoje. Informe hoje ou um dia anterior.";
  }
  const { itens, total } = totaisDaCompra(d.itens, d.custos);
  if (d.custos.desconto > cent(itens + d.custos.frete + d.custos.seguro + d.custos.impostos + d.custos.outrasDespesas)) e.desconto = "O desconto passou do valor da compra.";
  else if (temFinanceiro && !cotacao && d.movimento !== "CANCELADA" && d.gerarFinanceiro) {
    if (!d.categoriaId) e.categoriaId = "Escolha a categoria.";
    const m = total > 0 ? motivoParcelas(total, d.parcelas) : null;
    if (m) e.parcelas = m;
  }
  if (d.repetir && d.repetir.proximaEm <= hoje) e.proximaEm = "A próxima data precisa ser depois de hoje.";
  if (d.repetir?.fimEm && d.repetir.fimEm < d.repetir.proximaEm) e.fimEm = "O fim não pode ser antes da próxima data. Confira as datas.";
  return e;
}

/** A faixa do alto da lista de Compras, na ordem do Conta Azul */
export const FAIXAS_COMPRA = ["COTACAO", "RECORRENTE", "PEDIDO", "COMPRA", "CANCELADA", "TODOS"] as const;
export type FaixaCompra = (typeof FAIXAS_COMPRA)[number];
export const LABEL_FAIXA: Record<FaixaCompra, string> = {
  COTACAO: "Cotação de compra", RECORRENTE: "Pedido recorrente", PEDIDO: "Pedido de compra", COMPRA: "Compra", CANCELADA: "Cancelada", TODOS: "Todos",
};
/** `?mov=compra` na URL; fora da lista, Todos */
export const faixaDaUrl = (v: string | null | undefined): FaixaCompra => FAIXAS_COMPRA.find((f) => f === v?.toUpperCase()) ?? "TODOS";

/** O valor em reais digitado na busca ("489,80", "R$ 1.250,00", "1250"); null quando o texto não é um valor */
export function valorDigitado(q: string | null | undefined): number | null {
  const t = (q ?? "").replace(/^\s*r\$\s*/i, "").trim();
  if (!/^(\d{1,3}(\.\d{3})+|\d{1,9})(,\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return n > 0 ? cent(n) : null;
}
