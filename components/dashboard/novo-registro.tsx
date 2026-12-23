"use client";

import { ArrowDownCircle, ArrowUpCircle, Calculator, ChevronDown, ClipboardList, FileSignature, Package, Plus, ShoppingCart, Truck, UserPlus, Wrench } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { HREF_NOVO, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { textoAtalho } from "@/lib/atalhos/novo";

const ITENS: Record<ItemNovo, { rotulo: string; href: string; icone: typeof Plus }> = {
  os: { rotulo: "Ordem de serviço", href: HREF_NOVO.os, icone: ClipboardList },
  orcamento: { rotulo: "Orçamento", href: HREF_NOVO.orcamento, icone: Calculator },
  cliente: { rotulo: "Cliente", href: HREF_NOVO.cliente, icone: UserPlus },
  contrato: { rotulo: "Contrato", href: HREF_NOVO.contrato, icone: FileSignature },
  fornecedor: { rotulo: "Fornecedor", href: HREF_NOVO.fornecedor, icone: Truck },
  produto: { rotulo: "Produto", href: HREF_NOVO.produto, icone: Package },
  servico: { rotulo: "Serviço", href: HREF_NOVO.servico, icone: Wrench },
  compra: { rotulo: "Compra", href: HREF_NOVO.compra, icone: ShoppingCart },
  receber: { rotulo: "Conta a receber", href: HREF_NOVO.receber, icone: ArrowDownCircle },
  pagar: { rotulo: "Conta a pagar", href: HREF_NOVO.pagar, icone: ArrowUpCircle },
};

/** O botão primário "Novo" com o menu (como o "+ Novo registro" do Conta Azul); cada item mostra o atalho de teclado (Alt+letra) */
export function NovoRegistro({ itens }: { itens: ItemNovo[] }) {
  if (!itens.length) return null;
  return (
    <MenuAcoes rotulo="Novo" largura="min-w-48" dadosGatilho={{ "data-acao": "novo-painel" }}
      classeGatilho="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-acento text-white text-sm font-medium hover:bg-acento-hover"
      gatilho={<><Plus className="w-4 h-4" aria-hidden /> Novo <ChevronDown className="w-4 h-4" aria-hidden /></>}>
      {(fechar) => itens.map((id) => (
        <ItemMenu key={id} id={`novo-${id}`} icone={ITENS[id].icone} href={ITENS[id].href} onClick={fechar} dados={{ "data-atalho": textoAtalho(id) }}>
          <span className="flex-1">{ITENS[id].rotulo}</span>
          <kbd className="hidden md:inline-block ml-4 text-[10px] font-medium text-ink-subtle border border-surface-border rounded px-1.5 py-0.5" aria-label={`Atalho: ${textoAtalho(id)}`}>{textoAtalho(id)}</kbd>
        </ItemMenu>
      ))}
    </MenuAcoes>
  );
}
