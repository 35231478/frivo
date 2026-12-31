"use client";

import { ArrowLeftRight, ClipboardCheck, Eye } from "lucide-react";
import { hrefTransferirParaVeiculo } from "@/lib/estoque/movimentacao-manual";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";

/** O menu Ações de um veículo em Estoque › Veículos: abrir o estoque dele, transferir e fazer o inventário */
export function AcoesVeiculoEstoque({ id, rotulo, podeTransferir, podeInventario, comBotao }: {
  id: string; rotulo: string; podeTransferir: boolean; podeInventario: boolean;
  /** Na tabela, "Ações ▾"; nos cartões do celular, o ⋮ */
  comBotao?: boolean;
}) {
  const menu = (
    <MenuAcoes rotulo={`Ações de ${rotulo}`} dadosGatilho={{ "data-acoes-veiculo": id }}>
      {(fechar) => (
        <>
          <ItemMenu id="abrir" icone={Eye} href={`/estoque/veiculos?veiculo=${id}`} onClick={fechar}>Ver estoque do veículo</ItemMenu>
          {podeTransferir && <ItemMenu id="transferir" icone={ArrowLeftRight} href={hrefTransferirParaVeiculo(id)} onClick={fechar}>Transferir</ItemMenu>}
          {podeInventario && <ItemMenu id="inventario" icone={ClipboardCheck} href={`/estoque/contagens/nova?veiculo=${id}`} onClick={fechar}>Novo inventário</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );
  return comBotao ? <AcoesComBotao>{menu}</AcoesComBotao> : menu;
}
