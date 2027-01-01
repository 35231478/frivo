/**
 * O valor do orçamento nas listas da OS. A venda recorrente mostra o valor de cada cobrança, o que o cliente lê e aprova
 * (com itens ou sem); os outros, o total. Puro.
 */
const num = (v: unknown) => Number(v ?? 0) || 0;

export function valorDoOrcamentoNaOs(o: { tipo?: string; totalGeral?: unknown; valorMensal?: unknown }): { valor: number; porCobranca: boolean } {
  const porCobranca = o.tipo === "PROPOSTA_CONTRATO" && num(o.valorMensal) > 0;
  return { valor: num(porCobranca ? o.valorMensal : o.totalGeral), porCobranca };
}
