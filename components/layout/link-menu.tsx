"use client";

import { useEffect } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps, FocusEvent, MouseEvent, TouchEvent } from "react";
import { chegou, navegarPara } from "@/lib/ui/navegando";

/**
 * O link do menu (lateral e barra de baixo do celular). Não pré-carrega a tela só por aparecer: o menu fica à vista em
 * TODA página, e o pré-carregamento automático montava no servidor de 12 a 16 telas a cada abertura, disputando a vez
 * com os dados da tela que a pessoa abriu (docs/performance-abertura-telas.md). Pré-carrega quando há intenção: o mouse
 * passa por cima, o teclado foca o link ou o dedo encosta. O clique chega logo depois, com a tela já a caminho.
 */
export function LinkMenu({ href, onMouseEnter, onFocus, onTouchStart, children, ...resto }: ComponentProps<typeof Link> & { href: string }) {
  const roteador = useRoteadorSeguro();
  const preCarregar = () => { try { roteador?.prefetch(href); } catch { /* fora do App Router (testes): segue sem */ } };
  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={(e: MouseEvent<HTMLAnchorElement>) => { preCarregar(); onMouseEnter?.(e); }}
      onFocus={(e: FocusEvent<HTMLAnchorElement>) => { preCarregar(); onFocus?.(e); }}
      onTouchStart={(e: TouchEvent<HTMLAnchorElement>) => { preCarregar(); onTouchStart?.(e); }}
      {...resto}
    >
      {children}
      <AvisaIndo href={href} />
    </Link>
  );
}

/** Enquanto a tela tocada não chega, o conteúdo mostra o esqueleto dela (components/layout/esqueleto-do-menu.tsx) */
function AvisaIndo({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    navegarPara(href);
    return () => chegou(href);
  }, [pending, href]);
  return null;
}

/** O roteador do App Router, ou nada fora dele (testes de componente sem o Next em volta) */
function useRoteadorSeguro() {
  try { return useRouter(); } catch { return null; }
}
