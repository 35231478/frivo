/**
 * NF-e de produto (PR3): a validação do que a tela manda (proposta, emissão e reenvio). Só o formato: o servidor refaz
 * itens, tributação e totais a partir da origem e das regras fiscais.
 */
import { z } from "zod";

const numero = (msg: string) => z.coerce.number({ invalid_type_error: msg }).refine((v) => Number.isFinite(v), msg);
const texto = (max: number, msg: string) => z.string().max(max, msg).nullish().transform((v) => v?.trim() || null);
const opcionalNumero = (msg: string) => z.union([z.literal(""), z.null(), z.undefined(), numero(msg)]).transform((v) => (v === "" || v == null ? null : Number(v)));

export const transporteSchema = z.object({
  modalidadeFrete: z.coerce.number().int().default(9),
  transpNome: texto(120, "Nome da transportadora: até 120 caracteres."),
  transpCpfCnpj: texto(18, "CPF/CNPJ da transportadora inválido."),
  transpInscricaoEstadual: texto(20, "Inscrição estadual da transportadora: até 20 caracteres."),
  transpEndereco: texto(120, "Endereço da transportadora: até 120 caracteres."),
  transpCidade: texto(60, "Cidade da transportadora: até 60 caracteres."),
  transpUf: texto(2, "UF da transportadora: duas letras."),
  volumesQuantidade: opcionalNumero("Quantidade de volumes inválida."),
  volumesEspecie: texto(60, "Espécie dos volumes: até 60 caracteres."),
  pesoLiquido: opcionalNumero("Peso líquido inválido."),
  pesoBruto: opcionalNumero("Peso bruto inválido."),
});

const linhaSchema = z.object({
  produtoId: z.string().min(1, "Escolha o produto."),
  quantidade: numero("Quantidade inválida.").refine((v) => v > 0, "A quantidade precisa ser maior que zero."),
  valorUnitario: numero("Preço inválido.").refine((v) => v > 0, "O preço precisa ser maior que zero."),
});

const corpo = {
  naturezaId: z.string().nullish(),
  linhas: z.array(linhaSchema).max(200, "Até 200 produtos por nota.").optional(),
  // ausentes: zero na emissão; no reenvio, o que estava na nota
  valorFrete: numero("Valor do frete inválido.").refine((v) => v >= 0, "O frete não pode ser negativo.").optional(),
  valorDesconto: numero("Valor do desconto inválido.").refine((v) => v >= 0, "O desconto não pode ser negativo.").optional(),
  transporte: transporteSchema.optional(),
  informacoesComplementares: z.string().max(2000, "Informações complementares: até 2.000 caracteres.").nullish(),
};

export const entradaNfeSchema = z.object({
  origem: z.object({ tipo: z.enum(["RECEITA", "ORCAMENTO"]), id: z.string().min(1) }),
  serieId: z.string().nullish(),
  ...corpo,
});

export const reenvioNfeSchema = z.object(corpo);

/** Lote (PR3b): só as origens; cada nota sai com o que a emissão avulsa sugere */
export const loteNfeSchema = z.object({
  origens: z.array(z.object({ tipo: z.enum(["RECEITA", "ORCAMENTO"]), id: z.string().min(1) }), { invalid_type_error: "Selecione as receitas da nota." })
    .min(1, "Selecione as receitas da nota."),
});

/** A primeira mensagem de erro da validação, para a tela */
export const erroDaValidacao = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.";
