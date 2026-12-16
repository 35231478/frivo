import { Suspense } from "react";
import OrdensPage from "../../page";
import { ehIdDeOs } from "@/lib/os/painel";

/**
 * OS aberta por um link (Field, parte 1b): a página da OS vem num painel (children) e, por baixo dele, a lista de OS
 * sem filtros, que carrega depois da OS e não recebe clique nem foco. O X do painel leva à lista.
 */
export default async function ListaSobOs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehIdDeOs(id)) return null;
  return (
    <div inert aria-hidden data-lista-sob-os>
      <Suspense fallback={null}>
        <OrdensPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
