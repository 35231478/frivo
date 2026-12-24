"use client";

import { LinkMenu } from "@/components/layout/link-menu";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** `exata`: ativa só na própria rota (a aba "/estoque" não acende em "/estoque/veiculos") */
export interface AbaDaTela {
  href: string; label: string; exata?: boolean;
  /** A aba que é a mesma rota com um filtro: a página diz qual está aberta */
  ativa?: boolean;
}

/**
 * Duas telas que o menu junta num item só (16/12): cada rota continua a mesma e vira uma aba. A página passa só as
 * abas que a pessoa pode abrir (a permissão de cada tela fica igual); com uma aba só, a barra não aparece.
 */
export function AbasDaTela({ abas }: { abas: AbaDaTela[] }) {
  const pathname = usePathname() ?? "";
  if (abas.length < 2) return null;
  return (
    <nav aria-label="Abas da tela" className="flex gap-1 border-b border-surface-border" data-abas-da-tela>
      {abas.map((a) => {
        const ativa = a.ativa ?? (pathname === a.href || (!a.exata && pathname.startsWith(a.href + "/")));
        return (
          <LinkMenu
            key={a.href}
            href={a.href}
            aria-current={ativa ? "page" : undefined}
            className={cn(
              "max-lg:min-h-11 max-lg:inline-flex max-lg:items-center px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
              ativa ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {a.label}
          </LinkMenu>
        );
      })}
    </nav>
  );
}
