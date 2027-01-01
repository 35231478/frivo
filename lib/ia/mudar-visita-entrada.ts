/** Frivo IA, remarcar e trocar o técnico: o que o modelo manda para preparar o cartão (nomes e datas, nunca ids) */
import { z } from "zod";
import { textoCurto } from "@/lib/ia/base";

const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");

/** De que visita a pessoa fala: o número da OS ou o cliente, e o que ela disse de como a visita está hoje */
const QUAL_VISITA = {
  os: textoCurto(30).optional(), cliente: textoCurto(120).optional(), servico: textoCurto(120).optional(),
  visita: DIA.optional(), visitaHora: HORA.optional(), sai: textoCurto(120).optional(), avisarCliente: z.boolean().optional(),
};
export const entradaAgenda = z.object({ ...QUAL_VISITA, data: DIA.optional(), hora: HORA.optional(), tecnico: textoCurto(120).optional() }).strict();
/** `dia` é o nome antigo de `visita` nesta ferramenta: continua valendo */
export const entradaTroca = z.object({ ...QUAL_VISITA, tecnico: textoCurto(120), dia: DIA.optional() }).strict();
export type EntradaMudanca = z.infer<typeof entradaAgenda>;

// Textos curtos de propósito: vão em todo pedido ao modelo, e contam no custo da pergunta
const texto = (description: string) => ({ type: "string", description });
const PROPS_VISITA = {
  os: texto("Número, se dito"), cliente: texto("Se dito"), servico: texto("Se dito"), visita: texto("Dia atual, AAAA-MM-DD, se dito"), visitaHora: texto("Hora atual, se dita"),
  sai: texto("Quem iria, se dito"), avisarCliente: { type: "boolean" },
};

export const DESCRICAO_AGENDA = "Prepara o novo dia, a nova hora ou os dois de uma visita, e o novo técnico se dito junto. Serve só com o cliente, sem consultar antes.";
export const SCHEMA_AGENDA = {
  type: "object",
  properties: { ...PROPS_VISITA, data: texto("Novo dia, AAAA-MM-DD"), hora: texto("Nova hora, HH:MM"), tecnico: texto("Quem passa a ir") },
  required: [],
};
export const DESCRICAO_TROCA = 'Prepara a troca de quem vai numa visita, sem mudar o dia ("quem vai é o Bruno"). Serve só com o cliente.';
export const SCHEMA_TROCA = { type: "object", properties: { ...PROPS_VISITA, tecnico: texto("Quem passa a ir") }, required: ["tecnico"] };
