"use client";

import { usePathname } from "next/navigation";
import { SkeletonCards, SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";
import { useNavegandoPara } from "@/lib/ui/navegando";

/**
 * As telas pesadas que mostram o esqueleto ao serem tocadas no menu (docs/varredura/velocidade.md). Antes eram arquivos
 * `loading.tsx`, que valiam também para quem ABRE a página: o HTML saía com o esqueleto, o aparelho começava pelo
 * JavaScript e a lista, pronta 0,1 s depois, esperava ele acabar (contas a pagar aparecia em 1,5 s; agora, em 0,6 s).
 * O `loading.tsx` ainda fazia a troca de parâmetro da URL perder cliques (VO-07, tests/unit/navegacao-sem-loading.test.ts).
 */
const TELAS: Record<string, { cartoes: number; linhas: number; colunas: number }> = {
  financeiro: { cartoes: 4, linhas: 8, colunas: 5 },
  contratos: { cartoes: 4, linhas: 8, colunas: 6 },
  ordens: { cartoes: 0, linhas: 10, colunas: 6 },
};

/** O esqueleto da tela que está vindo, ou nada (destino sem esqueleto, ou a própria tela aberta) */
export function useEsqueletoDoMenu() {
  const para = useNavegandoPara();
  const aqui = usePathname();
  const caminho = para?.split(/[?#]/)[0];
  if (!caminho || caminho === aqui) return null;
  return TELAS[caminho.split("/")[1]] ?? null;
}

export function EsqueletoDoMenu({ cartoes, linhas, colunas }: { cartoes: number; linhas: number; colunas: number }) {
  return (
    <div className="space-y-6" data-esqueleto-menu>
      <SkeletonHeader />
      {cartoes > 0 && <SkeletonCards quantidade={cartoes} />}
      <SkeletonTable linhas={linhas} colunas={colunas} />
    </div>
  );
}
