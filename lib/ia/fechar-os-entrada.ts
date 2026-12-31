/** Frivo IA, "Fechar a OS falando": o que o modelo manda para preparar o cartão (nomes, números e datas, nunca ids) */
import { z } from "zod";
import { textoCurto } from "@/lib/ia/base";
import { MAX_MATERIAIS_FECHAR, QUANTIDADE_MAX } from "@/lib/ia/fechar-os";

/** Concluir entra sempre; os outros, só os que a pessoa pediu */
export const PEDIDOS_FECHAR = ["faturar", "boleto", "nota", "relatorio"] as const;
const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");

export const entradaFechar = z.object({
  os: textoCurto(30).optional(),
  cliente: textoCurto(120).optional(),
  qual: textoCurto(120).optional(),
  dia: DIA.optional(),
  passos: z.array(z.enum(PEDIDOS_FECHAR)).max(4).optional(),
  materiais: z.array(z.object({
    nome: textoCurto(120), quantidade: z.number().positive().max(QUANTIDADE_MAX).optional(), unidade: textoCurto(20).optional(),
  }).strict()).max(MAX_MATERIAIS_FECHAR).optional(),
  vencimento: DIA.optional(),
  enviarBoleto: z.boolean().optional(),
}).strict(); // campo a mais (empresaId, usuarioId) é recusado, não ignorado
export type EntradaFechar = z.infer<typeof entradaFechar>;

export const DESCRICAO_FECHAR =
  "Fecha, conclui ou encerra uma OS num cartão só, com material usado, fatura (e parcelas), boleto, nota e relatório pedidos juntos. Só PREPARA.";

export const SCHEMA_FECHAR = {
  type: "object",
  properties: {
    os: { type: "string", description: "Número" },
    cliente: { type: "string" },
    qual: { type: "string", description: "Serviço ou técnico, se dito" },
    dia: { type: "string", description: "Da visita, AAAA-MM-DD" },
    passos: { type: "array", items: { type: "string", enum: [...PEDIDOS_FECHAR] }, description: "Só os pedidos" },
    materiais: {
      type: "array",
      items: { type: "object", properties: { nome: { type: "string" }, quantidade: { type: "number" }, unidade: { type: "string" } }, required: ["nome"] },
    },
    vencimento: { type: "string", description: "AAAA-MM-DD" },
    enviarBoleto: { type: "boolean", description: "Mandar ao cliente" },
  },
  required: [],
};
