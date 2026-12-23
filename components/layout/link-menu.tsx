"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentProps, type FocusEvent, type MouseEvent, type TouchEvent } from "react";
import { createPortal } from "react-dom";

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
      <AndamentoDaTela />
    </Link>
  );
}

/** Quanto a tela demora antes de a linha aparecer: a troca rápida não pisca */
const ESPERA_ANDAMENTO_MS = 150;

/**
 * A linha fina no alto enquanto a tela escolhida no menu não chega: sem ela, a anterior ficava parada e parecia que o
 * clique não valeu. Não é `loading.tsx` nem Suspense de propósito: nas listas que leem a URL no servidor, os dois fazem
 * cliques de ordem e de filtro se perderem (VO-07, tests/unit/navegacao-sem-loading).
 */
function AndamentoDaTela() {
  const { pending } = useLinkStatus();
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    if (!pending) { setVisivel(false); return; }
    const t = setTimeout(() => setVisivel(true), ESPERA_ANDAMENTO_MS);
    return () => clearTimeout(t);
  }, [pending]);
  if (!visivel) return null;
  return createPortal(
    <span className="andamento-tela text-primary-500" role="progressbar" aria-label="Carregando" data-andamento-tela />,
    document.body,
  );
}

/** O roteador do App Router, ou nada fora dele (testes de componente sem o Next em volta) */
function useRoteadorSeguro() {
  try { return useRouter(); } catch { return null; }
}
