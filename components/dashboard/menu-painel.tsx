"use client";

import { FileBarChart } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";

export type ItemMenuPainel = { id: string; rotulo: string; href: string };

/** O menu ⋮ no canto de um cartão do painel (o ··· do Conta Azul): os relatórios que detalham o gráfico */
export function MenuPainel({ id, titulo, itens }: { id: string; titulo: string; itens: ItemMenuPainel[] }) {
  if (!itens.length) return null;
  return (
    <div className="-my-2"><MenuAcoes rotulo={`Relatórios: ${titulo}`} dadosGatilho={{ "data-menu-painel": id }}>
      {(fechar) => itens.map((i) => <ItemMenu key={i.id} id={i.id} icone={FileBarChart} href={i.href} onClick={fechar}>{i.rotulo}</ItemMenu>)}
    </MenuAcoes></div>
  );
}
