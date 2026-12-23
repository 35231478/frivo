/**
 * Reajuste do preço de uma assinatura (regras puras, sem banco). Decisão do Edione: no fim do preço garantido nada muda
 * sozinho. O preço só muda quando o dono do Frivo agenda um reajuste para a empresa, com aviso por e-mail aos
 * administradores 30 dias antes da 1ª fatura com o valor novo. A faixa do topo mostra o reajuste nesses 30 dias.
 * O valor no Asaas muda 7 dias antes (como no fim do desconto), só nas faturas que vencem a partir da data.
 */
import { dataBR, reais } from "@/lib/assinatura/regras";
import { somarDias } from "@/lib/assinatura/cupons";

/** O aviso sai 30 dias antes da 1ª fatura com o valor novo; por isso a data é de hoje + 30 em diante. */
export const AVISO_REAJUSTE_DIAS = 30;
/** O valor da assinatura no Asaas muda 7 dias antes da 1ª fatura com o valor novo. */
export const APLICA_REAJUSTE_DIAS = 7;
/** O painel destaca quem tem o preço garantido terminando nos próximos 60 dias. */
export const GARANTIA_ACABANDO_DIAS = 60;

export interface ReajusteTela { data: string; valorCentavos: number; avisado: boolean }

/**
 * A primeira data aceita para o reajuste: hoje + 30 dias, e nunca antes do fim do preço garantido nem do desconto do
 * cupom (o desconto vale nas faturas que vencem antes de `descontoAte`).
 */
export function dataMinimaDoReajuste(hoje: string, precoGarantidoAte: string | null, descontoAte: string | null): string {
  const datas = [somarDias(hoje, AVISO_REAJUSTE_DIAS)];
  if (precoGarantidoAte) datas.push(somarDias(precoGarantidoAte, 1));
  if (descontoAte) datas.push(descontoAte);
  return datas.sort().at(-1)!;
}

/** O motivo de a data não valer (null = vale). */
export function motivoDaDataDoReajuste(data: string, hoje: string, precoGarantidoAte: string | null, descontoAte: string | null): string | null {
  if (precoGarantidoAte && data <= precoGarantidoAte) return `O preço está garantido até ${dataBR(precoGarantidoAte)}: escolha uma data depois disso.`;
  if (descontoAte && data < descontoAte) return `O desconto do cupom vale até ${dataBR(somarDias(descontoAte, -1))}: escolha uma data depois disso.`;
  if (data < somarDias(hoje, AVISO_REAJUSTE_DIAS)) return `O cliente é avisado 30 dias antes: escolha ${dataBR(somarDias(hoje, AVISO_REAJUSTE_DIAS))} ou depois.`;
  return null;
}

/** A faixa do topo nos 30 dias antes da 1ª fatura com o valor novo (null = sem faixa). */
export function textoDoReajuste(r: { data: string; valorCentavos: number } | null, hoje: string): string | null {
  if (!r || r.data <= hoje || r.data > somarDias(hoje, AVISO_REAJUSTE_DIAS)) return null;
  return `Novo valor da assinatura: ${reais(r.valorCentavos)} por mês nas faturas a partir de ${dataBR(r.data)}.`;
}

/** O preço garantido termina nos próximos 60 dias (hoje incluído)? */
export const garantiaAcabando = (precoGarantidoAte: string | null, hoje: string) =>
  !!precoGarantidoAte && precoGarantidoAte >= hoje && precoGarantidoAte <= somarDias(hoje, GARANTIA_ACABANDO_DIAS - 1);
