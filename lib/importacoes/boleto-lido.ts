/**
 * IMPORTAÇÕES › o boleto lido vai para a conta: a linha digitável e o código de barras, como no Nova despesa e na nota de
 * compra. Sem eles, a conta nasce sem o que copiar na hora de pagar, e o mesmo boleto que chega depois por outro caminho
 * não é reconhecido.
 */
import { lerBoleto } from "@/lib/financeiro/boleto";
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";

export interface BoletoLido { linhaDigitavel: string; codigoBarrasBoleto: string }

/**
 * O boleto da leitura para gravar numa conta. `valorDaConta`: só entra se o boleto é desse valor (o arquivo com vários
 * lançamentos: cada compra da fatura do cartão pode trazer o boleto da fatura inteira). Dígito errado: null.
 */
export function boletoLido(l: Pick<LeituraDocumento, "linhaDigitavel" | "codigoBarras"> | null | undefined, valorDaConta?: number | null): BoletoLido | null {
  const r = l ? lerBoleto(l.linhaDigitavel ?? l.codigoBarras) : null;
  if (!r?.ok) return null;
  if (valorDaConta != null && r.boleto.valor != null && Math.abs(r.boleto.valor - valorDaConta) > 0.005) return null;
  return { linhaDigitavel: r.boleto.linhaDigitavel, codigoBarrasBoleto: r.boleto.codigoBarras };
}
