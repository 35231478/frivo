/**
 * O tipo do serviço, como no Conta Azul: prestado (vendido ao cliente), tomado (contratado de terceiros) ou os dois.
 * O serviço só tomado não entra nas escolhas de venda (orçamento, OS, contrato, medição, fatura e nota).
 */
export const TIPOS_SERVICO = ["PRESTADO", "TOMADO", "AMBOS"] as const;
export type TipoServico = (typeof TIPOS_SERVICO)[number];

export const LABEL_TIPO_SERVICO: Record<TipoServico, string> = { PRESTADO: "Prestado", TOMADO: "Tomado", AMBOS: "Prestado e tomado" };

/** Só os serviços que podem ser vendidos (sem o tipo gravado = prestado, como sempre) */
export const servicosVendidos = <T,>(itens: T[]): T[] => itens.filter((s) => (s as { tipo?: unknown }).tipo !== "TOMADO");

/** O filtro do banco para as escolhas de venda */
export const SERVICO_VENDIDO = { tipo: { not: "TOMADO" } };
