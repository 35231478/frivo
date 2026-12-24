"use client";

import { LinkMenu } from "@/components/layout/link-menu";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { House, ClipboardList, CalendarDays, Calculator, Users, Menu } from "lucide-react";
import { ROTA_INICIO } from "@/lib/inicio/rota";

// "Início" é a tela inicial da pessoa (/inicio decide: calendário, painel…, lib/inicio). Não acende sozinho: quem
// acende é a aba da tela em que ela caiu (no Calendário, "Agenda")
const ITENS = [
  { href: ROTA_INICIO, icone: House, label: "Início", modulo: "dashboard" },
  { href: "/ordens", icone: ClipboardList, label: "OS", modulo: "ordens" },
  { href: "/calendario", icone: CalendarDays, label: "Agenda", modulo: "calendario" },
  { href: "/clientes", icone: Users, label: "Clientes", modulo: "clientes" },
];

const VENDEDOR = { href: "/orcamentos", icone: Calculator, label: "Orçamentos", modulo: "orcamentos" };

/**
 * Menu inferior fixo do mobile (lg:hidden). O botão "Mais" abre o drawer lateral
 * via o evento global ouvido pelo MobileShell. Itens seguem o RBAC, como a gaveta (I3).
 * Quem faz orçamento e não abre nem edita OS (o vendedor) tem Orçamentos no lugar da OS, que continua em Mais (24/12).
 */
export function MobileBottomNav() {
  const pathname = usePathname();
  const { pode } = usePermissoes();
  // A Agenda mostra as OS: pede também OS › Visualizar
  const vende = pode("orcamentos", "criar") && !pode("ordens", "criar") && !pode("ordens", "editar");
  const itens = ITENS.map((i) => (vende && i.modulo === "ordens" ? VENDEDOR : i)).filter((i) => pode(i.modulo) && (i.modulo !== "calendario" || pode("ordens")));

  return (
    <nav aria-label="Navegação principal" className="lg:hidden print:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-surface-border safe-bottom" data-barra-de-baixo>
      <div className={cn("grid", itens.length === 4 ? "grid-cols-5" : itens.length === 3 ? "grid-cols-4" : itens.length === 2 ? "grid-cols-3" : "grid-cols-2")}>
        {itens.map(({ href, icone: Icone, label }) => {
          const ativo = pathname === href || pathname.startsWith(href + "/");
          return (
            <LinkMenu
              key={href}
              href={href}
              aria-current={ativo ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 py-2 touch-target transition-colors",
                ativo ? "text-acento font-semibold" : "text-ink-muted hover:text-ink",
              )}
            >
              <Icone className="w-5 h-5" />
              <span className="text-[10px] font-medium">{label}</span>
            </LinkMenu>
          );
        })}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("frivo:toggle-menu"))}
          className="flex flex-col items-center justify-center gap-0.5 py-2 touch-target text-ink-muted hover:text-ink transition-colors"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium">Mais</span>
        </button>
      </div>
    </nav>
  );
}
