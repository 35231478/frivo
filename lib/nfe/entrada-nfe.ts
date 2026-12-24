/**
 * NF-e de produto (PR3): a validação do que a tela manda (proposta, emissão e reenvio). Só o formato: o servidor refaz
 * itens, tributação e totais a partir da origem e das regras fiscais.
 */
import { z } from "zod";

const numero = (msg: string) => z.coerce.number({ invalid_type_error: msg }).refine((v) => Number.isFinite(v), msg);
const texto = (max: number, msg: string) => z.string().max(max, msg).nullish().transform((v) => v?.trim() || null);
const opcionalNumero = (msg: string) => z.union([z.literal(""), z.null(), z.undefined(), numero(msg)]).transform((v) => (v === "" || v == null ? null : Number(v)));

/**
 * Caçada FC3-10: o tamanho das colunas da nota. Antes, frete de 1e10, quantidade de 1e8 ou 3 bilhões de volumes
 * passavam pela prévia sem pendência e a emissão caía com erro 500 (estouro do campo no banco).
 */
export const MAX_VALOR_NFE = 9_999_999_999;
export const MAX_QTD_NFE = 99_999_999;
const MAX_VOLUMES_NFE = 999_999;
const MAX_PESO_NFE = 999_999_999;
export const MSG_NFE_ALTA_DEMAIS = "Valor alto demais para a nota: confira os números.";

export const transporteSchema = z.object({
  modalidadeFrete: z.coerce.number().int().default(9),
  transpNome: texto(120, "Nome da transportadora: até 120 caracteres."),
  transpCpfCnpj: texto(18, "CPF/CNPJ da transportadora inválido."),
  transpInscricaoEstadual: texto(20, "Inscrição estadual da transportadora: até 20 caracteres."),
  transpEndereco: texto(120, "Endereço da transportadora: até 120 caracteres."),
  transpCidade: texto(60, "Cidade da transportadora: até 60 caracteres."),
  transpUf: texto(2, "UF da transportadora: duas letras."),
  volumesQuantidade: opcionalNumero("Quantidade de volumes inválida.")
    .refine((v) => v == null || (Number.isInteger(v) && v >= 0 && v <= MAX_VOLUMES_NFE), "Quantidade de volumes: um número inteiro de 0 a 999.999."),
  volumesEspecie: texto(60, "Espécie dos volumes: até 60 caracteres."),
  pesoLiquido: opcionalNumero("Peso líquido inválido.").refine((v) => v == null || (v >= 0 && v <= MAX_PESO_NFE), "Peso líquido inválido."),
  pesoBruto: opcionalNumero("Peso bruto inválido.").refine((v) => v == null || (v >= 0 && v <= MAX_PESO_NFE), "Peso bruto inválido."),
});

const linhaSchema = z.object({
  produtoId: z.string().min(1, "Escolha o produto."),
  quantidade: numero("Quantidade inválida.").refine((v) => v > 0, "A quantidade precisa ser maior que zero.").refine((v) => v <= MAX_QTD_NFE, MSG_NFE_ALTA_DEMAIS),
  valorUnitario: numero("Preço inválido.").refine((v) => v > 0, "O preço precisa ser maior que zero.").refine((v) => v <= MAX_VALOR_NFE, MSG_NFE_ALTA_DEMAIS),
}).refine((l) => l.quantidade * l.valorUnitario <= MAX_VALOR_NFE, { message: MSG_NFE_ALTA_DEMAIS, path: ["valorUnitario"] });

const corpo = {
  naturezaId: z.string().nullish(),
  linhas: z.array(linhaSchema).max(200, "Até 200 produtos por nota.").optional(),
  // ausentes: zero na emissão; no reenvio, o que estava na nota
  valorFrete: numero("Valor do frete inválido.").refine((v) => v >= 0, "O frete não pode ser negativo.").refine((v) => v <= MAX_VALOR_NFE, MSG_NFE_ALTA_DEMAIS).optional(),
  valorDesconto: numero("Valor do desconto inválido.").refine((v) => v >= 0, "O desconto não pode ser negativo.").refine((v) => v <= MAX_VALOR_NFE, MSG_NFE_ALTA_DEMAIS).optional(),
  transporte: transporteSchema.optional(),
  informacoesComplementares: z.string().max(2000, "Informações complementares: até 2.000 caracteres.").nullish(),
};

/** O total da nota (produtos + frete) cabe na coluna */
const totalCabe = (c: { linhas?: { quantidade: number; valorUnitario: number }[]; valorFrete?: number }) =>
  (c.linhas ?? []).reduce((t, l) => t + l.quantidade * l.valorUnitario, 0) + (c.valorFrete ?? 0) <= MAX_VALOR_NFE;
const TOTAL_ALTO = { message: MSG_NFE_ALTA_DEMAIS, path: ["linhas"] };

export const entradaNfeSchema = z.object({
  origem: z.object({ tipo: z.enum(["RECEITA", "ORCAMENTO"]), id: z.string().min(1) }),
  serieId: z.string().nullish(),
  ...corpo,
}).refine(totalCabe, TOTAL_ALTO);

export const reenvioNfeSchema = z.object(corpo).refine(totalCabe, TOTAL_ALTO);

/** NF-e avulsa de compra e de remessa: só o formato; o que falta escolher volta do servidor, item a item */
export const avulsaNfeSchema = z.object({
  tipo: z.enum(["COMPRA", "REMESSA"]),
  pessoa: z.object({ tipo: z.enum(["CLIENTE", "FORNECEDOR"]), id: z.string().max(60) }),
  naturezaNome: z.string().max(200),
  consumidorFinal: z.boolean().nullable(),
  ibscbsClassTrib: z.string().max(10).nullish(),
  serieId: z.string().nullish(),
  itens: z.array(z.object({
    produtoId: z.string().max(60),
    quantidade: numero("Quantidade inválida.").refine((v) => v >= 0, "Quantidade inválida.").refine((v) => v <= MAX_QTD_NFE, MSG_NFE_ALTA_DEMAIS),
    valorUnitario: numero("Preço inválido.").refine((v) => v >= 0, "Preço inválido.").refine((v) => v <= MAX_VALOR_NFE, MSG_NFE_ALTA_DEMAIS),
    cfop: z.string().max(10), csosn: z.string().max(5), cstPis: z.string().max(5), cstCofins: z.string().max(5),
    aliquotaCreditoSn: numero("Alíquota do crédito inválida.").nullish(),
  })).max(200, "Até 200 produtos por nota."),
  valorFrete: corpo.valorFrete, valorDesconto: corpo.valorDesconto, transporte: corpo.transporte, informacoesComplementares: corpo.informacoesComplementares,
}).refine((c) => totalCabe({ linhas: c.itens, valorFrete: c.valorFrete }), TOTAL_ALTO);

/** Lote (PR3b): só as origens; cada nota sai com o que a emissão avulsa sugere */
export const loteNfeSchema = z.object({
  origens: z.array(z.object({ tipo: z.enum(["RECEITA", "ORCAMENTO"]), id: z.string().min(1) }), { invalid_type_error: "Selecione as receitas da nota." })
    .min(1, "Selecione as receitas da nota."),
});

/** A primeira mensagem de erro da validação, para a tela */
export const erroDaValidacao = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.";
