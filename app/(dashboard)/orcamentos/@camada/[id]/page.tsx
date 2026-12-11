import { Suspense } from "react";
import OrcamentosPage from "../../page";
import { ehIdDeOrcamento } from "@/lib/orcamentos/painel";

/**
 * Orçamento aberto por um link: a página do orçamento vem num painel (children) e, por baixo dele, a lista de
 * Orçamentos sem filtros, que não recebe clique nem foco. O X do painel leva à lista.
 */
export default async function ListaSobOrcamento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehIdDeOrcamento(id)) return null;
  return (
    <div inert aria-hidden data-lista-sob-orcamento>
      <Suspense fallback={null}>
        <OrcamentosPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
