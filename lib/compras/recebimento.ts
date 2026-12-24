/**
 * Lacunas de Compras e Estoque: o RECEBIMENTO SEM NF do pedido de compra (a "Compra" do Conta Azul) — a regra pura.
 *
 *  - O que chegou entra no estoque na unidade do PRODUTO, a mesma do item do pedido (a da conciliação com a NF). Compra
 *    em outra unidade (caixa, rolo) vem pela NF, que converte pelo fator.
 *  - Frete, seguro, impostos e outras despesas somam; o desconto (em R$ ou %) abate. O acréscimo líquido é rateado
 *    pelo valor de cada item (o último item fica com a sobra dos centavos) e entra no CUSTO de cada unidade:
 *        custo por unidade = (quantidade × preço + parte do rateio) ÷ quantidade.
 *  - O total da compra (produtos + acréscimo) vira as contas a pagar, divididas em parcelas (a
 *    sobra dos centavos fica na última, como na NF; lib/compras/parcelas › dividir), mensal ou a cada N dias.
 *  - A devolução ao fornecedor sai do estoque pelo custo da compra e abate o valor dela nas parcelas em aberto. Compra que
 *    não gerou conta a pagar é devolvida sem abater nada.
 */
import { round2 as centavos } from "@/lib/arredondar";
import { z } from "zod";
import { parcelasSchema, FORMAS_PAGAMENTO } from "@/lib/compras/movimento";
import { dividir, somarDias, somarMeses, type Intervalo } from "@/lib/compras/parcelas";

export const MAX_PARCELAS_RECEBIMENTO = 48;
const quatro = (n: number) => Math.round(n * 10_000) / 10_000;

export interface ItemRecebimento { quantidade: number; valorUnitario: number }
export interface Acrescimos { frete: number; seguro: number; impostos: number; outrasDespesas: number; desconto: number }

export interface RateioRecebimento {
  valorProdutos: number;
  /** frete + seguro + impostos + outras despesas − desconto */
  acrescimo: number;
  valorTotal: number;
  itens: { valorItem: number; parte: number; custoUnitario: number }[];
}

/** O rateio do recebimento: o valor de cada item, a parte do acréscimo e o custo por unidade */
export function ratearRecebimento(itens: readonly ItemRecebimento[], a: Acrescimos): RateioRecebimento {
  const valores = itens.map((i) => centavos(i.quantidade * i.valorUnitario));
  const valorProdutos = centavos(valores.reduce((s, v) => s + v, 0));
  const acrescimo = centavos(a.frete + a.seguro + a.impostos + a.outrasDespesas - a.desconto);
  let distribuido = 0;
  const saida = itens.map((i, k) => {
    const ultimo = k === itens.length - 1;
    const parte = ultimo ? centavos(acrescimo - distribuido)
      : valorProdutos > 0 ? centavos((acrescimo * valores[k]) / valorProdutos) : centavos(acrescimo / itens.length);
    distribuido = centavos(distribuido + parte);
    const custoUnitario = i.quantidade > 0 ? Math.max(0, quatro((valores[k] + parte) / i.quantidade)) : 0;
    return { valorItem: valores[k], parte, custoUnitario };
  });
  return { valorProdutos, acrescimo, valorTotal: centavos(valorProdutos + acrescimo), itens: saida };
}

export interface ItemADevolver extends ItemRecebimento { id: string; /** O que já tinha voltado */ devolvido: number; devolver: number }

/**
 * O valor da devolução: a parte de cada item no total da compra, pela quantidade que volta. Sai do valor do item, e não do
 * custo por unidade (4 casas): devolver tudo, de uma vez ou aos poucos, soma o total da compra no centavo.
 */
export function valorDaDevolucao(itens: readonly ItemADevolver[], a: Acrescimos): number {
  const emOrdem = [...itens].sort((x, y) => (x.id < y.id ? -1 : 1));
  const rateio = ratearRecebimento(emOrdem, a);
  return centavos(emOrdem.reduce((s, i, k) => {
    const total = rateio.itens[k].valorItem + rateio.itens[k].parte;
    const ate = (q: number) => (i.quantidade > 0 ? centavos((total * Math.min(q, i.quantidade)) / i.quantidade) : 0);
    return s + ate(i.devolvido + i.devolver) - ate(i.devolvido);
  }, 0));
}

/** O desconto em R$: o informado, ou o % sobre os produtos */
export const descontoEmReais = (valorProdutos: number, d: { valor?: number | null; percentual?: number | null }) =>
  d.percentual != null ? centavos((valorProdutos * d.percentual) / 100) : centavos(d.valor ?? 0);

/** As parcelas: valores (a última com a sobra dos centavos) e vencimentos a partir do primeiro (AAAA-MM-DD) */
export function parcelasDoRecebimento(total: number, n: number, primeiro: string, intervalo: Intervalo): { valor: number; vencimento: string }[] {
  const valores = dividir(total, n);
  return valores.map((valor, k) => ({ valor, vencimento: intervalo === "mensal" ? somarMeses(primeiro, k) : somarDias(primeiro, intervalo * k) }));
}

