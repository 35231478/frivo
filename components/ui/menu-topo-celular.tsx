"use client";

import { MenuAcoes } from "@/components/ui/menu-acoes";

/**
 * O ⋮ do topo no celular: o botão principal fica à vista e as outras ações da tela entram aqui, como no Extrato
 * (docs/financeiro/regua-conta-azul.md, parte do celular). Vem depois do botão principal; do tablet para cima some, e as
 * ações voltam a ser botões.
 */
export function MenuTopoCelular({ children, largura = "min-w-64" }: { children: (fechar: () => void) => React.ReactNode; largura?: string }) {
  return (
    <div className="md:hidden shrink-0" data-menu-topo-celular>
      <MenuAcoes rotulo="Mais opções" largura={largura}>{children}</MenuAcoes>
    </div>
  );
}
