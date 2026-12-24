"use client";

import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, CircleDollarSign, History, Scale, ShoppingCart } from "lucide-react";
import { hrefComprar } from "@/lib/compras/sugestao-compra";
import { AcoesComBotao, ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";

/**
 * O menu Ações de um produto no estoque, como no Conta Azul: Adicionar entrada, saída e ajuste de custo médio, e Ver
 * histórico de movimentações. A transferência e o ajuste de saldo são do Frivo. Quem só vê o estoque tem o histórico.
 */
export function AcoesProdutoEstoque({ id, nome, podeLancar, veCusto, podeComprar, comBotao }: {
  id: string; nome: string; podeLancar: boolean; veCusto: boolean;
  /** Compras › Gerenciar: a compra nova já com este produto */
  podeComprar?: boolean;
  /** Na tabela, "Ações ▾"; nos cartões do celular, o ⋮ */
  comBotao?: boolean;
}) {
  const nova = (tipo: string) => `/estoque/movimentacoes/nova?tipo=${tipo}&produto=${id}`;
  const menu = (
    <MenuAcoes rotulo={`Ações de ${nome}`} dadosGatilho={{ "data-acoes-produto": id }}>
      {(fechar) => (
        <>
          {podeLancar && (
            <>
              <ItemMenu id="entrada" icone={ArrowDownToLine} href={nova("ENTRADA")} onClick={fechar}>Adicionar entrada</ItemMenu>
              <ItemMenu id="saida" icone={ArrowUpFromLine} href={nova("SAIDA")} onClick={fechar}>Adicionar saída</ItemMenu>
              <ItemMenu id="transferencia" icone={ArrowLeftRight} href={nova("TRANSFERENCIA")} onClick={fechar}>Adicionar transferência</ItemMenu>
              {veCusto && <ItemMenu id="custo" icone={CircleDollarSign} href={nova("CUSTO_MEDIO")} onClick={fechar}>Adicionar ajuste de custo médio</ItemMenu>}
              <ItemMenu id="ajuste" icone={Scale} href={nova("AJUSTE")} onClick={fechar}>Adicionar ajuste de saldo</ItemMenu>
              <SeparadorMenu />
            </>
          )}
          {podeComprar && <ItemMenu id="comprar" icone={ShoppingCart} href={hrefComprar([id])} onClick={fechar}>Comprar</ItemMenu>}
          <ItemMenu id="historico" icone={History} href={`/estoque/${id}`} onClick={fechar}>Ver histórico de movimentações</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
  return comBotao ? <AcoesComBotao>{menu}</AcoesComBotao> : menu;
}