/**
 * Quanto abater de cada parcela em aberto na devolução: da ÚLTIMA para a primeira, até o saldo de cada uma.
 * `falta` > 0 = o valor devolvido passou do que ainda está em aberto (as parcelas já foram pagas).
 */
export function abaterParcelas(abertas: readonly { id: string; saldoRestante: number }[], valor: number): { abatimentos: { id: string; valor: number }[]; falta: number } {
  let resto = centavos(valor);
  const abatimentos: { id: string; valor: number }[] = [];
  for (const p of [...abertas].reverse()) {
    if (resto <= 0) break;
    const v = centavos(Math.min(resto, p.saldoRestante));
    if (v > 0) { abatimentos.push({ id: p.id, valor: v }); resto = centavos(resto - v); }
  }
  return { abatimentos, falta: Math.max(0, resto) };
}

/* ───────── Corpo das rotas ───────── */
const numero = (msg: string) => z.preprocess((v) => {
  if (typeof v === "string") { const t = v.trim(); if (!t) return undefined; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); }
  return v;
}, z.number({ required_error: msg, invalid_type_error: msg }).finite(msg));
const valorOpcional = (rotulo: string) => numero(`${rotulo} inválido.`).refine((n) => n >= 0, `${rotulo} não pode ser negativo. Informe zero ou mais.`).optional();
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o vencimento da primeira parcela.");
const idOpcional = z.string().max(64).optional().nullable();

export const recebimentoSchema = z.object({
  itens: z.array(z.object({
    pedidoItemId: z.string().min(1),
    quantidade: numero("Informe a quantidade recebida.").refine((n) => n >= 0, "A quantidade não pode ser negativa. Informe zero ou mais."),
    valorUnitario: numero("Informe o preço do item.").refine((n) => n >= 0, "O preço não pode ser negativo. Informe zero ou mais."),
    /** Quanto passou do que faltava, como a tela mostrou a quem recebeu: o pedido sobe junto */
    aMais: numero("Informe a quantidade a mais.").refine((n) => n >= 0, "A quantidade a mais não pode ser negativa. Informe zero ou mais.").optional(),
  }).strict()).min(1, "Informe ao menos um item."),
  frete: valorOpcional("Frete"), seguro: valorOpcional("Seguro"), impostos: valorOpcional("Impostos"), outrasDespesas: valorOpcional("Outras despesas"),
  desconto: valorOpcional("Desconto"),
  descontoPercentual: numero("Desconto inválido. Confira o campo.").refine((n) => n >= 0 && n <= 100, "O desconto em % vai de 0 a 100.").optional(),
  parcelas: z.number().int().min(1, "Ao menos 1 parcela.").max(MAX_PARCELAS_RECEBIMENTO, `No máximo ${MAX_PARCELAS_RECEBIMENTO} parcelas.`).default(1),
  /** Com `planoParcelas`, não precisa */
  primeiroVencimento: dia.optional(),
  /** Nova compra: cada parcela com o vencimento e o valor próprios (vale no lugar de parcelas + 1º vencimento + intervalo) */
  planoParcelas: parcelasSchema.optional(),
  /** Quando chegou ("AAAA-MM-DD" e "HH:MM"); sem a data, agora */
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de recebimento.").optional(),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe a hora de recebimento.").optional(),
  /** Sem mandar, valem os do pedido e, sem eles, o padrão do fornecedor (categoria e centro) e a conta padrão */
  formaPagamento: z.enum(FORMAS_PAGAMENTO).optional().nullable(),
  contaBancariaId: idOpcional, categoriaId: idOpcional, centroCustoId: idOpcional,
  /** Não gerar conta a pagar (sem mandar, vale o do pedido) */
  gerarFinanceiro: z.boolean().optional(),
  /** "mensal" (padrão) ou o número de dias entre as parcelas */
  intervalo: z.union([z.literal("mensal"), z.number().int().min(1).max(365)]).default("mensal"),
  observacao: z.string().trim().max(500, "Observação: no máximo 500 caracteres.").optional(),
}).strict().refine((d) => !!d.planoParcelas || !!d.primeiroVencimento || d.gerarFinanceiro === false, { message: "Informe o vencimento da primeira parcela.", path: ["primeiroVencimento"] });
export type CorpoRecebimento = z.infer<typeof recebimentoSchema>;

export const devolucaoFornecedorSchema = z.object({
  itens: z.array(z.object({
    itemId: z.string().min(1),
    quantidade: numero("Informe a quantidade devolvida.").refine((n) => n >= 0, "A quantidade não pode ser negativa. Informe zero ou mais."),
  }).strict()).min(1, "Informe ao menos um item."),
  motivo: z.string({ required_error: "Informe o motivo da devolução." }).trim().min(3, "Informe o motivo da devolução.").max(500, "Motivo: no máximo 500 caracteres."),
}).strict();
export type CorpoDevolucaoFornecedor = z.infer<typeof devolucaoFornecedorSchema>;

export function mensagemRecebimento(e: z.ZodError) {
  const i = e.issues[0];
  if (!i) return "Dados inválidos. Confira os campos e tente de novo.";
  if (i.code === "unrecognized_keys") return `Campo não permitido: ${i.keys.join(", ")}.`;
  return i.message;
}
