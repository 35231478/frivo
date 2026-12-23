"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, CircleDollarSign, Scale } from "lucide-react";
import { BotaoNovo, type AcaoLista } from "@/components/listagem/cabecalho-lista";

/**
 * Nova movimentação ▾ (padrão Conta Azul): a tela cheia da movimentação, com o tipo na seta. Entrada, saída e ajuste de
 * custo médio como lá; a transferência e o ajuste de saldo são do Frivo. `produtoId`: já com o produto escolhido.
 */
export function NovaMovimentacao({ veCusto, produtoId }: { veCusto: boolean; produtoId?: string }) {
  const nova = (tipo: string) => `/estoque/movimentacoes/nova?tipo=${tipo}${produtoId ? `&produto=${produtoId}` : ""}`;
  const opcoes: AcaoLista[] = [
    { id: "entrada", rotulo: "Entrada", icone: ArrowDownToLine, href: nova("ENTRADA") },
    { id: "saida", rotulo: "Saída", icone: ArrowUpFromLine, href: nova("SAIDA") },
    { id: "transferencia", rotulo: "Transferência", icone: ArrowLeftRight, href: nova("TRANSFERENCIA") },
    ...(veCusto ? [{ id: "custo", rotulo: "Ajuste de custo médio", icone: CircleDollarSign, href: nova("CUSTO_MEDIO") }] : []),
    { id: "ajuste", rotulo: "Ajuste de saldo", icone: Scale, href: nova("AJUSTE") },
  ];
  return <BotaoNovo rotulo="Nova movimentação" href={nova("ENTRADA")} opcoes={opcoes} dados={{ "data-nova-movimentacao": "" }} />;
}
