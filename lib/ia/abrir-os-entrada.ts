/** Frivo IA, "Abrir OS falando": o que o modelo manda para preparar a OS (nomes e datas, nunca ids). Só o cliente é obrigatório */
import { z } from "zod";
import { textoCurto } from "@/lib/ia/base";
import { PRIORIDADES_OS } from "@/lib/ia/abrir-os";

export const entradaOs = z.object({
  cliente: textoCurto(120),
  descricao: z.string().trim().min(5, "Descreva o serviço com pelo menos 5 letras").max(2000).optional(),
  local: textoCurto(120).optional(),
  equipamentos: z.array(textoCurto(160)).max(20).optional(),
  tipo: textoCurto(120).optional(),
  tecnico: textoCurto(120).optional(),
  outrosTecnicos: z.array(textoCurto(120)).max(10).optional(),
  equipe: textoCurto(120).optional(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD").optional(),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM").optional(),
  prioridade: z.enum(PRIORIDADES_OS).optional(),
  avisarCliente: z.boolean().optional(),
}).strict(); // campo a mais (empresaId, usuarioId) é recusado, não ignorado

export const DESCRICAO_PREPARAR_OS =
  "Prepara uma nova OS num cartão editável, para a pessoa confirmar na tela. Só PREPARA. Mande o que ela disse, com as palavras dela.";

export const SCHEMA_PREPARAR_OS = {
  type: "object",
  properties: {
    cliente: { type: "string", description: "Nome, nome fantasia ou CNPJ/CPF do cliente" },
    descricao: { type: "string", description: "O serviço ou o problema" },
    local: { type: "string", description: "Local do cliente" },
    equipamentos: { type: "array", items: { type: "string" }, description: "Os citados (ex.: split da recepção)" },
    tipo: { type: "string", description: "Tipo de OS" },
    tecnico: { type: "string", description: "Responsável" },
    outrosTecnicos: { type: "array", items: { type: "string" } },
    equipe: { type: "string" },
    data: { type: "string", description: "Dia da visita, AAAA-MM-DD" },
    hora: { type: "string", description: "HH:MM (obrigatória com data)" },
    prioridade: { type: "string", enum: [...PRIORIDADES_OS] },
    avisarCliente: { type: "boolean", description: "Pediu para avisar o cliente" },
  },
  required: ["cliente"],
};
