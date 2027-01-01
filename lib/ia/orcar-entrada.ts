/** Frivo IA, "Orçamento pela conversa": o que o modelo manda para preparar o cartão (nomes e números ditos, nunca ids) */
import { z } from "zod";
import { textoCurto } from "@/lib/ia/base";
import { LIMITE_CONDICAO, MAX_ITENS_ORCAR, PRECO_MAX } from "@/lib/ia/orcar";

const valorZ = z.number().positive().max(PRECO_MAX).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Valor com até 2 casas");

export const entradaOrcar = z.object({
  cliente: textoCurto(120), local: textoCurto(120).optional(),
  itens: z.array(z.object({
    descricao: textoCurto(200), quantidade: z.number().positive().max(9999).optional(), valor: valorZ.optional(), metros: z.number().positive().max(999).optional(), produto: z.boolean().optional(),
  }).strict()).min(1).max(MAX_ITENS_ORCAR),
  prazo: textoCurto(LIMITE_CONDICAO).optional(), garantia: textoCurto(LIMITE_CONDICAO).optional(),
}).strict(); // campo a mais (empresaId, usuarioId) é recusado, não ignorado
export type EntradaOrcar = z.infer<typeof entradaOrcar>;

export const DESCRICAO_ORCAR =
  "Prepara um orçamento ou proposta num cartão editável, em rascunho. Serve também para o pedido sem a palavra orçamento: serviço, quantidade e cliente (\"instalação de 3 splits na clínica\"). Preço, prazo e garantia que não foram ditos ficam fora, sem perguntar. Entrada e parcelas ditas entram sozinhas no cartão. Com dia de visita ou técnico, é preparar_os. Só PREPARA.";

export const SCHEMA_ORCAR = {
  type: "object",
  properties: {
    cliente: { type: "string", description: "Nome, fantasia ou CNPJ/CPF" },
    local: { type: "string", description: "Local do cliente, se dito" },
    itens: {
      type: "array", description: "Um por serviço ou produto",
      items: {
        type: "object",
        properties: {
          descricao: { type: "string", description: "O serviço com tipo e capacidade do aparelho, sem quantidade nem cliente" },
          quantidade: { type: "number" }, valor: { type: "number", description: "Preço de UMA unidade, só o dito. 12 mil BTU não é preço" },
          metros: { type: "number", description: "Metros de linha de cada unidade" }, produto: { type: "boolean", description: "Venda de aparelho, peça ou material" },
        },
        required: ["descricao"],
      },
    },
    prazo: { type: "string", description: "Prazo de execução, só o dito" },
    garantia: { type: "string", description: "Garantia do serviço, só a dita" },
  },
  required: ["cliente", "itens"],
};
