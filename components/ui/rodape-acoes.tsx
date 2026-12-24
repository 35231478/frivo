"use client";

import { Children, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { MenuAcoes } from "@/components/ui/menu-acoes";
import { cn } from "@/lib/utils";
import { SairDaTela } from "@/components/ui/tela-cheia";

/**
 * A fileira de ações do registro aberto em tela cheia (docs/financeiro/regua-das-telas.md): Voltar à esquerda; à direita
 * Outras ações, Editar e, por último, a ação principal. Vai dentro de `<RodapeTelaCheia>`. No celular o X do topo já
 * volta: o espaço fica para as ações, e o Voltar só aparece quando não há nenhuma. Três ações que não cabem na largura do
 * celular descem para a linha de baixo: nenhuma sai da tela.
 */
export function RodapeAcoes({ children, dados }: { children: ReactNode; dados?: Record<`data-${string}`, string> }) {
  const acoes = Children.toArray(children).length;
  const temAcao = acoes > 0;
  return (
    <div className="flex items-center justify-between gap-2" data-rodape-acoes {...dados}>
      <span className={temAcao ? "hidden sm:block" : undefined}><SairDaTela rotulo="Voltar" /></span>
      <div className={cn("ml-auto flex items-center justify-end gap-2", acoes > 2 && "max-sm:flex-wrap")}>{children}</div>
    </div>
  );
}

/** O menu "Outras ações" do rodapé, só com texto */
export function OutrasAcoes({ children, ocupado, dados }: { children: (fechar: () => void) => ReactNode; ocupado?: boolean; dados?: Record<`data-${string}`, string> }) {
  return (
    <MenuAcoes rotulo="Outras ações" largura="min-w-60" semIcones ocupado={ocupado} classeGatilho="btn-secondary whitespace-nowrap" dadosGatilho={{ "data-outras-acoes": "", ...dados }}
      gatilho={<>Outras ações <ChevronDown className="w-4 h-4" aria-hidden /></>}>
      {children}
    </MenuAcoes>
  );
}
