import { Suspense } from "react";
import ClientesPage from "../../page";
import { ehIdDeCliente } from "@/lib/clientes/painel";

/**
 * Cliente aberto por um link: a ficha vem num painel (children) e, por baixo dele, a lista de clientes sem filtros,
 * que carrega depois da ficha e não recebe clique nem foco. O X do painel leva à lista.
 */
export default async function ListaSobCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehIdDeCliente(id)) return null;
  return (
    <div inert aria-hidden className="print:hidden" data-lista-sob-cliente>
      <Suspense fallback={null}>
        <ClientesPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
