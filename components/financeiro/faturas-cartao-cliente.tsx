"use client";

import { FaturasCartao, type FaturasCartaoProps } from "@/components/financeiro/faturas-cartao";

/**
 * A aba Faturas do cartão como componente de cliente que recebe dados (como as outras abas do detalhe da conta). Feita
 * no servidor, a marcação grande da fatura ia dentro do JanelasConciliacao (cliente), e o Next 15.5 não trocava a tela:
 * o clique na aba, nas setas e no histórico e o refresh depois de pagar a fatura ficavam parados. Os links de cada
 * fatura são montados aqui (função não atravessa do servidor para o cliente).
 */
export const hrefFaturaCartao = (cartaoId: string, mes: string) =>
  `/financeiro/contas-financeiras/${encodeURIComponent(cartaoId)}?aba=faturas&fatura=${mes}`;

export function FaturasCartaoCliente({ cartaoId, ...props }: Omit<FaturasCartaoProps, "hrefFatura"> & { cartaoId: string }) {
  return <FaturasCartao {...props} hrefFatura={(mes) => hrefFaturaCartao(cartaoId, mes)} />;
}
