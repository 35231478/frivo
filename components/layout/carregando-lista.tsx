import { Suspense, type ReactNode } from "react";
import { SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";

/**
 * O esqueleto da lista ao ENTRAR na tela (Atividades, Orçamentos, Equipamentos, Colaboradores e Clientes), no layout da
 * seção, em volta da página. Não é `loading.tsx` de propósito: nas rotas que leem a URL no servidor, ele faz o clique
 * que só troca filtro, ordem ou página se perder (VO-07, tests/unit/navegacao-sem-loading). Aqui o limite é do React: a
 * troca de filtro mantém a lista na tela até a nova chegar.
 */
export function CarregandoLista({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="space-y-6" data-carregando-lista aria-busy="true"><SkeletonHeader /><SkeletonTable linhas={10} colunas={6} /></div>}>
      {children}
    </Suspense>
  );
}
