import { chaveHojeBR } from "@/lib/fuso";

/**
 * D-14 (como no Conta Azul, "baixa em data futura"): o pagamento ou recebimento não pode ter data futura. A mesma regra
 * na importação, no Informar recebimento ou pagamento, na baixa em lote e na API. O que ainda vai ser pago fica em
 * aberto, com o vencimento ou a previsão.
 */
export const baixaFutura = (dia: string | null | undefined, hoje: string = chaveHojeBR()) => !!dia && dia.slice(0, 10) > hoje;
export const msgBaixaFutura = (campo: string) => `${campo}: não pode ser uma data futura (o que ainda não foi pago fica sem esta data).`;
